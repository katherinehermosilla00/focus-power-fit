import express from "express";
import { verificarToken, verificarRol } from "../authMiddleware.js";

import {
  obtenerRecordatorios,
  crearRecordatorio,
  actualizarRecordatorio,
  eliminarRecordatorio,
  limpiarHistorial,
} from "../controllers/recordatorioController.js";

const router = express.Router();

router.use(verificarToken, verificarRol("admin"));

router.get("/", obtenerRecordatorios);
router.post("/", crearRecordatorio);
router.put("/:id", actualizarRecordatorio);
router.delete("/historial", limpiarHistorial);
router.delete("/:id", eliminarRecordatorio);

export default router;