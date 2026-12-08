import test from "node:test";
import assert from "node:assert/strict";

const [
  { default: sequelize },
  { default: Cliente },
  { default: Plan },
  { default: Profesor },
  { default: Horario },
  { default: Asignacion },
  { default: Recordatorio },
  { default: Sucursal },
  { procesarRecordatorios, fechaEnvioRecordatorio },
] = await Promise.all([
  import("../config/database.js"),
  import("../models/cliente.js"),
  import("../models/plan.js"),
  import("../models/profesor.js"),
  import("../models/horario.js"),
  import("../models/asignacion.js"),
  import("../models/recordatorio.js"),
  import("../models/sucursal.js"),
  import("../services/recordatorioScheduler.js"),
]);

// Fechas locales: 2026-11-13 es viernes, 2026-11-15 domingo y 2026-11-16 lunes.
const local = (anio, mes, dia, hora, minuto = 0) =>
  new Date(anio, mes - 1, dia, hora, minuto);

test.before(async () => {
  await sequelize.sync({ force: true });

  const sucursal = await Sucursal.create({
    nombre: "Sucursal",
    direccion: "Calle 1",
    comuna: "La Reina",
    ciudad: "Santiago",
  });
  const cliente = await Cliente.create({
    nombres: "Ana",
    nombre: "Ana Soto",
    email: "ana@prueba.cl",
  });
  const plan = await Plan.create({
    nombre: "Plan",
    duracionMeses: 1,
    sesiones: 8,
    precio: 50000,
    modalidad: "Individual",
  });
  const profesor = await Profesor.create({
    nombre: "Profesor",
    especialidad: "Fuerza",
    sucursalId: sucursal.id,
  });
  const horario = await Horario.create({
    profesorId: profesor.id,
    diaSemana: "Domingo",
    horaInicio: "09:00",
    horaFin: "10:00",
    modalidad: "Individual",
  });
  await Asignacion.create({
    clienteId: cliente.id,
    planId: plan.id,
    horarioId: horario.id,
    fechaInicio: "2026-11-01",
  });
});

test.after(async () => {
  await sequelize.close();
});

test("El aviso sale 48 horas antes cuando a las 24 ya no hay tiempo para cancelar", () => {
  const envio = (fecha) => fechaEnvioRecordatorio(fecha).getTime();

  // Martes 18:00: el plazo vence el martes a las 12:00, el aviso sale 24 h antes.
  assert.equal(envio(local(2026, 11, 10, 18)), local(2026, 11, 9, 18).getTime());
  // Domingo 9:00: el plazo vence el viernes a las 21:00, el aviso sale el viernes.
  assert.equal(envio(local(2026, 11, 15, 9)), local(2026, 11, 13, 9).getTime());
  // Lunes 7:00: el plazo vence el domingo a las 9:00, el aviso sale el sábado.
  assert.equal(envio(local(2026, 11, 16, 7)), local(2026, 11, 14, 7).getTime());
});

test("La clase del domingo se avisa el viernes, antes de que venza el plazo", async () => {
  const enviados = [];

  const resultado = await procesarRecordatorios({
    ahora: local(2026, 11, 13, 9),
    enviar: async (correo) => enviados.push(correo),
  });

  assert.equal(resultado.enviados, 1);
  assert.match(enviados[0].subject, /^Tu clase del domingo 15\/11 a las 09:00/);
  assert.match(enviados[0].text, /hasta el viernes 13\/11 a las 21:00/);
});

test("Un aviso antiguo de 24 horas de la misma clase no se repite", async () => {
  const [enviado] = await Recordatorio.findAll();
  const antiguo = await Recordatorio.create({
    clienteId: enviado.clienteId,
    tipo: "Clase",
    titulo: enviado.titulo,
    mensaje: "Aviso antiguo",
    fechaEnvio: local(2026, 11, 14, 9),
  });
  const enviados = [];

  await procesarRecordatorios({
    ahora: local(2026, 11, 14, 9),
    enviar: async (correo) => enviados.push(correo),
  });

  assert.equal(enviados.length, 0);
  await antiguo.reload();
  assert.equal(antiguo.estado, "Cancelado");
});
