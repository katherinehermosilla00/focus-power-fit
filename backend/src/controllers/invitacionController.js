import { Op } from "sequelize";
import Cliente from "../models/cliente.js";
import Recordatorio from "../models/recordatorio.js";
import Usuario from "../models/Usuario.js";
import { registrarEvento } from "../utils/auditoria.js";
import {
  DIAS_ENTRE_INVITACIONES,
  TITULO_INVITACION,
  mensajeInvitacion,
} from "../utils/invitaciones.js";
import { emailValido, normalizarEmail } from "../utils/validaciones.js";

// Clientes activos con correo válido que todavía no crean su cuenta. Se
// separan los que ya tienen una invitación pendiente o enviada hace poco.
const clientesSinCuenta = async (ahora = new Date()) => {
  const [clientes, usuarios] = await Promise.all([
    Cliente.findAll({
      where: { estado: "Activo", email: { [Op.ne]: null } },
      attributes: ["id", "nombre", "nombres", "email"],
      order: [["id", "ASC"]],
    }),
    Usuario.findAll({ attributes: ["email"] }),
  ]);

  const conCuenta = new Set(usuarios.map(({ email }) => normalizarEmail(email)));
  const sinCuenta = clientes.filter(({ email }) => {
    const correo = normalizarEmail(email);
    return emailValido(correo) && !conCuenta.has(correo);
  });

  const desde = new Date(ahora.getTime() - DIAS_ENTRE_INVITACIONES * 24 * 60 * 60 * 1000);
  const invitacionesRecientes = await Recordatorio.findAll({
    where: {
      tipo: "Otro",
      titulo: TITULO_INVITACION,
      [Op.or]: [
        { estado: "Pendiente" },
        { estado: "Enviado", fechaEnvio: { [Op.gte]: desde } },
      ],
    },
    attributes: ["clienteId"],
  });
  const yaInvitados = new Set(invitacionesRecientes.map(({ clienteId }) => clienteId));

  return {
    sinCuenta,
    porInvitar: sinCuenta.filter(({ id }) => !yaInvitados.has(id)),
  };
};

export const resumenInvitaciones = async (req, res) => {
  try {
    const { sinCuenta, porInvitar } = await clientesSinCuenta();

    return res.status(200).json({
      ok: true,
      sinCuenta: sinCuenta.length,
      porInvitar: porInvitar.length,
      diasEntreInvitaciones: DIAS_ENTRE_INVITACIONES,
    });
  } catch (error) {
    console.error("Error al contar los clientes sin cuenta:", error.message);

    return res.status(500).json({
      ok: false,
      mensaje: "No se pudo revisar qué clientes no tienen cuenta",
    });
  }
};

// Programa una invitación por cliente; el proceso de recordatorios las envía.
export const invitarClientes = async (req, res) => {
  try {
    const ahora = new Date();
    const { porInvitar } = await clientesSinCuenta(ahora);

    if (porInvitar.length > 0) {
      await Recordatorio.bulkCreate(
        porInvitar.map((cliente) => ({
          clienteId: cliente.id,
          tipo: "Otro",
          titulo: TITULO_INVITACION,
          mensaje: mensajeInvitacion(cliente),
          fechaEnvio: ahora,
          estado: "Pendiente",
        }))
      );
    }

    registrarEvento("clientes_invitados", {
      usuarioId: req.usuario.id,
      invitados: porInvitar.length,
    });

    return res.status(201).json({
      ok: true,
      invitados: porInvitar.length,
      mensaje:
        porInvitar.length === 0
          ? "No hay clientes por invitar."
          : `Se programó la invitación para ${porInvitar.length} ${porInvitar.length === 1 ? "cliente" : "clientes"}. Los correos salen en los próximos minutos; puedes revisarlos en Recordatorios.`,
    });
  } catch (error) {
    console.error("Error al invitar clientes:", error.message);

    return res.status(500).json({
      ok: false,
      mensaje: "No se pudieron programar las invitaciones",
    });
  }
};
