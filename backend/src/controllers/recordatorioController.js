import { Op } from "sequelize";
import Recordatorio from "../models/recordatorio.js";
import Cliente from "../models/cliente.js";
import {
  errorDatos,
  responderError,
  soloCampos,
  validarRecordatorio,
} from "../utils/reglas.js";

const CAMPOS_EDITABLES = [
  "clienteId",
  "tipo",
  "titulo",
  "mensaje",
  "fechaEnvio",
  "estado",
];

// El aviso de una clase se envía 24 horas antes: la clase ocurre un día
// después de su fecha de envío.
// El aviso de una clase sale 24 horas antes, o 48 si la clase es el domingo o
// el lunes temprano: se toma el mayor para no borrar avisos de clases futuras.
const AVISO_ANTES_DE_CLASE_MS = 48 * 60 * 60 * 1000;

// Mientras la clase no ocurre, el sistema vuelve a crear el aviso que se
// borre (y lo enviaría otra vez). Esos avisos no se borran: se cancelan.
const claseAunNoOcurre = (recordatorio, ahora = new Date()) =>
  recordatorio.tipo === "Clase" &&
  new Date(recordatorio.fechaEnvio).getTime() + AVISO_ANTES_DE_CLASE_MS > ahora.getTime();

const exigirCliente = async (clienteId) => {
  if (!(await Cliente.findByPk(clienteId))) {
    throw errorDatos(404, "Cliente no encontrado");
  }
};

export const obtenerRecordatorios = async (
  req,
  res
) => {
  try {
    const recordatorios =
      await Recordatorio.findAll({
        include: [
          {
            model: Cliente,
            as: "cliente",
            attributes: [
              "id",
              "nombre",
              "rut",
              "email",
            ],
          },
        ],
        order: [
          ["fechaEnvio", "ASC"],
          ["id", "DESC"],
        ],
      });

    res.json(recordatorios);
  } catch (error) {
    console.error(
      "Error al obtener recordatorios:",
      error.message
    );

    res.status(500).json({
      ok: false,
      mensaje:
        "Error al obtener recordatorios",
    });
  }
};

export const crearRecordatorio = async (
  req,
  res
) => {
  try {
    const datos = validarRecordatorio({
      ...soloCampos(req.body, CAMPOS_EDITABLES),
      estado: "Pendiente",
    });

    if (datos.tipo === "Clase") {
      throw errorDatos(
        400,
        "Los recordatorios de clase los programa el sistema; elige Vencimiento u Otro"
      );
    }

    await exigirCliente(datos.clienteId);

    const recordatorio = await Recordatorio.create(datos);

    res.status(201).json({
      ok: true,
      mensaje:
        "Recordatorio registrado correctamente",
      recordatorio,
    });
  } catch (error) {
    responderError(
      res,
      error,
      "Error al crear recordatorio",
      "No se pudo registrar el recordatorio"
    );
  }
};

export const actualizarRecordatorio = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const recordatorio =
      await Recordatorio.findByPk(id);

    if (!recordatorio) {
      return res.status(404).json({
        ok: false,
        mensaje:
          "Recordatorio no encontrado",
      });
    }

    const cambios = soloCampos(req.body, CAMPOS_EDITABLES);

    if (cambios.clienteId !== undefined) {
      await exigirCliente(cambios.clienteId);
    }

    await recordatorio.update(
      validarRecordatorio({ ...recordatorio.get(), ...cambios }, cambios)
    );

    res.json({
      ok: true,
      mensaje:
        "Recordatorio actualizado correctamente",
      recordatorio,
    });
  } catch (error) {
    responderError(
      res,
      error,
      "Error al actualizar recordatorio",
      "No se pudo actualizar el recordatorio"
    );
  }
};

export const eliminarRecordatorio = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const recordatorio =
      await Recordatorio.findByPk(id);

    if (!recordatorio) {
      return res.status(404).json({
        ok: false,
        mensaje:
          "Recordatorio no encontrado",
      });
    }

    if (claseAunNoOcurre(recordatorio)) {
      return res.status(409).json({
        ok: false,
        mensaje:
          recordatorio.estado === "Pendiente"
            ? "Este aviso es de una clase que aún no ocurre: si se borra, el sistema lo vuelve a crear. Usa Cancelar envío."
            : "Este aviso es de una clase que aún no ocurre. Podrás borrarlo cuando pase la clase.",
      });
    }

    await recordatorio.destroy();

    res.json({
      ok: true,
      mensaje:
        "Recordatorio eliminado correctamente",
    });
  } catch (error) {
    console.error(
      "Error al eliminar recordatorio:",
      error.message
    );

    res.status(500).json({
      ok: false,
      mensaje:
        "No se pudo eliminar el recordatorio",
    });
  }
};
// Limpieza general: borra los avisos ya enviados o cancelados. Los de clases
// que todavía no ocurren se mantienen para que no se vuelvan a enviar.
export const limpiarHistorial = async (req, res) => {
  try {
    const claseYaOcurrio = new Date(Date.now() - AVISO_ANTES_DE_CLASE_MS);

    const eliminados = await Recordatorio.destroy({
      where: {
        estado: { [Op.in]: ["Enviado", "Cancelado"] },
        [Op.or]: [
          { tipo: { [Op.ne]: "Clase" } },
          { fechaEnvio: { [Op.lte]: claseYaOcurrio } },
        ],
      },
    });

    res.json({
      ok: true,
      eliminados,
      mensaje: `Se eliminaron ${eliminados} recordatorio(s) del historial`,
    });
  } catch (error) {
    console.error("Error al limpiar recordatorios:", error.message);

    res.status(500).json({
      ok: false,
      mensaje: "No se pudo limpiar el historial de recordatorios",
    });
  }
};
