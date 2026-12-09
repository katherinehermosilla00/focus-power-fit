import { Op } from "sequelize";
import Asignacion from "../models/asignacion.js";
import Asistencia from "../models/asistencia.js";
import Cliente from "../models/cliente.js";
import Horario from "../models/horario.js";
import Profesor from "../models/profesor.js";
import Recordatorio from "../models/recordatorio.js";
import Usuario from "../models/Usuario.js";
import { enviarCorreo } from "../config/mailer.js";
import { plantillaCorreo, urlSitio } from "../utils/plantillaCorreo.js";
import { TITULO_INVITACION } from "../utils/invitaciones.js";
import { buscarPorCorreo } from "../utils/validaciones.js";
import {
  DIAS_SEMANA,
  HORAS_MINIMAS_CANCELACION,
  PREFIJO_CLASE,
  WHATSAPP_GIMNASIO,
  crearFechaClase,
  limiteDeCancelacion,
  mostrarDiaHora,
  obtenerFechaLocal,
} from "../utils/clases.js";

const INTERVALO_MS = 60_000;
// Invitaciones a crear la cuenta que salen como máximo en cada vuelta (cada
// 10 minutos con la tarea programada): así un envío masivo no supera el límite
// de correos por hora del servidor de correo.
const MAX_INVITACIONES_POR_VUELTA = 50;
const DIA_MS = 24 * 60 * 60 * 1000;
// Tiempo mínimo que el cliente tiene para responder antes de que venza el
// plazo para cancelar.
const MARGEN_RESPUESTA_MS = HORAS_MINIMAS_CANCELACION * 60 * 60 * 1000;

// El aviso sale 24 horas antes de la clase. Si a esa hora quedan menos de 6
// horas para que venza el plazo para cancelar (clases del domingo o del lunes
// temprano, porque el fin de semana el local abre menos horas), sale 48 horas
// antes.
export function fechaEnvioRecordatorio(inicioClase) {
  const unDiaAntes = new Date(inicioClase.getTime() - DIA_MS);
  const plazo = limiteDeCancelacion(inicioClase);

  return plazo.getTime() - unDiaAntes.getTime() >= MARGEN_RESPUESTA_MS
    ? unDiaAntes
    : new Date(inicioClase.getTime() - 2 * DIA_MS);
}


async function programarRecordatoriosClases(ahora) {
  const asignaciones = await Asignacion.findAll({
    where: { estado: "Activa" },
    include: [
      { model: Cliente, as: "cliente", attributes: ["id", "nombre", "email"] },
      {
        model: Horario,
        as: "horario",
        where: { estado: "Activo" },
        include: [
          { model: Profesor, as: "profesor", attributes: ["id", "nombre"] },
        ],
      },
    ],
  });

  const manana = new Date(ahora);
  manana.setDate(manana.getDate() + 8);
  const limite = manana.getTime();
  let creados = 0;

  for (const asignacion of asignaciones) {
    if (!asignacion.cliente?.email || !asignacion.horario) continue;

    const fechaInicio = String(asignacion.fechaInicio).slice(0, 10);
    const fechaTermino = asignacion.fechaTermino
      ? String(asignacion.fechaTermino).slice(0, 10)
      : null;

    for (let desplazamiento = 0; desplazamiento <= 7; desplazamiento += 1) {
      const fechaClase = new Date(ahora);
      fechaClase.setHours(0, 0, 0, 0);
      fechaClase.setDate(fechaClase.getDate() + desplazamiento);

      if (DIAS_SEMANA[fechaClase.getDay()] !== asignacion.horario.diaSemana) {
        continue;
      }

      const fechaClaseTexto = obtenerFechaLocal(fechaClase);
      if (
        fechaClaseTexto < fechaInicio ||
        (fechaTermino && fechaClaseTexto > fechaTermino)
      ) {
        continue;
      }

      const inicioClase = crearFechaClase(
        fechaClase,
        asignacion.horario.horaInicio
      );
      if (inicioClase <= ahora || inicioClase.getTime() >= limite) continue;

      const fechaEnvio = fechaEnvioRecordatorio(inicioClase);
      const titulo = `${PREFIJO_CLASE}${fechaClaseTexto}`;
      const profesor = asignacion.horario.profesor?.nombre;
      const mensaje = [
        `Hola ${asignacion.cliente.nombre},`,
        `Te recordamos tu clase del ${mostrarDiaHora(inicioClase)}.`,
        profesor ? `Tu profesor será ${profesor}.` : "",
        `Confirma tu asistencia desde Mi cuenta. Si no puedes asistir, cancela tu clase desde Mi cuenta o avisa por WhatsApp al ${WHATSAPP_GIMNASIO} hasta el ${mostrarDiaHora(limiteDeCancelacion(inicioClase))}, es decir, con al menos ${HORAS_MINIMAS_CANCELACION} horas hábiles de anticipación (solo cuentan las horas en que el local está abierto).`,
        "Si no confirmas ni cancelas antes de ese plazo, tu clase se dará por confirmada de igual manera. Después del plazo ya no se puede cancelar: si no asistes, la sesión se considera realizada y se descuenta de tu plan.",
      ]
        .filter(Boolean)
        .join("\n");

      const [, creado] = await Recordatorio.findOrCreate({
        where: {
          clienteId: asignacion.clienteId,
          tipo: "Clase",
          titulo,
          fechaEnvio,
        },
        defaults: {
          clienteId: asignacion.clienteId,
          tipo: "Clase",
          titulo,
          mensaje,
          fechaEnvio,
          estado: "Pendiente",
        },
      });

      if (creado) creados += 1;
    }
  }

  return creados;
}

const esInvitacion = (recordatorio) =>
  recordatorio.tipo === "Otro" && recordatorio.titulo === TITULO_INVITACION;

const esRecordatorioDeClase = (recordatorio) =>
  recordatorio.tipo === "Clase" &&
  Boolean(recordatorio.titulo?.startsWith(PREFIJO_CLASE));

// Un recordatorio de clase se crea hasta 8 días antes. Si mientras tanto el
// plan se congela, se finaliza, cambia de horario o de hora, o el cliente
// cancela esa clase, ya no corresponde enviarlo.
async function claseSigueVigente(recordatorio, inicioClase) {
  if (!esRecordatorioDeClase(recordatorio)) return true;

  const fechaClase = recordatorio.titulo.slice(PREFIJO_CLASE.length, PREFIJO_CLASE.length + 10);
  const dia = DIAS_SEMANA[new Date(`${fechaClase}T12:00:00`).getDay()];
  const hora = [inicioClase.getHours(), inicioClase.getMinutes()]
    .map((valor) => String(valor).padStart(2, "0"))
    .join(":");

  const asignaciones = await Asignacion.findAll({
    where: { clienteId: recordatorio.clienteId, estado: "Activa" },
    attributes: ["id", "fechaInicio", "fechaTermino"],
    include: [
      {
        model: Horario,
        as: "horario",
        where: { estado: "Activo", diaSemana: dia },
        attributes: ["id", "horaInicio"],
      },
    ],
  });

  // Si la hora del horario cambió, este aviso trae la hora antigua: el
  // recordatorio con la hora nueva se programa aparte.
  const vigentes = asignaciones.filter((asignacion) => {
    const inicio = String(asignacion.fechaInicio).slice(0, 10);
    const termino = asignacion.fechaTermino
      ? String(asignacion.fechaTermino).slice(0, 10)
      : null;

    return (
      fechaClase >= inicio &&
      (!termino || fechaClase <= termino) &&
      String(asignacion.horario.horaInicio).slice(0, 5) === hora
    );
  });

  if (vigentes.length === 0) return false;

  // Una clase con asistencia ya registrada antes de ocurrir es una clase que
  // el cliente canceló.
  const cancelada = await Asistencia.count({
    where: {
      asignacionId: vigentes.map(({ id }) => id),
      fecha: fechaClase,
    },
  });

  return cancelada === 0;
}

// Asunto y diseño del aviso. El título guardado no cambia: identifica la fecha
// de la clase (claseSigueVigente lo lee).
function correoRecordatorio(recordatorio, inicioClase) {
  // Cada línea del mensaje es un párrafo (los avisos antiguos son una sola).
  const parrafos = String(recordatorio.mensaje).split("\n").filter(Boolean);

  if (esInvitacion(recordatorio)) {
    return {
      subject: recordatorio.titulo,
      ...plantillaCorreo({
        etiqueta: "Bienvenido a Focus Power Fit",
        titulo: "Activa tu cuenta",
        parrafos,
        boton: { texto: "Activar mi cuenta", url: `${urlSitio()}/activar/` },
        notas: ["Usa este mismo correo para activar tu cuenta. Si ya la activaste, ignora este mensaje."],
      }),
    };
  }

  if (!esRecordatorioDeClase(recordatorio)) {
    return {
      subject: recordatorio.titulo,
      ...plantillaCorreo({ titulo: recordatorio.titulo, parrafos }),
    };
  }

  const cuando = mostrarDiaHora(inicioClase);

  return {
    subject: `Tu clase del ${cuando} - Focus Power Fit`,
    ...plantillaCorreo({
      etiqueta: "Recordatorio de clase",
      titulo: "Te esperamos en tu clase",
      parrafos,
      detalles: [["Cuándo", cuando]],
      boton: [
        { texto: "Confirmar mi clase", url: `${urlSitio()}/mi-cuenta/` },
        { texto: "Cancelar mi clase", url: `${urlSitio()}/mi-cuenta/` },
      ],
      notas: ["Para confirmar o cancelar tu clase, inicia sesión con este mismo correo."],
    }),
  };
}

// Hora de la clase de un recordatorio: su fecha está en el título y el aviso
// salió 24 o 48 horas antes. Para los demás tipos no se usa.
function inicioDeClase(recordatorio) {
  const envio = new Date(recordatorio.fechaEnvio).getTime();
  const fechaClase = String(recordatorio.titulo).slice(
    PREFIJO_CLASE.length,
    PREFIJO_CLASE.length + 10
  );

  for (const dias of [1, 2]) {
    const inicio = new Date(envio + dias * DIA_MS);
    if (obtenerFechaLocal(inicio) === fechaClase) return inicio;
  }

  return new Date(envio + DIA_MS);
}

async function avisoYaEnviado(recordatorio, inicioClase) {
  if (!esRecordatorioDeClase(recordatorio)) return false;

  const enviados = await Recordatorio.count({
    where: {
      id: { [Op.ne]: recordatorio.id },
      clienteId: recordatorio.clienteId,
      tipo: "Clase",
      titulo: recordatorio.titulo,
      estado: "Enviado",
      fechaEnvio: [
        new Date(inicioClase.getTime() - DIA_MS),
        new Date(inicioClase.getTime() - 2 * DIA_MS),
      ],
    },
  });

  return enviados > 0;
}

async function enviarPendientes(ahora, enviar) {
  const recordatorios = await Recordatorio.findAll({
    where: {
      estado: "Pendiente",
      fechaEnvio: { [Op.lte]: ahora },
    },
    include: [
      {
        model: Cliente,
        as: "cliente",
        attributes: ["id", "nombre", "email"],
      },
    ],
    order: [["fechaEnvio", "ASC"]],
  });

  let enviados = 0;
  let invitaciones = 0;
  for (const recordatorio of recordatorios) {
    try {
      if (esInvitacion(recordatorio)) {
        // Las que pasan del máximo quedan para la próxima vuelta.
        if (invitaciones >= MAX_INVITACIONES_POR_VUELTA) continue;

        // El cliente pudo crear su cuenta mientras la invitación esperaba.
        if (
          recordatorio.cliente?.email &&
          (await buscarPorCorreo(Usuario, recordatorio.cliente.email, { attributes: ["id", "email"] }))
        ) {
          await recordatorio.update({ estado: "Cancelado" });
          continue;
        }

        invitaciones += 1;
      }

      const inicioClase = inicioDeClase(recordatorio);

      // Si la clase ya ocurrió (por ejemplo, porque el servidor estuvo
      // apagado), el aviso llegaría tarde: se cancela sin enviarlo.
      if (esRecordatorioDeClase(recordatorio) && inicioClase <= ahora) {
        await recordatorio.update({ estado: "Cancelado" });
        continue;
      }

      // Un aviso programado antes con otra anticipación (24 en vez de 48
      // horas) no se manda si el de esa misma clase ya salió.
      if (await avisoYaEnviado(recordatorio, inicioClase)) {
        await recordatorio.update({ estado: "Cancelado" });
        continue;
      }

      // Mientras la clase no pase, queda en espera: si el plan se reactiva
      // a tiempo, se envía. Cuando la clase ocurre, se cancela arriba.
      if (!(await claseSigueVigente(recordatorio, inicioClase))) {
        continue;
      }

      if (!recordatorio.cliente?.email) {
        throw new Error(`El cliente del recordatorio ${recordatorio.id} no tiene email`);
      }

      await enviar({
        to: recordatorio.cliente.email,
        ...correoRecordatorio(recordatorio, inicioClase),
      });
      await recordatorio.update({ estado: "Enviado" });
      enviados += 1;
    } catch (error) {
      console.error(
        `No se pudo enviar el recordatorio ${recordatorio.id}:`,
        error.message
      );
    }
  }

  return enviados;
}

export async function procesarRecordatorios({
  ahora = new Date(),
  enviar = enviarCorreo,
} = {}) {
  const programados = await programarRecordatoriosClases(ahora);
  const enviados = await enviarPendientes(ahora, enviar);

  return { programados, enviados };
}

export function iniciarRecordatorioScheduler() {
  let ejecutando = false;

  const ejecutar = async () => {
    if (ejecutando) return;
    ejecutando = true;

    try {
      const resultado = await procesarRecordatorios();
      if (resultado.programados || resultado.enviados) {
        console.log(
          `[RECORDATORIOS] Programados: ${resultado.programados}; enviados: ${resultado.enviados}`
        );
      }
    } catch (error) {
      console.error("Error en el proceso programado de recordatorios:", error.message);
    } finally {
      ejecutando = false;
    }
  };

  void ejecutar();
  return setInterval(ejecutar, INTERVALO_MS);
}
