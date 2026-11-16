/**
 * @file database.js
 * @description Configuración centralizada de la conexión a la base de datos MySQL mediante Sequelize ORM.
 * Administra los parámetros de conexión, la seguridad SSL/TLS (certificados CA y validación de host),
 * el pool de conexiones persistentes, las opciones de dialecto y las directivas por defecto para los modelos.
 */

import fs from 'node:fs';
import { Sequelize } from 'sequelize';
import { env } from './env.js';

/**
 * Construye la configuración de SSL/TLS para la conexión con el servidor MySQL.
 * Evalúa si SSL está activo, carga el certificado de la Autoridad Certificadora (CA)
 * ya sea desde un archivo físico en disco o desde una cadena en variables de entorno,
 * y advierte si la verificación del certificado del servidor está deshabilitada.
 *
 * @returns {object|undefined} Configuración SSL para el dialecto MySQL o undefined si SSL está deshabilitado.
 */
const buildSsl = () => {
  // Si no se requiere SSL en la configuración de entorno, no se aplica ninguna opción SSL
  if (!env.db.ssl) return undefined;

  const ssl = { rejectUnauthorized: env.db.sslRejectUnauthorized };

  if (env.db.sslCa) {
    // DB_SSL_CA puede ser la ruta al .pem o el certificado pegado en una línea con \n
    // Si el archivo existe físicamente se lee desde disco; caso contrario, se procesa la cadena reemplazando '\n' literales
    ssl.ca = fs.existsSync(env.db.sslCa) ? fs.readFileSync(env.db.sslCa, 'utf8') : env.db.sslCa.replace(/\\n/g, '\n');
  }

  // Notificar en consola si se usa SSL sin comprobar la autenticidad del certificado del servidor
  if (!ssl.rejectUnauthorized) {
    console.warn('[db] SSL sin verificación de certificado (DB_SSL_REJECT_UNAUTHORIZED=false). Cargá DB_SSL_CA para verificar el servidor.');
  }

  return ssl;
};

// Genera la configuración SSL a utilizar por la instancia de Sequelize
const ssl = buildSsl();

/**
 * Instancia principal de Sequelize configurada para conectarse a la base de datos MySQL.
 */
const sequelize = new Sequelize(env.db.name, env.db.user, env.db.pass, {
  host: env.db.host,
  port: env.db.port,
  dialect: 'mysql',
  // Activa el log de sentencias SQL solo si DB_LOGGING está habilitado en las variables de entorno
  logging: env.db.logging ? console.log : false,
  // Todas las fechas y horas se guardan en UTC; el frontend las muestra en
  // America/Argentina/Buenos_Aires.
  timezone: '+00:00',
  dialectOptions: {
    // Si la configuración SSL fue generada, se incorpora a las opciones del dialecto
    ...(ssl ? { ssl } : {}),
    dateStrings: false,
    // Mantiene viva la conexión TCP aunque no haya consultas por un rato.
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  },
  // Conexiones persistentes para evitar handshake SSL en cada navegación.
  pool: env.dbPool,
  // Opciones globales por defecto para todos los modelos Sequelize
  define: {
    // Desactiva la creación automática de campos createdAt y updatedAt
    timestamps: false,
    // Utiliza convención snake_case para los nombres de columnas en la base de datos
    underscored: true,
    // Congela los nombres de las tablas para que Sequelize no las pluralice automáticamente
    freezeTableName: true,
  },
});

export default sequelize;
