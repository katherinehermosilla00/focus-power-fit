import express from "express";
import {
  verificarToken,
  verificarRol,
} from "../authMiddleware.js";

import {
  obtenerClientes,
  crearCliente,
  actualizarCliente,
  eliminarCliente,
  obtenerMiDashboard,
  obtenerMiContrato,
  cancelarMiClase,
  confirmarMiClase,
} from "../controllers/clienteController.js";
import {
  invitarClientes,
  resumenInvitaciones,
} from "../controllers/invitacionController.js";

const router = express.Router();

router.get(
  "/",
  verificarToken,
  verificarRol("admin"),
  obtenerClientes
);

router.get(
  "/mi-dashboard",
  verificarToken,
  verificarRol("cliente"),
  obtenerMiDashboard
);

router.get(
  "/mi-contrato",
  verificarToken,
  verificarRol("cliente"),
  obtenerMiContrato
);

router.post(
  "/mi-clase/cancelar",
  verificarToken,
  verificarRol("cliente"),
  cancelarMiClase
);

router.post(
  "/mi-clase/confirmar",
  verificarToken,
  verificarRol("cliente"),
  confirmarMiClase
);

router.get(
  "/invitaciones",
  verificarToken,
  verificarRol("admin"),
  resumenInvitaciones
);

router.post(
  "/invitaciones",
  verificarToken,
  verificarRol("admin"),
  invitarClientes
);

router.post(
  "/",
  verificarToken,
  verificarRol("admin"),
  crearCliente
);

router.put(
  "/:id",
  verificarToken,
  verificarRol("admin"),
  actualizarCliente
);

router.delete(
  "/:id",
  verificarToken,
  verificarRol("admin"),
  eliminarCliente
);

export default router;