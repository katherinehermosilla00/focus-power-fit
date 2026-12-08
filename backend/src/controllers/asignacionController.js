import Asignacion from "../models/asignacion.js";
import Asistencia from "../models/asistencia.js";
import Cliente from "../models/cliente.js";
import Plan from "../models/plan.js";
import Horario from "../models/horario.js";
import Profesor from "../models/profesor.js";
import Recordatorio from "../models/recordatorio.js";
import sequelize from "../config/database.js";
import { Op } from "sequelize";
import { resolverHorario, traeAgenda } from "../services/agenda.js";
import {
  errorDatos,
  responderError,
  validarAsignacionFechas,
} from "../utils/reglas.js";

const CAMPOS_EDITABLES = [
  "clienteId",
  "planId",
  "horarioId",
  "fechaInicio",
  "fechaTermino",
  "estado",
  "observaciones",
];

// Se distingue "no enviado" de "enviado vacío": así se puede quitar la fecha de
// término o las observaciones. Un estado vacío no se convierte: se rechaza, en
// vez de tomar el valor por defecto y reactivar la asignación.
const camposEnviados = (cuerpo) =>
  Object.fromEntries(
    CAMPOS_EDITABLES.filter((campo) => Object.hasOwn(cuerpo ?? {}, campo)).map(
      (campo) => [
        campo,
        campo !== "estado" && cuerpo[campo] === "" ? null : cuerpo[campo],
      ]
    )
  );

// Un plan congelado conserva su cupo y sigue siendo el plan del cliente.
const OCUPAN_CUPO = ["Activa", "Congelada"];

const exigirClienteYPlan = async ({ clienteId, planId }) => {
  const [cliente, plan] = await Promise.all([
    Cliente.findByPk(clienteId),
    Plan.findByPk(planId),
  ]);

  if (!cliente) throw errorDatos(404, "Cliente no encontrado");
  if (!plan) throw errorDatos(404, "Plan no encontrado");

  return plan;
};

const exigirHorario = async (horarioId) => {
  const horario = await Horario.findByPk(horarioId);
  if (!horario) throw errorDatos(404, "Horario no encontrado");
  return horario;
};

// Horario de destino: el administrador elige un horario existente (horarioId)
// o directamente el profesor, el día y las horas. En ese caso se usa el horario
// que el profesor ya tiene a esa hora, o se prepara uno nuevo (nuevo).
const horarioDestino = async (agenda, horarioId, plan) =>
  traeAgenda(agenda)
    ? resolverHorario(agenda, plan.modalidad)
    : { horario: await exigirHorario(horarioId), nuevo: null };

// Un horario nuevo se crea junto con la asignación: si algo falla, no queda
// un horario suelto.
const guardarConHorario = (destino, guardar) =>
  sequelize.transaction(async (transaction) => {
    const horario =
      destino.horario ?? (await Horario.create(destino.nuevo, { transaction }));
    return guardar(horario.id, transaction);
  });

// No superar los cupos del horario. Un horario que todavía no existe está vacío.
const exigirCupo = async (horario, idActual = null) => {
  if (!horario.id) return;

  const ocupados = await Asignacion.count({
    where: {
      horarioId: horario.id,
      estado: { [Op.in]: OCUPAN_CUPO },
      ...(idActual ? { id: { [Op.ne]: idActual } } : {}),
    },
  });

  if (ocupados >= horario.cupos) {
    throw errorDatos(
      409,
      `El horario no tiene cupos disponibles (${ocupados} de ${horario.cupos})`
    );
  }
};

// Reglas de una asignación activa: plan y horario activos, una sola asignación
// activa por cliente y sin superar los cupos del horario.
const exigirAsignacionActivaValida = async (datos, plan, horario, idActual = null) => {
  if (plan.estado !== "Activo") {
    throw errorDatos(400, "No se puede asignar un plan inactivo");
  }

  if (horario.estado !== "Activo") {
    throw errorDatos(400, "No se puede asignar un horario inactivo");
  }

  const otraDelCliente = await Asignacion.findOne({
    where: {
      clienteId: datos.clienteId,
      estado: { [Op.in]: OCUPAN_CUPO },
      ...(idActual ? { id: { [Op.ne]: idActual } } : {}),
    },
    attributes: ["estado"],
  });

  if (otraDelCliente) {
    throw errorDatos(
      409,
      `El cliente ya tiene una asignación ${otraDelCliente.estado.toLowerCase()}; finalízala antes de asignarle otra`
    );
  }

  await exigirCupo(horario, idActual);
};

export const obtenerAsignaciones = async (req, res) => {
  try {
    const asignaciones = await Asignacion.findAll({
      include: [
        {
          model: Cliente,
          as: "cliente",
          attributes: ["id", "nombre", "rut", "email"],
        },
        {
          model: Plan,
          as: "plan",
          attributes: ["id", "nombre", "modalidad"],
        },
        {
          model: Horario,
          as: "horario",
          include: [
            {
              model: Profesor,
              as: "profesor",
              attributes: ["id", "nombre", "especialidad"],
            },
          ],
        },
      ],
      order: [["id", "DESC"]],
    });

    res.json(asignaciones);
  } catch (error) {
    responderError(
      res,
      error,
      "Error al obtener asignaciones",
      "Error al obtener asignaciones",
      500
    );
  }
};

export const crearAsignacion = async (req, res) => {
  try {
    const enviados = camposEnviados(req.body);

    if (
      !enviados.clienteId ||
      !enviados.planId ||
      (!enviados.horarioId && !traeAgenda(req.body)) ||
      !enviados.fechaInicio
    ) {
      return res.status(400).json({
        ok: false,
        mensaje: "Cliente, plan, profesor con día y hora, y fecha de inicio son obligatorios",
      });
    }

    const datos = {
      clienteId: enviados.clienteId,
      planId: enviados.planId,
      ...validarAsignacionFechas({ ...enviados, estado: "Activa" }),
    };
    const plan = await exigirClienteYPlan(datos);
    const destino = await horarioDestino(req.body, enviados.horarioId, plan);

    await exigirAsignacionActivaValida(datos, plan, destino.horario ?? destino.nuevo);

    const asignacion = await guardarConHorario(destino, (horarioId, transaction) =>
      Asignacion.create({ ...datos, horarioId }, { transaction })
    );

    res.status(201).json(asignacion);
  } catch (error) {
    responderError(res, error, "Error al crear asignación", "No se pudo crear la asignación");
  }
};

export const actualizarAsignacion = async (req, res) => {
  try {
    const asignacion = await Asignacion.findByPk(req.params.id);

    if (!asignacion) {
      return res.status(404).json({
        ok: false,
        mensaje: "Asignación no encontrada",
      });
    }

    const cambios = camposEnviados(req.body);
    const final = { ...asignacion.get(), ...cambios };
    const datos = {
      clienteId: final.clienteId,
      planId: final.planId,
      ...validarAsignacionFechas(final, cambios),
    };
    const plan = await exigirClienteYPlan(datos);

    // Cambiar solo el profesor, solo el día o solo la hora: lo que no se envía
    // se mantiene como en el horario actual.
    const agenda = traeAgenda(req.body)
      ? { ...(await Horario.findByPk(asignacion.horarioId))?.get(), ...req.body }
      : req.body;
    const destino = await horarioDestino(agenda, final.horarioId, plan);
    const horario = destino.horario ?? destino.nuevo;
    const cambiaHorario = !horario.id || horario.id !== asignacion.horarioId;

    // Las reglas de activa se revisan cuando algo puede romperlas: se activa,
    // cambia de cliente, plan u horario.
    const cambiaReferencias =
      cambiaHorario ||
      ["clienteId", "planId"].some((campo) => Object.hasOwn(cambios, campo));
    const afectaActiva = cambiaReferencias || Object.hasOwn(cambios, "estado");

    // Reactivar una congelada no vuelve a pedir cupo: lo conservó.
    const reactivaCongelada =
      asignacion.estado === "Congelada" &&
      datos.estado === "Activa" &&
      !cambiaReferencias;

    if (datos.estado === "Activa" && afectaActiva && !reactivaCongelada) {
      await exigirAsignacionActivaValida(datos, plan, horario, asignacion.id);
    } else if (datos.estado === "Congelada" && cambiaHorario) {
      // Una congelada conserva su cupo, también en el horario nuevo.
      await exigirCupo(horario, asignacion.id);
    } else if (reactivaCongelada) {
      if (plan.estado !== "Activo" || horario.estado !== "Activo") {
        throw errorDatos(400, "No se puede reactivar con un plan u horario inactivo");
      }

      // Antes del 8 de noviembre de 2026 un plan congelado no impedía crear
      // otro; con esos datos, reactivar dejaría al cliente con dos activos.
      const otraActiva = await Asignacion.findOne({
        where: {
          clienteId: datos.clienteId,
          estado: { [Op.in]: OCUPAN_CUPO },
          id: { [Op.ne]: asignacion.id },
        },
        attributes: ["id"],
      });

      if (otraActiva) {
        throw errorDatos(
          409,
          "El cliente ya tiene otra asignación activa o congelada; finalízala antes de reactivar esta"
        );
      }
    }

    await guardarConHorario(destino, async (horarioId, transaction) => {
      await asignacion.update({ ...datos, horarioId }, { transaction });

      // Los avisos ya programados traen el profesor, el día o la hora anterior:
      // se borran y el programador crea los nuevos.
      if (cambiaHorario) {
        await Recordatorio.destroy({
          where: { clienteId: asignacion.clienteId, tipo: "Clase", estado: "Pendiente" },
          transaction,
        });
      }
    });

    res.json(asignacion);
  } catch (error) {
    responderError(
      res,
      error,
      "Error al actualizar asignación",
      "No se pudo actualizar la asignación"
    );
  }
};

export const eliminarAsignacion = async (req, res) => {
  try {
    const asignacion = await Asignacion.findByPk(req.params.id);

    if (!asignacion) {
      return res.status(404).json({
        ok: false,
        mensaje: "Asignación no encontrada",
      });
    }

    // Borrarla eliminaría en cascada todo su historial de asistencia.
    const asistencias = await Asistencia.count({
      where: { asignacionId: asignacion.id },
    });

    if (asistencias > 0) {
      return res.status(409).json({
        ok: false,
        mensaje: `La asignación tiene ${asistencias} asistencia(s) registradas. Usa Finalizar para conservar el historial.`,
      });
    }

    await asignacion.destroy();

    res.json({
      ok: true,
      mensaje: "Asignación eliminada correctamente",
    });
  } catch (error) {
    responderError(
      res,
      error,
      "Error al eliminar asignación",
      "No se pudo eliminar la asignación",
      500
    );
  }
};
