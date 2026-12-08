// Agrega a los recordatorios la fecha en que el cliente confirmó su clase.
// Se puede ejecutar más de una vez: npm run migrar:confirmaciones
// Ejecútala antes de reiniciar la API con esta versión. Respalda antes la base.

import "dotenv/config";
import path from "node:path";
import { DataTypes } from "sequelize";
import { fileURLToPath } from "node:url";

export const migrarConfirmaciones = async (sequelize, informar = console.log) => {
  const columnas = await sequelize.getQueryInterface().describeTable("recordatorios");

  if (columnas.confirmadaEn) {
    informar("recordatorios.confirmadaEn ya existe.");
    return false;
  }

  await sequelize.getQueryInterface().addColumn("recordatorios", "confirmadaEn", {
    type: DataTypes.DATE,
    allowNull: true,
  });

  informar("recordatorios.confirmadaEn agregada.");
  return true;
};

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { default: sequelize } = await import("../config/database.js");

  console.log(`Base de datos: ${process.env.DB_NAME}`);

  try {
    await migrarConfirmaciones(sequelize);
    console.log("Migración completa.");
  } catch (error) {
    console.error("Error en la migración:", error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}
