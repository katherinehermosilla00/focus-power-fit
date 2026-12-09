import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";

const [
  { default: app },
  { default: sequelize },
  { default: Usuario },
  { default: Cliente },
  { default: Recordatorio },
  { procesarRecordatorios },
] = await Promise.all([
  import("../index.js"),
  import("../config/database.js"),
  import("../models/Usuario.js"),
  import("../models/cliente.js"),
  import("../models/recordatorio.js"),
  import("../services/recordatorioScheduler.js"),
]);

let tokenAdmin;
let tokenCliente;

const login = async (email, password) =>
  (await request(app).post("/api/auth/login").send({ email, password })).body.token;

const admin = (metodo) =>
  request(app)[metodo]("/api/clientes/invitaciones").set("Authorization", `Bearer ${tokenAdmin}`);

test.before(async () => {
  await sequelize.sync({ force: true });

  await Usuario.bulkCreate([
    {
      nombre: "Dueño",
      email: "dueno@prueba.cl",
      passwordHash: await bcrypt.hash("Dueno12345", 10),
      rol: "admin",
    },
    {
      nombre: "Ana",
      email: "ana@prueba.cl",
      passwordHash: await bcrypt.hash("Ana1234567", 10),
      rol: "cliente",
    },
  ]);

  await Cliente.bulkCreate([
    // Ana ya tiene cuenta: no se invita.
    { nombres: "Ana", nombre: "Ana Soto", email: "ana@prueba.cl" },
    // Cargados desde Excel, sin cuenta.
    { nombres: "Berta", nombre: "Berta Rojas", email: "Berta@Prueba.cl" },
    { nombres: "Carlos", nombre: "Carlos Díaz", email: "carlos@prueba.cl" },
    // Inactivo, sin correo o con correo inválido: no se invitan.
    { nombres: "Dora", nombre: "Dora Paz", email: "dora@prueba.cl", estado: "Inactivo" },
    { nombres: "Eva", nombre: "Eva Luna", email: null },
    { nombres: "Fito", nombre: "Fito Paez", email: "sin-arroba" },
  ]);

  tokenAdmin = await login("dueno@prueba.cl", "Dueno12345");
  tokenCliente = await login("ana@prueba.cl", "Ana1234567");
});

test.after(async () => {
  await sequelize.close();
});

test("Cuenta los clientes activos con correo que no tienen cuenta", async () => {
  const res = await admin("get");

  assert.equal(res.status, 200);
  assert.equal(res.body.sinCuenta, 2);
  assert.equal(res.body.porInvitar, 2);
});

test("Solo el administrador invita", async () => {
  const res = await request(app)
    .post("/api/clientes/invitaciones")
    .set("Authorization", `Bearer ${tokenCliente}`);

  assert.equal(res.status, 403);
});

test("Invitar programa un correo por cliente y no repite a los ya invitados", async () => {
  const res = await admin("post");

  assert.equal(res.status, 201);
  assert.equal(res.body.invitados, 2);

  const invitaciones = await Recordatorio.findAll({ where: { tipo: "Otro" } });
  assert.equal(invitaciones.length, 2);
  assert.ok(invitaciones.every(({ estado }) => estado === "Pendiente"));

  const otraVez = await admin("post");
  assert.equal(otraVez.body.invitados, 0);
  assert.equal((await admin("get")).body.porInvitar, 0);
});

test("La invitación lleva el botón para crear la cuenta y no se envía a quien ya la creó", async () => {
  // Carlos crea su cuenta antes de que salga la invitación.
  await Usuario.create({
    nombre: "Carlos",
    email: "carlos@prueba.cl",
    passwordHash: await bcrypt.hash("Carlos12345", 10),
    rol: "cliente",
  });

  const enviados = [];
  const resultado = await procesarRecordatorios({
    enviar: async (correo) => enviados.push(correo),
  });

  assert.equal(resultado.enviados, 1);
  assert.equal(enviados[0].to, "Berta@Prueba.cl");
  assert.equal(enviados[0].subject, "Activa tu cuenta en Focus Power Fit");
  assert.match(enviados[0].html, /Activar mi cuenta/);
  assert.match(enviados[0].text, /\/activar\//);
  assert.match(enviados[0].text, /Hola Berta,/);

  const deCarlos = await Recordatorio.findOne({
    where: { tipo: "Otro", estado: "Cancelado" },
  });
  assert.ok(deCarlos);
});
