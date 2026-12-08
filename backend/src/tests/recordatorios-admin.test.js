import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";

// El administrador registra, cancela, elimina y limpia recordatorios.
const [
  { default: app },
  { default: sequelize },
  { default: Usuario },
  { default: Cliente },
  { default: Recordatorio },
] = await Promise.all([
  import("../index.js"),
  import("../config/database.js"),
  import("../models/Usuario.js"),
  import("../models/cliente.js"),
  import("../models/recordatorio.js"),
]);

let token;
let cliente;
const admin = (metodo, ruta) =>
  request(app)[metodo](ruta).set("Authorization", `Bearer ${token}`);

const DIA_MS = 24 * 60 * 60 * 1000;
const haceDias = (dias) => new Date(Date.now() - dias * DIA_MS);

const aviso = (datos) =>
  Recordatorio.create({
    clienteId: cliente.id,
    tipo: "Clase",
    titulo: "Recordatorio de clase - 2026-11-10",
    mensaje: "Hola",
    fechaEnvio: haceDias(3),
    estado: "Enviado",
    ...datos,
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

  cliente = await Cliente.create({ nombres: "Ana", nombre: "Ana Prueba" });
});

test.after(() => sequelize.close());

test("el administrador registra un recordatorio, pero no uno de clase", async () => {
  const otro = await admin("post", "/api/recordatorios").send({
    clienteId: cliente.id,
    tipo: "Vencimiento",
    titulo: "Tu plan vence pronto",
    mensaje: "Renueva tu plan para seguir entrenando.",
    fechaEnvio: new Date(Date.now() + DIA_MS).toISOString(),
  });
  assert.equal(otro.status, 201);
  assert.equal(otro.body.recordatorio.estado, "Pendiente");

  const clase = await admin("post", "/api/recordatorios").send({
    clienteId: cliente.id,
    tipo: "Clase",
    titulo: "Clase",
    mensaje: "Hola",
    fechaEnvio: new Date().toISOString(),
  });
  assert.equal(clase.status, 400);
});

test("el aviso de una clase que aún no ocurre no se borra", async () => {
  const proximo = await aviso({ fechaEnvio: new Date(), estado: "Pendiente" });

  const borrar = await admin("delete", `/api/recordatorios/${proximo.id}`);
  assert.equal(borrar.status, 409);
  assert.match(borrar.body.mensaje, /Cancelar envío/);

  const cancelar = await admin("put", `/api/recordatorios/${proximo.id}`).send({ estado: "Cancelado" });
  assert.equal(cancelar.status, 200);

  const pasado = await aviso({});
  const borrarPasado = await admin("delete", `/api/recordatorios/${pasado.id}`);
  assert.equal(borrarPasado.status, 200);
  assert.equal(await Recordatorio.findByPk(pasado.id), null);
});

test("limpiar el historial deja los pendientes y las clases que no ocurren", async () => {
  await Recordatorio.destroy({ where: {} });

  const enviado = await aviso({});
  const cancelado = await aviso({ estado: "Cancelado", fechaEnvio: haceDias(10) });
  const otro = await aviso({ tipo: "Otro", titulo: "Aviso", fechaEnvio: new Date() });
  const pendiente = await aviso({ estado: "Pendiente", fechaEnvio: haceDias(5) });
  const proximo = await aviso({ fechaEnvio: new Date() });

  const limpiar = await admin("delete", "/api/recordatorios/historial");
  assert.equal(limpiar.status, 200);
  assert.equal(limpiar.body.eliminados, 3);

  for (const borrado of [enviado, cancelado, otro]) {
    assert.equal(await Recordatorio.findByPk(borrado.id), null);
  }
  for (const queda of [pendiente, proximo]) {
    assert.ok(await Recordatorio.findByPk(queda.id));
  }
});
