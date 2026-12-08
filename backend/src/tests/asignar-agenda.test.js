import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";

// El administrador asigna un cliente eligiendo directamente el profesor, el
// día y la hora, y puede cambiarlos después.
const [
  { default: app },
  { default: sequelize },
  { default: Usuario },
  { default: Cliente },
  { default: Sucursal },
  { default: Plan },
  { default: Profesor },
  { default: Horario },
  { default: Recordatorio },
] = await Promise.all([
  import("../index.js"),
  import("../config/database.js"),
  import("../models/Usuario.js"),
  import("../models/cliente.js"),
  import("../models/sucursal.js"),
  import("../models/plan.js"),
  import("../models/profesor.js"),
  import("../models/horario.js"),
  import("../models/recordatorio.js"),
]);

let token;
const datos = {};
const admin = (metodo, ruta) =>
  request(app)[metodo](ruta).set("Authorization", `Bearer ${token}`);

const nuevoCliente = (nombre) =>
  Cliente.create({ nombres: nombre, nombre, sucursalId: datos.sucursal.id });

const asignar = (clienteId, agenda, planId = datos.individual.id) =>
  admin("post", "/api/asignaciones").send({
    clienteId,
    planId,
    fechaInicio: "2026-11-01",
    ...agenda,
  });

test.before(async () => {
  await sequelize.sync({ force: true });

  await Usuario.create({
    nombre: "Dueño",
    email: "dueno@prueba.cl",
    passwordHash: await bcrypt.hash("Dueno12345", 10),
    rol: "admin",
  });

  token = (
    await request(app)
      .post("/api/auth/login")
      .send({ email: "dueno@prueba.cl", password: "Dueno12345" })
  ).body.token;

  datos.sucursal = await Sucursal.create({ nombre: "Sede Uno", comuna: "La Reina" });
  datos.individual = await Plan.create({ nombre: "Plan 12", precio: 216000, modalidad: "Individual" });
  datos.compartido = await Plan.create({ nombre: "Plan Duo", precio: 300000, modalidad: "Compartido" });
  datos.profe = await Profesor.create({ nombre: "Profe Uno", sucursalId: datos.sucursal.id });
  datos.otroProfe = await Profesor.create({ nombre: "Profe Dos", sucursalId: datos.sucursal.id });
});

test.after(() => sequelize.close());

test("asignar con profesor, día y hora crea el horario y lo reutiliza", async () => {
  const agenda = {
    profesorId: datos.profe.id,
    diaSemana: "Lunes",
    horaInicio: "18:00",
    horaFin: "19:00",
  };

  const primera = await asignar((await nuevoCliente("Uno Lunes")).id, agenda);
  assert.equal(primera.status, 201);

  const horario = await Horario.findByPk(primera.body.horarioId);
  assert.equal(horario.profesorId, datos.profe.id);
  assert.equal(horario.diaSemana, "Lunes");
  assert.equal(horario.horaInicio, "18:00:00");
  assert.equal(horario.modalidad, "Individual");
  assert.equal(horario.cupos, 1);

  // Mismo profesor y hora: es el mismo horario y ya no tiene cupo.
  const lleno = await asignar((await nuevoCliente("Dos Lunes")).id, agenda);
  assert.equal(lleno.status, 409);
  assert.match(lleno.body.mensaje, /cupos/);
  assert.equal(await Horario.count(), 1);
});

test("el plan compartido usa un horario de dos cupos", async () => {
  const agenda = {
    profesorId: datos.profe.id,
    diaSemana: "Miércoles",
    horaInicio: "10:00",
    horaFin: "11:00",
  };

  const a = await asignar((await nuevoCliente("Duo A")).id, agenda, datos.compartido.id);
  const b = await asignar((await nuevoCliente("Duo B")).id, agenda, datos.compartido.id);
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.equal(a.body.horarioId, b.body.horarioId);

  // Un plan individual no entra en la clase compartida del profesor.
  const individual = await asignar((await nuevoCliente("Solo")).id, agenda);
  assert.equal(individual.status, 409);
  assert.match(individual.body.mensaje, /compartido/);
});

test("desde Horarios se elige la modalidad y los cupos de la clase", async () => {
  const sinModalidad = await Plan.create({ nombre: "Plan libre", precio: 100000 });
  const agenda = {
    profesorId: datos.otroProfe.id,
    diaSemana: "Martes",
    horaInicio: "12:00",
    horaFin: "13:00",
    modalidad: "Compartido",
    cupos: 3,
  };

  const creada = await asignar((await nuevoCliente("Grupo A")).id, agenda, sinModalidad.id);
  assert.equal(creada.status, 201);
  const horario = await Horario.findByPk(creada.body.horarioId);
  assert.equal(horario.modalidad, "Compartido");
  assert.equal(horario.cupos, 3);

  // Un plan individual no entra en una clase compartida.
  const distinto = await asignar((await nuevoCliente("Grupo B")).id, agenda);
  assert.equal(distinto.status, 409);
  assert.match(distinto.body.mensaje, /plan es individual/);
});

test("no se crea un horario que choca con otra clase del profesor", async () => {
  const antes = await Horario.count();
  const choque = await asignar((await nuevoCliente("Choque")).id, {
    profesorId: datos.profe.id,
    diaSemana: "Lunes",
    horaInicio: "18:30",
    horaFin: "19:30",
  });

  assert.equal(choque.status, 409);
  assert.equal(await Horario.count(), antes);
});

test("faltan datos o el profesor no existe", async () => {
  const cliente = await nuevoCliente("Datos");

  const sinHora = await asignar(cliente.id, {});
  assert.equal(sinHora.status, 400);

  const sinProfe = await asignar(cliente.id, {
    profesorId: 9999,
    diaSemana: "Viernes",
    horaInicio: "08:00",
    horaFin: "09:00",
  });
  assert.equal(sinProfe.status, 404);
});

test("cambiar profesor u hora de una asignación borra los avisos pendientes", async () => {
  const cliente = await nuevoCliente("Cambia");
  const creada = await asignar(cliente.id, {
    profesorId: datos.profe.id,
    diaSemana: "Jueves",
    horaInicio: "07:00",
    horaFin: "08:00",
  });
  assert.equal(creada.status, 201);

  const aviso = (estado) =>
    Recordatorio.create({
      clienteId: cliente.id,
      tipo: "Clase",
      titulo: "Recordatorio de clase - 2026-11-12",
      mensaje: "Hola",
      fechaEnvio: new Date(),
      estado,
    });
  await aviso("Pendiente");
  await aviso("Enviado");

  // Solo cambia la hora: el profesor y el día se mantienen.
  const hora = await admin("put", `/api/asignaciones/${creada.body.id}`).send({
    horaInicio: "20:00",
    horaFin: "21:00",
  });
  assert.equal(hora.status, 200);
  const nuevo = await Horario.findByPk(hora.body.horarioId);
  assert.notEqual(nuevo.id, creada.body.horarioId);
  assert.equal(nuevo.profesorId, datos.profe.id);
  assert.equal(nuevo.diaSemana, "Jueves");
  assert.equal(nuevo.horaInicio, "20:00:00");

  assert.equal(await Recordatorio.count({ where: { clienteId: cliente.id, estado: "Pendiente" } }), 0);
  assert.equal(await Recordatorio.count({ where: { clienteId: cliente.id, estado: "Enviado" } }), 1);

  // Cambia el profesor y libera el cupo anterior.
  const profe = await admin("put", `/api/asignaciones/${creada.body.id}`).send({
    profesorId: datos.otroProfe.id,
  });
  assert.equal(profe.status, 200);
  const conOtro = await Horario.findByPk(profe.body.horarioId);
  assert.equal(conOtro.profesorId, datos.otroProfe.id);
  assert.equal(conOtro.horaInicio, "20:00:00");

  const libre = await asignar((await nuevoCliente("Ocupa")).id, {
    profesorId: datos.profe.id,
    diaSemana: "Jueves",
    horaInicio: "20:00",
    horaFin: "21:00",
  });
  assert.equal(libre.status, 201);

  // Volver a un horario lleno no se permite, tampoco estando congelada.
  await admin("put", `/api/asignaciones/${creada.body.id}`).send({ estado: "Congelada" });
  const lleno = await admin("put", `/api/asignaciones/${creada.body.id}`).send({
    profesorId: datos.profe.id,
  });
  assert.equal(lleno.status, 409);
});

test("cambiar solo el estado no toca los avisos", async () => {
  const cliente = await nuevoCliente("Estado");
  const creada = await asignar(cliente.id, {
    profesorId: datos.otroProfe.id,
    diaSemana: "Sábado",
    horaInicio: "09:00",
    horaFin: "10:00",
  });
  await Recordatorio.create({
    clienteId: cliente.id,
    tipo: "Clase",
    titulo: "Recordatorio de clase - 2026-11-14",
    mensaje: "Hola",
    fechaEnvio: new Date(),
  });

  const congelar = await admin("put", `/api/asignaciones/${creada.body.id}`).send({ estado: "Congelada" });
  assert.equal(congelar.status, 200);
  assert.equal(congelar.body.horarioId, creada.body.horarioId);
  assert.equal(await Recordatorio.count({ where: { clienteId: cliente.id } }), 1);
});
