// Permite eliminar un cliente conservando sus pagos (MySQL).
// Se puede ejecutar más de una vez: npm run migrar:pagos
//
// Antes, la llave foránea pagos.clienteId borraba en cascada los pagos del
// cliente eliminado. Ahora la columna acepta NULL y la llave usa
// ON DELETE SET NULL: el pago queda para la contabilidad, sin el cliente.
// Respalda antes la base.

import "dotenv/config";
import path from "node:path";
import { QueryTypes } from "sequelize";
import { fileURLToPath } from "node:url";

export const migrarPagosSinCliente = async (sequelize, informar = console.log) => {
  const llaves = await sequelize.query(
    `SELECT k.CONSTRAINT_NAME AS nombre, r.DELETE_RULE AS alBorrar
       FROM information_schema.KEY_COLUMN_USAGE k
       JOIN information_schema.REFERENTIAL_CONSTRAINTS r
         ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
        AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
      WHERE k.TABLE_SCHEMA = DATABASE()
        AND k.TABLE_NAME = 'pagos'
        AND k.COLUMN_NAME = 'clienteId'
        AND k.REFERENCED_TABLE_NAME = 'clientes'`,
    { type: QueryTypes.SELECT }
  );

  const columna = (await sequelize.getQueryInterface().describeTable("pagos")).clienteId;

  if (columna.allowNull && llaves.length > 0 && llaves.every((llave) => llave.alBorrar === "SET NULL")) {
    informar("pagos.clienteId ya conserva los pagos al eliminar un cliente.");
    return false;
  }

  // En MySQL los ALTER TABLE no van en transacción: si algo falla a mitad,
  // basta con volver a ejecutar la migración.
  for (const { nombre } of llaves) {
    await sequelize.query(`ALTER TABLE pagos DROP FOREIGN KEY \`${nombre}\``);
  }

  await sequelize.query("ALTER TABLE pagos MODIFY clienteId INT NULL");

  await sequelize.query(
    `ALTER TABLE pagos ADD CONSTRAINT pagos_clienteId_fk
       FOREIGN KEY (clienteId) REFERENCES clientes (id)
       ON DELETE SET NULL ON UPDATE CASCADE`
  );

  informar("pagos.clienteId acepta NULL y conserva los pagos al eliminar un cliente.");
  return true;
};

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { default: sequelize } = await import("../config/database.js");

  console.log(`Base de datos: ${process.env.DB_NAME}`);

  try {
    await migrarPagosSinCliente(sequelize);
    console.log("Migración completa.");
  } catch (error) {
    console.error("Error en la migración:", error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}
