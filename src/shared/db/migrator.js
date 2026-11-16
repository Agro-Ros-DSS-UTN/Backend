/**
 * @file migrator.js
 * @description Motor propio y ligero de migraciones de base de datos para MySQL/MariaDB.
 * Permite ejecutar transformaciones de esquema y datos versionadas de manera secuencial e idempotente.
 * Registra las migraciones aplicadas en la tabla `migrations`, gestiona la compatibilidad con esquemas
 * históricos (migrando la vieja tabla `migraciones`), previene colisiones entre múltiples instancias
 * mediante bloqueos de base de datos (`GET_LOCK`) y soporta operaciones de rollback.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSchemaHelpers } from './schema.js';

// Motor de migraciones propio (sin dependencias extra).
// - Cada archivo de src/shared/db/migrations exporta { description, up(ctx) } y,
//   cuando se puede, down(ctx).
// - Las migraciones aplicadas se registran en la tabla `migrations`.
// - Un lock de MySQL (GET_LOCK) evita que dos instancias migren a la vez.

/** Directorio donde se almacenan los archivos individuales de migración */
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
/** Nombre del candado a nivel de base de datos para evitar ejecuciones concurrentes */
const LOCK = 'crm_agroros_migrations';

// Hasta la 0011 el registro se llamaba `migraciones` y los archivos tenían
// nombres en español. Se traduce una sola vez, antes de comparar.
/** Nombre histórico de la tabla de migraciones en versiones anteriores */
const LEGACY_TABLE = 'migraciones';
/** Mapeo de nombres de archivos legados en español a sus versiones equivalentes en inglés */
const LEGACY_FILES = {
  '0002_respaldo_v1.js': '0002_backup_v1.js',
  '0003_usuarios_territorio.js': '0003_users_territory.js',
  '0004_empresas_contactos.js': '0004_companies_contacts.js',
  '0005_catalogo.js': '0005_catalog.js',
  '0006_comercial.js': '0006_commercial.js',
  '0007_planificacion.js': '0007_planning.js',
  '0008_servicios.js': '0008_services.js',
  '0009_integridad.js': '0009_integrity.js',
  '0010_emails_de_relleno.js': '0010_placeholder_emails.js',
  '0011_dni_de_relleno.js': '0011_placeholder_national_ids.js',
};

// Las migraciones no se suben al repositorio (se corren desde la PC con
// npm run db:migrate), así que en el servidor la carpeta no existe. Para no
// arrancar contra una base vieja, el servidor exige que esté aplicada la última
// migración que conoce el código. Al agregar una migración, actualizar este nombre.
/** Nombre de la última migración obligatoria requerida por el código del backend */
export const LATEST_MIGRATION = '0013_evaluation_number.js';

/**
 * Lee los archivos de migración existentes en el directorio local,
 * filtrando por el patrón numérico estándar '0000_nombre.js' y ordenándolos cronológicamente.
 * @returns {string[]} Lista ordenada de nombres de archivos de migración.
 */
export const listMigrationFiles = () =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d{4}_.+\.js$/.test(f)).sort() : [];

/**
 * Adapta la tabla de versiones heredada ('migraciones') a la nueva nomenclatura en inglés ('migrations'),
 * renombrando tanto la tabla como sus columnas y normalizando los nombres de archivos viejos.
 * @param {object} h - Instancia de utilidades de esquema (schema helpers).
 */
const upgradeLegacyTable = async (h) => {
  // Si no existe la tabla vieja o ya existe la nueva, no se realiza ninguna acción
  if (!(await h.hasTable(LEGACY_TABLE)) || (await h.hasTable('migrations'))) return;

  // Renombrar la tabla al estándar actual
  await h.q(`RENAME TABLE ${LEGACY_TABLE} TO migrations`);

  // Renombrar las columnas históricas a su denominación en inglés
  for (const [from, to] of [['nombre', 'name'], ['descripcion', 'description'], ['ejecutada_en', 'executed_at'], ['duracion_ms', 'duration_ms']]) {
    if (await h.hasColumn('migrations', from)) await h.q(`ALTER TABLE migrations RENAME COLUMN ${from} TO ${to}`);
  }

  // Actualizar los registros históricos para que coincidan con los nuevos nombres de archivo
  for (const [from, to] of Object.entries(LEGACY_FILES)) {
    await h.q('UPDATE migrations SET name = ? WHERE name = ?', [to, from]);
  }
};

/**
 * Garantiza que la tabla de control `migrations` exista en la base de datos,
 * ejecutando antes la adaptación del esquema heredado si correspondiera.
 * @param {object} h - Instancia de utilidades de esquema (schema helpers).
 */
const ensureTable = async (h) => {
  await upgradeLegacyTable(h);
  await h.q(`CREATE TABLE IF NOT EXISTS migrations (
         name VARCHAR(190) NOT NULL PRIMARY KEY,
         description VARCHAR(255) NULL,
         executed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         duration_ms INT NULL
       ) ENGINE=InnoDB`);
};

/**
 * Consulta el estado actual de las migraciones, contrastando las que ya figuran en la base
 * de datos con los archivos disponibles físicamente en el disco.
 * @param {object} sequelize - Instancia de Sequelize.
 * @returns {Promise<Array<{name: string, applied: boolean}>>} Estado de aplicación de cada migración.
 */
export const migrationStatus = async (sequelize) => {
  const h = createSchemaHelpers(sequelize);
  await ensureTable(h);

  // Obtiene el conjunto de migraciones ya registradas en la tabla
  const done = new Set((await h.rows('SELECT name FROM migrations')).map((r) => r.name));
  const files = listMigrationFiles();

  // Si no hay archivos locales (ej. en el servidor de producción donde no se suben los scripts),
  // se valida únicamente si la última migración requerida está aplicada en la BD
  if (!files.length) return [{ name: LATEST_MIGRATION, applied: done.has(LATEST_MIGRATION) }];

  // Advierte si el valor de LATEST_MIGRATION en código quedó desactualizado respecto a los archivos en disco
  if (files.at(-1) !== LATEST_MIGRATION) console.warn(`[migraciones] LATEST_MIGRATION (${LATEST_MIGRATION}) no es la última migración (${files.at(-1)}): actualizalo en src/db/migrator.js.`);

  return files.map((f) => ({ name: f, applied: done.has(f) }));
};

/**
 * Retorna exclusivamente las migraciones que aún no fueron aplicadas a la base de datos.
 * @param {object} sequelize - Instancia de Sequelize.
 * @returns {Promise<Array<{name: string, applied: boolean}>>} Lista de migraciones pendientes.
 */
export const pendingMigrations = async (sequelize) => (await migrationStatus(sequelize)).filter((m) => !m.applied);

/**
 * Ejecuta una función protegida por un lock distribuido de MySQL (GET_LOCK),
 * asegurando que solo una instancia realice tareas de migración en simultáneo.
 * @param {object} h - Utilidades de esquema.
 * @param {Function} fn - Función asíncrona a ejecutar bajo el lock.
 * @returns {Promise<any>} Resultado de la función ejecutada.
 */
const withLock = async (h, fn) => {
  let locked = false;
  try {
    // Solicita un lock con timeout de 60 segundos
    const r = await h.one(`SELECT GET_LOCK('${LOCK}', 60) AS l`);
    locked = Number(r?.l) === 1;
  } catch {
    // Si el motor no soporta GET_LOCK, se asume adquirido y continúa
    locked = true; // motores sin GET_LOCK: se sigue sin lock
  }
  if (!locked) throw new Error('Otra instancia está ejecutando migraciones. Reintentá en unos segundos.');

  try {
    return await fn();
  } finally {
    // Libera siempre el lock al finalizar o ante fallos
    await h.q(`SELECT RELEASE_LOCK('${LOCK}')`).catch(() => {});
  }
};

/**
 * Ejecuta todas las migraciones pendientes en orden cronológico hasta alcanzar opcionalmente una meta (`to`).
 * Importa dinámicamente cada archivo, ejecuta su método `up()` y registra la ejecución en la tabla `migrations`.
 *
 * @param {object} sequelize - Instancia de Sequelize.
 * @param {object} [options] - Parámetros de ejecución.
 * @param {Function} [options.log=console.log] - Función para salida de mensajes informativos.
 * @param {string} [options.to] - Nombre de migración límite hasta la cual ejecutar.
 * @returns {Promise<Array<{name: string, ms: number, report: string[]}>>} Registro de migraciones aplicadas.
 */
export const runMigrations = async (sequelize, { log = console.log, to } = {}) => {
  if (!fs.existsSync(dir)) throw new Error('Las migraciones no están en este equipo: correlas desde la PC con "npm run db:migrate".');
  const h = createSchemaHelpers(sequelize);
  await ensureTable(h);

  return withLock(h, async () => {
    // Filtra las pendientes respetando el límite opcional `to`
    const pending = (await pendingMigrations(sequelize)).filter((m) => !to || m.name <= to);
    const applied = [];

    for (const m of pending) {
      // Importación dinámica del archivo de migración
      const mod = await import(pathToFileURL(path.join(dir, m.name)).href);
      const started = Date.now();
      log(`[migraciones] → ${m.name}: ${mod.description || ''}`);
      const report = [];

      // Ejecuta la rutina de actualización pasando el contexto con sequelize, helpers y logger
      await mod.up({ sequelize, h, log: (msg) => { report.push(msg); log(`    ${msg}`); } });
      const ms = Date.now() - started;

      // Guarda el registro de la migración ejecutada en la base de datos
      await h.q('INSERT INTO migrations (name, description, duration_ms) VALUES (?, ?, ?)', [m.name, (mod.description || '').slice(0, 255), ms]);
      applied.push({ name: m.name, ms, report });
    }

    if (!applied.length) log('[migraciones] La base ya está al día.');
    return applied;
  });
};

/**
 * Revierte la última migración registrada en la base de datos ejecutando su método `down()`.
 * Si la migración no posee método reversible, arroja un error requiriendo restauración manual.
 *
 * @param {object} sequelize - Instancia de Sequelize.
 * @param {object} [options] - Parámetros de ejecución.
 * @param {Function} [options.log=console.log] - Función de log.
 */
export const rollbackLast = async (sequelize, { log = console.log } = {}) => {
  const h = createSchemaHelpers(sequelize);
  await ensureTable(h);

  return withLock(h, async () => {
    // Obtiene la última migración aplicada ordenada descendentemente
    const last = await h.one('SELECT name FROM migrations ORDER BY name DESC LIMIT 1');
    if (!last) return log('[migraciones] No hay migraciones para revertir.');

    // Carga el archivo correspondiente para ejecutar su función de reversión
    const mod = await import(pathToFileURL(path.join(dir, last.name)).href);
    if (typeof mod.down !== 'function') {
      throw new Error(`${last.name} no se puede revertir automáticamente: restaurá desde el respaldo .sql (npm run db:restore, ver docs/MIGRATION_V2.md).`);
    }

    log(`[migraciones] ← revirtiendo ${last.name}`);
    // Ejecuta la rutina down() y desmarca la migración eliminando su registro de la tabla
    await mod.down({ sequelize, h, log });
    await h.q('DELETE FROM migrations WHERE name = ?', [last.name]);
  });
};
