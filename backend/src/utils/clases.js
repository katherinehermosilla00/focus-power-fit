// Fechas de las clases semanales, compartidas por los recordatorios y por la
// cancelación que hace el cliente desde Mi cuenta. Las horas son las locales
// del servidor (America/Santiago).

export const DIAS_SEMANA = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

export const PREFIJO_CLASE = "Recordatorio de clase - ";

// Contrato, cláusula 10: si el cliente falta sin avisar con al menos 6 horas
// hábiles de antelación, dentro del horario de funcionamiento del local, la
// sesión se considera realizada. Solo cuentan las horas en que el local está
// abierto (cláusula 7): lunes a viernes de 6:00 a 22:00, sábado y domingo de
// 9:00 a 14:00.
export const HORAS_MINIMAS_CANCELACION = 6;

const HORARIO_ATENCION = { semana: [6, 22], finDeSemana: [9, 14] };

// Apertura y cierre del local el día de la fecha dada.
const atencionDelDia = (fecha) => {
  const finDeSemana = fecha.getDay() === 0 || fecha.getDay() === 6;
  const [abre, cierra] = finDeSemana
    ? HORARIO_ATENCION.finDeSemana
    : HORARIO_ATENCION.semana;
  const dia = (hora) =>
    new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), hora, 0, 0, 0);
  return { abre: dia(abre), cierra: dia(cierra) };
};

export const WHATSAPP_GIMNASIO = "+56 9 8298 5606";

export const obtenerFechaLocal = (fecha) =>
  [
    fecha.getFullYear(),
    String(fecha.getMonth() + 1).padStart(2, "0"),
    String(fecha.getDate()).padStart(2, "0"),
  ].join("-");

// Hasta este momento el cliente puede cancelar: se descuentan hacia atrás 6
// horas en que el local está abierto. Por ejemplo, para una clase del lunes a
// las 7:00 el plazo vence el domingo a las 9:00.
export const limiteDeCancelacion = (inicioClase) => {
  let faltanMs = HORAS_MINIMAS_CANCELACION * 60 * 60 * 1000;
  let cursor = new Date(inicioClase);

  // Ocho días bastan de sobra: cada semana el local abre más de 6 horas.
  for (let dias = 0; dias < 8; dias += 1) {
    const { abre, cierra } = atencionDelDia(cursor);
    const hasta = cursor < cierra ? cursor : cierra;

    if (hasta > abre) {
      const disponibleMs = hasta.getTime() - abre.getTime();
      if (disponibleMs >= faltanMs) return new Date(hasta.getTime() - faltanMs);
      faltanMs -= disponibleMs;
    }

    // Se sigue contando desde el final del día anterior.
    cursor = new Date(abre.getFullYear(), abre.getMonth(), abre.getDate() - 1, 23, 59, 59, 999);
  }

  return new Date(inicioClase.getTime() - HORAS_MINIMAS_CANCELACION * 60 * 60 * 1000);
};

// Por ejemplo «martes 10/11 a las 10:00».
export const mostrarDiaHora = (fecha) => {
  const dos = (numero) => String(numero).padStart(2, "0");
  return `${DIAS_SEMANA[fecha.getDay()].toLowerCase()} ${dos(fecha.getDate())}/${dos(
    fecha.getMonth() + 1
  )} a las ${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
};

export const crearFechaClase = (fecha, hora) => {
  const [horas, minutos] = hora.split(":").map(Number);
  return new Date(
    fecha.getFullYear(),
    fecha.getMonth(),
    fecha.getDate(),
    horas,
    minutos,
    0,
    0
  );
};

// Próxima clase de una asignación dentro de los siete días siguientes, o null
// si no hay. La asignación debe traer su horario.
export function proximaClase(asignacion, ahora = new Date()) {
  const horario = asignacion?.horario;
  if (!horario?.diaSemana || !horario.horaInicio) return null;

  const fechaInicio = String(asignacion.fechaInicio).slice(0, 10);
  const fechaTermino = asignacion.fechaTermino
    ? String(asignacion.fechaTermino).slice(0, 10)
    : null;

  for (let desplazamiento = 0; desplazamiento <= 7; desplazamiento += 1) {
    const dia = new Date(ahora);
    dia.setHours(0, 0, 0, 0);
    dia.setDate(dia.getDate() + desplazamiento);

    if (DIAS_SEMANA[dia.getDay()] !== horario.diaSemana) continue;

    const fecha = obtenerFechaLocal(dia);
    if (fecha < fechaInicio || (fechaTermino && fecha > fechaTermino)) continue;

    const inicio = crearFechaClase(dia, horario.horaInicio);
    if (inicio <= ahora) continue;

    const limiteCancelacion = limiteDeCancelacion(inicio);

    return {
      fecha,
      inicio,
      limiteCancelacion,
      aTiempo: ahora <= limiteCancelacion,
    };
  }

  return null;
}
