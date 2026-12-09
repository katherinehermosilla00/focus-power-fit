import test, { mock } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

const [
  { default: app },
  { default: sequelize },
  { default: Usuario },
  { default: Cliente },
  { transporter },
] = await Promise.all([
  import("../index.js"),
  import("../config/database.js"),
  import("../models/Usuario.js"),
  import("../models/cliente.js"),
  import("../config/mailer.js"),
]);

app.set("trust proxy", 1);
let ipSiguiente = 1;
const nuevaIp = () => `203.0.113.${ipSiguiente++}`;

const correos = [];

const post = (ruta, cuerpo) =>
  request(app).post(ruta).set("X-Forwarded-For", nuevaIp()).send(cuerpo);

// Los correos se envían sin esperar: se espera a que llegue el del destinatario.
const correoPara = async (email) => {
  for (let i = 0; i < 50; i += 1) {
    const correo = correos.filter((c) => c.to === email).at(-1);
    if (correo) return correo;
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
  return undefined;
};

test.before(async () => {
  await sequelize.sync({ force: true });

  mock.method(transporter, "sendMail", async (correo) => {
    correos.push(correo);
    return {};
  });
});

test.after(async () => {
  mock.restoreAll();
  await sequelize.close();
});

test("Un cliente cargado por el gimnasio activa su cuenta solo con código y contraseña", async () => {
  const email = "ficha@prueba.cl";
  await Cliente.create({
    nombres: "Rosa",
    apellidos: "Díaz",
    nombre: "Rosa Díaz",
    email,
    telefono: "911111111",
  });

  const solicitud = await post("/api/auth/activar", { email });
  assert.equal(solicitud.status, 202);

  const correo = await correoPara(email);
  assert.match(correo.subject, /Activa tu cuenta/);
  const codigo = correo.html.match(/\b\d{6}\b/)?.[0];
  assert.ok(codigo);

  const sinTerminos = await post("/api/auth/activar/confirmar", {
    email,
    codigo,
    password: "Fuerte123",
  });
  assert.equal(sinTerminos.status, 400);

  const activacion = await post("/api/auth/activar/confirmar", {
    email,
    codigo,
    password: "Fuerte123",
    aceptaTerminos: true,
  });
  assert.equal(activacion.status, 201);
  assert.equal(activacion.body.user.rol, "cliente");
  assert.equal(activacion.body.user.nombre, "Rosa Díaz");

  const login = await post("/api/auth/login", { email, password: "Fuerte123" });
  assert.equal(login.status, 200);

  // La ficha no se duplica.
  assert.equal(await Cliente.count({ where: { email } }), 1);
});

test("Sin ficha del gimnasio no se entrega código ni se crea cuenta", async () => {
  const email = "desconocido@prueba.cl";

  const solicitud = await post("/api/auth/activar", { email });
  assert.equal(solicitud.status, 202);

  const correo = await correoPara(email);
  assert.match(correo.subject, /No encontramos tu ficha/);
  assert.doesNotMatch(correo.html, /\b\d{6}\b/);

  const activacion = await post("/api/auth/activar/confirmar", {
    email,
    codigo: "123456",
    password: "Fuerte123",
    aceptaTerminos: true,
  });
  assert.equal(activacion.status, 400);
  assert.equal(await Usuario.count({ where: { email } }), 0);
});

test("Un código equivocado no activa la cuenta", async () => {
  const email = "otra.ficha@prueba.cl";
  await Cliente.create({ nombres: "Luis", nombre: "Luis Soto", email });

  await post("/api/auth/activar", { email });
  const codigo = (await correoPara(email)).html.match(/\b\d{6}\b/)?.[0];
  const equivocado = codigo === "000000" ? "111111" : "000000";

  const activacion = await post("/api/auth/activar/confirmar", {
    email,
    codigo: equivocado,
    password: "Fuerte123",
    aceptaTerminos: true,
  });
  assert.equal(activacion.status, 400);
  assert.equal(await Usuario.count({ where: { email } }), 0);
});
