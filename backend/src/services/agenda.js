// Reglas de la agenda de los profesores, compartidas por Horarios y por
// Asignaciones: el administrador puede asignar un cliente eligiendo
// directamente el profesor, el día y la hora.
import { Op } from "sequelize";
import Horario from "../models/horario.js";
import Profesor from "../models/profesor.js";
import { errorDatos, validarHorario } from "../utils/reglas.js";

// Cupos de un horario que se crea al asignar: el compartido es una dupla.
const CUPOS_POR_MODALIDAD = { Individual: 1, Compartido: 2 };

export const exigirProfesor = async (profesorId) => {
  if (!(await Profesor.findByPk(profesorId))) {
    throw errorDatos(404, "Profesor no encontrado");
  }
};

// Un profesor no puede estar en dos clases activas a la misma hora.
export const exigirSinSolapamiento = async (datos, idActual = null) => {
  if (datos.estado !== "Activo") return;

  const choque = await Horario.findOne({
    where: {
      profesorId: datos.profesorId,
      diaSemana: datos.diaSemana,
      estado: "Activo",
      horaInicio: { [Op.lt]: datos.horaFin },
      horaFin: { [Op.gt]: datos.horaInicio },
      ...(idActual ? { id: { [Op.ne]: idActual } } : {}),
    },
    attributes: ["id"],
  });

  if (choque) {
    throw errorDatos(409, "El profesor ya tiene otra clase activa en ese horario");
  }
};

// ¿La solicitud trae la agenda (profesor, día y horas) en vez de un horario?
export const traeAgenda = (cuerpo) =>
  ["profesorId", "diaSemana", "horaInicio", "horaFin"].some((campo) =>
    Object.hasOwn(cuerpo ?? {}, campo)
  );

// Devuelve el horario activo del profesor para ese día y esas horas. Si no
// existe, devuelve los datos para crearlo (sin guardarlo todavía), después de
// revisar que el profesor no tenga otra clase a la misma hora.
export const resolverHorario = async (cuerpo, modalidadPlan) => {
  // Desde Horarios el administrador elige la modalidad y los cupos de la clase;
  // si no, salen del plan.
  const modalidad = cuerpo.modalidad || modalidadPlan || "Individual";

  if (modalidadPlan && modalidad !== modalidadPlan) {
    throw errorDatos(
      409,
      `El plan es ${modalidadPlan.toLowerCase()} y la clase es ${modalidad.toLowerCase()}`
    );
  }

  const datos = validarHorario({
    profesorId: cuerpo.profesorId,
    diaSemana: cuerpo.diaSemana,
    horaInicio: cuerpo.horaInicio,
    horaFin: cuerpo.horaFin,
    modalidad,
    cupos: cuerpo.cupos ?? CUPOS_POR_MODALIDAD[modalidad],
    estado: "Activo",
  });

  await exigirProfesor(datos.profesorId);

  const existente = await Horario.findOne({
    where: {
      profesorId: datos.profesorId,
      diaSemana: datos.diaSemana,
      horaInicio: datos.horaInicio,
      horaFin: datos.horaFin,
      estado: "Activo",
    },
  });

  if (existente) {
    if (existente.modalidad !== modalidad) {
      throw errorDatos(
        409,
        `El profesor ya tiene una clase ${existente.modalidad.toLowerCase()} a esa hora y el plan es ${modalidad.toLowerCase()}`
      );
    }
    return { horario: existente, nuevo: null };
  }

  await exigirSinSolapamiento(datos);
  return { horario: null, nuevo: datos };
};
