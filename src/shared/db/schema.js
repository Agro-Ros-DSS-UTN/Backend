/**
 * @file schema.js
 * @description Utilidades de DDL (Data Definition Language) idempotentes para MySQL y MariaDB.
 * Proporciona métodos auxiliares para consultar el catálogo del sistema (`information_schema`)
 * antes de aplicar modificaciones estructurales (tablas, columnas, índices, claves foráneas, collations).
 * Esto garantiza que las operaciones puedan reintentarse con seguridad ante caídas o ejecuciones parciales.
 */

// Helpers de DDL idempotentes para MySQL / MariaDB.
// Cada operación primero consulta information_schema, así una migración que
// falló a mitad de camino se puede volver a ejecutar sin romper nada.

/**
 * Crea y expone un conjunto de funciones auxiliares vinculadas a la conexión Sequelize y su base de datos activa.
 * @param {object} sequelize - Instancia configurada de Sequelize.
 * @returns {object} Objeto con funciones para inspección y alteración segura del esquema relacional.
 */
export const createSchemaHelpers = (sequelize) => {
  /** Nombre de la base de datos actualmente seleccionada */
  const db = sequelize.config.database;

  /** Ejecuta una consulta SQL cruda con reemplazo de parámetros */
  const q = (sql, replacements) => sequelize.query(sql, { replacements, raw: true });
  /** Ejecuta una consulta y retorna el array de filas obtenido */
  const rows = async (sql, replacements) => (await sequelize.query(sql, { replacements, raw: true }))[0];
  /** Ejecuta una consulta y retorna únicamente la primera fila del resultado */
  const one = async (sql, replacements) => (await rows(sql, replacements))[0];
  /** Escapa un valor literal para su inserción segura en sentencias SQL */
  const esc = (v) => sequelize.escape(v);
  /** Escapa identificadores (tablas o columnas) encerrándolos en backticks de MySQL */
  const id = (name) => `\`${String(name).replace(/`/g, '')}\``;

  /**
   * Comprueba si una tabla existe en la base de datos activa consultando information_schema.TABLES.
   * @param {string} table - Nombre de la tabla a verificar.
   * @returns {Promise<boolean>} True si la tabla existe.
   */
  const hasTable = async (table) =>
    Boolean(await one('SELECT 1 AS x FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [db, table]));

  /**
   * Obtiene la definición y metadatos de una columna desde information_schema.COLUMNS.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la columna.
   * @returns {Promise<object|undefined>} Objeto con atributos de la columna o undefined si no existe.
   */
  const getColumn = (table, column) =>
    one(
      `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA, COLUMN_KEY
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [db, table, column]
    );

  /**
   * Comprueba si una columna específica existe dentro de una tabla.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la columna.
   * @returns {Promise<boolean>} True si la columna existe.
   */
  const hasColumn = async (table, column) => Boolean(await getColumn(table, column));

  /**
   * Obtiene la lista completa de nombres de columnas de una tabla dada.
   * @param {string} table - Nombre de la tabla.
   * @returns {Promise<string[]>} Lista de nombres de columnas.
   */
  const columns = async (table) =>
    (await rows('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [db, table])).map(
      (r) => r.COLUMN_NAME
    );

  /**
   * Cuenta la cantidad de filas en una tabla con una condición opcional.
   * @param {string} table - Nombre de la tabla.
   * @param {string} [where='1=1'] - Cláusula WHERE opcional.
   * @returns {Promise<number>} Cantidad de registros encontrados.
   */
  const count = async (table, where = '1=1') => Number((await one(`SELECT COUNT(*) AS n FROM ${id(table)} WHERE ${where}`)).n);

  /**
   * Renombra una tabla existente a un nuevo nombre de forma segura e idempotente.
   * @param {string} from - Nombre actual de la tabla.
   * @param {string} to - Nuevo nombre destino.
   */
  const renameTable = async (from, to) => {
    if ((await hasTable(from)) && !(await hasTable(to))) await q(`RENAME TABLE ${id(from)} TO ${id(to)}`);
  };

  // Arma la definición de una columna existente para usarla en un CHANGE.
  /**
   * Reconstruye la especificación DDL de una columna existente a partir de sus metadatos,
   * permitiendo sobrescribir tipo, nulabilidad, valor por defecto o extras (ej. auto_increment).
   * @param {object} col - Metadatos de la columna obtenidos de information_schema.
   * @param {object} [overrides={}] - Modificaciones opcionales a aplicar sobre la definición.
   * @returns {string} Fragmento SQL con la definición de la columna.
   */
  const columnDefinition = (col, overrides = {}) => {
    const type = overrides.type || col.COLUMN_TYPE;
    const nullable = overrides.nullable !== undefined ? overrides.nullable : col.IS_NULLABLE === 'YES';
    let def = `${type}${nullable ? ' NULL' : ' NOT NULL'}`;
    let dflt = overrides.default !== undefined ? overrides.default : col.COLUMN_DEFAULT;
    if (dflt !== null && dflt !== undefined && overrides.default === undefined) {
      const s = String(dflt);
      if (s.toUpperCase() === 'NULL') dflt = null;
      else if (/^current_timestamp/i.test(s) || /^'.*'$/.test(s) || /^-?\d+(\.\d+)?$/.test(s)) dflt = s;
      else dflt = sequelize.escape(s);
    }
    if (dflt !== null && dflt !== undefined) def += ` DEFAULT ${dflt}`;
    const extra = String(overrides.extra !== undefined ? overrides.extra : col.EXTRA || '');
    if (/auto_increment/i.test(extra)) def += ' AUTO_INCREMENT';
    return def;
  };

  /**
   * Renombra una columna en una tabla utilizando ALTER TABLE ... CHANGE, preservando su definición.
   * @param {string} table - Nombre de la tabla.
   * @param {string} from - Nombre actual de la columna.
   * @param {string} to - Nuevo nombre para la columna.
   * @param {object} [overrides] - Sobrescrituras opcionales de tipo o defaults.
   */
  const renameColumn = async (table, from, to, overrides) => {
    if (!(await hasTable(table))) return;
    const col = await getColumn(table, from);
    if (!col || (await hasColumn(table, to))) return;
    await q(`ALTER TABLE ${id(table)} CHANGE ${id(from)} ${id(to)} ${columnDefinition(col, overrides)}`);
  };

  /**
   * Modifica los atributos de una columna existente mediante ALTER TABLE ... MODIFY.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la columna.
   * @param {object} overrides - Nuevos atributos de definición (tipo, nulabilidad, etc.).
   */
  const modifyColumn = async (table, column, overrides) => {
    const col = await getColumn(table, column);
    if (!col) return;
    await q(`ALTER TABLE ${id(table)} MODIFY ${id(column)} ${columnDefinition(col, overrides)}`);
  };

  /**
   * Añade una nueva columna a una tabla existente solo si no fue creada previamente.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la nueva columna.
   * @param {string} definition - Definición SQL de la columna (tipo, nulabilidad, default).
   * @param {string} [after] - Nombre de columna existente tras la cual posicionar la nueva.
   * @returns {Promise<boolean>} True si la columna fue agregada; false si ya existía.
   */
  const addColumn = async (table, column, definition, after) => {
    if (await hasColumn(table, column)) return false;
    await q(`ALTER TABLE ${id(table)} ADD COLUMN ${id(column)} ${definition}${after ? ` AFTER ${id(after)}` : ''}`);
    return true;
  };

  /**
   * Elimina una columna de una tabla de manera segura, eliminando previamente
   * cualquier clave foránea o índice que dependa de ella.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la columna a remover.
   */
  const dropColumn = async (table, column) => {
    if (!(await hasColumn(table, column))) return;
    await dropForeignKeysOn(table, column);
    await dropIndexesOn(table, column);
    await q(`ALTER TABLE ${id(table)} DROP COLUMN ${id(column)}`);
  };

  /**
   * Consulta las restricciones de clave foránea existentes en una tabla o en toda la base de datos.
   * @param {string} [table] - Nombre opcional de la tabla. Si se omite, retorna todas las de la BD.
   * @returns {Promise<Array<{name: string, tableName: string, columnName: string}>>} Lista de foreign keys.
   */
  const foreignKeys = (table) =>
    rows(
      `SELECT DISTINCT k.CONSTRAINT_NAME AS name, k.TABLE_NAME AS tableName, k.COLUMN_NAME AS columnName
         FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.CONSTRAINT_SCHEMA = k.TABLE_SCHEMA AND r.TABLE_NAME = k.TABLE_NAME
        WHERE k.TABLE_SCHEMA = ? ${table ? 'AND k.TABLE_NAME = ?' : ''} AND k.REFERENCED_TABLE_NAME IS NOT NULL`,
      table ? [db, table] : [db]
    );

  /**
   * Elimina todas las restricciones de clave foránea asociadas a una tabla o a una columna en particular.
   * @param {string} table - Nombre de la tabla.
   * @param {string} [column] - Nombre opcional de la columna específica.
   */
  const dropForeignKeysOn = async (table, column) => {
    for (const fk of await foreignKeys(table)) {
      if (!column || fk.columnName === column) {
        await q(`ALTER TABLE ${id(fk.tableName)} DROP FOREIGN KEY ${id(fk.name)}`).catch(() => {});
      }
    }
  };

  /**
   * Elimina de manera incondicional todas las claves foráneas de toda la base de datos.
   * Esencial antes de operaciones estructurales masivas como la normalización de juegos de caracteres.
   */
  const dropAllForeignKeys = async () => {
    for (const fk of await foreignKeys()) {
      await q(`ALTER TABLE ${id(fk.tableName)} DROP FOREIGN KEY ${id(fk.name)}`).catch(() => {});
    }
  };

  /**
   * Obtiene información sobre los índices configurados en una tabla.
   * @param {string} table - Nombre de la tabla.
   * @returns {Promise<Array<{name: string, nonUnique: number, cols: string}>>} Información de índices.
   */
  const indexes = (table) =>
    rows(
      `SELECT INDEX_NAME AS name, NON_UNIQUE AS nonUnique, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
         FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
        GROUP BY INDEX_NAME, NON_UNIQUE`,
      [db, table]
    );

  /**
   * Elimina los índices no primarios de una tabla que hagan referencia a una columna determinada.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la columna asociada a los índices a remover.
   */
  const dropIndexesOn = async (table, column) => {
    for (const ix of await indexes(table)) {
      if (ix.name === 'PRIMARY') continue;
      if (String(ix.cols).split(',').includes(column)) {
        await q(`ALTER TABLE ${id(table)} DROP INDEX ${id(ix.name)}`).catch(() => {});
      }
    }
  };

  /**
   * Añade un índice (simple o único) sobre un conjunto de columnas si no existe aún un índice con ese nombre.
   * @param {string} table - Nombre de la tabla.
   * @param {string} name - Nombre identificador del índice.
   * @param {string[]} cols - Array con los nombres de las columnas que componen el índice.
   * @param {object} [options] - Opciones adicionales.
   * @param {boolean} [options.unique=false] - Define si el índice debe ser de valores únicos.
   */
  const addIndex = async (table, name, cols, { unique = false } = {}) => {
    if ((await indexes(table)).some((ix) => ix.name === name)) return;
    await q(`ALTER TABLE ${id(table)} ADD ${unique ? 'UNIQUE ' : ''}INDEX ${id(name)} (${cols.map(id).join(', ')})`);
  };

  /**
   * Crea una restricción de clave foránea entre tablas con soporte de nombres seguros y reglas referenciales.
   * @param {string} table - Tabla origen.
   * @param {string} column - Columna origen que almacena la clave foránea.
   * @param {string} refTable - Tabla referenciada (destino).
   * @param {string} refColumn - Columna clave referenciada en la tabla destino.
   * @param {object} [options] - Parámetros de integridad referencial.
   * @param {string} [options.onDelete='RESTRICT'] - Acción en eliminación (RESTRICT, CASCADE, SET NULL).
   * @param {string} [options.onUpdate='CASCADE'] - Acción en actualización.
   * @param {string} [options.name] - Nombre personalizado para la constraint.
   */
  const addForeignKey = async (table, column, refTable, refColumn, { onDelete = 'RESTRICT', onUpdate = 'CASCADE', name } = {}) => {
    const fkName = name || `fk_${table}_${column}`.slice(0, 64);
    if ((await foreignKeys(table)).some((fk) => fk.name === fkName)) return;
    await q(
      `ALTER TABLE ${id(table)} ADD CONSTRAINT ${id(fkName)} FOREIGN KEY (${id(column)})
         REFERENCES ${id(refTable)} (${id(refColumn)}) ON DELETE ${onDelete} ON UPDATE ${onUpdate}`
    );
  };

  /**
   * Obtiene los nombres de las columnas que conforman la clave primaria de una tabla.
   * @param {string} table - Nombre de la tabla.
   * @returns {Promise<string[]>} Lista de nombres de columnas de la PK.
   */
  const primaryKey = async (table) =>
    (await rows(
      `SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY ORDINAL_POSITION`,
      [db, table]
    )).map((r) => r.COLUMN_NAME);

  // Juego de caracteres único para toda la base. MySQL/MariaDB rechazan una FK entre
  // VARCHAR con collation distinta y dan "Illegal mix of collations" al comparar
  // columnas de tablas creadas en distintos momentos. Se usa el de la base si es
  // utf8mb4; si no, utf8mb4_unicode_ci.
  /** Almacenamiento en caché de la colación y conjunto de caracteres objetivo */
  let destination;

  /**
   * Determina el juego de caracteres y collation preferidos para la base de datos (utf8mb4).
   * @returns {Promise<{cs: string, co: string}>} Objeto con character set y collation seleccionados.
   */
  const targetCollation = async () => {
    if (destination) return destination;
    const r = await one('SELECT DEFAULT_CHARACTER_SET_NAME AS cs, DEFAULT_COLLATION_NAME AS co FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [db]);
    destination = r?.cs === 'utf8mb4' ? { cs: r.cs, co: r.co } : { cs: 'utf8mb4', co: 'utf8mb4_unicode_ci' };
    return destination;
  };

  // Convierte al juego de caracteres único las tablas (o columnas) que difieran.
  // Debe correrse sin FKs (las FKs v1 se sueltan antes en 0003).
  /**
   * Normaliza la colación y codificación de todas las tablas y columnas que difieran del estándar utf8mb4,
   * previniendo inconsistencias de tipo "Illegal mix of collations" en claves foráneas o consultas con joins.
   * @returns {Promise<{tables: string[], collation: string}>} Lista de tablas convertidas y colación aplicada.
   */
  const normalizeCollation = async () => {
    const { cs, co } = await targetCollation();
    const different = await rows(
      `SELECT DISTINCT t.TABLE_NAME AS t FROM information_schema.TABLES t
         LEFT JOIN information_schema.COLUMNS c
           ON c.TABLE_SCHEMA = t.TABLE_SCHEMA AND c.TABLE_NAME = t.TABLE_NAME AND c.COLLATION_NAME IS NOT NULL AND c.COLLATION_NAME <> ?
        WHERE t.TABLE_SCHEMA = ? AND t.TABLE_TYPE = 'BASE TABLE' AND t.TABLE_NAME NOT LIKE '\\_bak\\_%'
          AND (t.TABLE_COLLATION <> ? OR c.COLUMN_NAME IS NOT NULL)`,
      [co, db, co]
    );
    for (const { t } of different) await q(`ALTER TABLE ${id(t)} CONVERT TO CHARACTER SET ${cs} COLLATE ${co}`);
    return { tables: different.map((r) => r.t), collation: co };
  };

  /**
   * Crea una nueva tabla con motor InnoDB y la colación objetivo únicamente si no existe con anterioridad.
   * @param {string} table - Nombre de la tabla.
   * @param {string} body - Definición interna de columnas y restricciones en SQL.
   * @returns {Promise<boolean>} True si la tabla fue creada; false si ya existía.
   */
  const createTable = async (table, body) => {
    if (await hasTable(table)) return false;
    const { cs, co } = await targetCollation();
    await q(`CREATE TABLE ${id(table)} (\n${body}\n) ENGINE=InnoDB DEFAULT CHARSET=${cs} COLLATE=${co}`);
    return true;
  };

  /**
   * Elimina una tabla asegurando primero la remoción de todas las claves foráneas que apunten hacia ella.
   * @param {string} table - Nombre de la tabla a eliminar.
   */
  const dropTable = async (table) => {
    if (!(await hasTable(table))) return;
    // Primero se sueltan las FKs que apuntan a esta tabla.
    const refs = await rows(
      `SELECT CONSTRAINT_NAME AS name, TABLE_NAME AS tableName FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME = ?`,
      [db, table]
    );
    for (const r of refs) await q(`ALTER TABLE ${id(r.tableName)} DROP FOREIGN KEY ${id(r.name)}`).catch(() => {});
    await q(`DROP TABLE ${id(table)}`);
  };

  // Reescribe una columna con el valor de `expr` aunque solo cambien mayúsculas o
  // acentos ('activo' → 'Activo', 'Reunión' → 'reunion'). Con collation *_ci esos
  // valores son "iguales" y el motor puede no escribir el cambio; por eso se pasa
  // por un valor intermedio con un carácter de control adelante.
  /**
   * Fuerza la actualización exacta del valor de una columna de texto en motores con colación case-insensitive (_ci),
   * utilizando un prefijo de control temporal para garantizar que MySQL persista cambios de solo mayúsculas o acentos.
   * @param {string} table - Nombre de la tabla.
   * @param {string} column - Nombre de la columna.
   * @param {string} expr - Expresión SQL con el nuevo valor.
   * @param {string} [where='1=1'] - Cláusula WHERE para filtrar filas afectadas.
   */
  const setExact = async (table, column, expr, where = '1=1') => {
    const brand = 'CHAR(1 USING utf8mb4)';
    await q(`UPDATE ${id(table)} SET ${id(column)} = CONCAT(${brand}, ${expr}) WHERE ${where}`);
    await q(`UPDATE ${id(table)} SET ${id(column)} = SUBSTRING(${id(column)}, 2) WHERE LEFT(${id(column)}, 1) = ${brand}`);
  };

  // Copia una tabla completa a _bak_v1_<tabla> (estructura + datos, sin FKs).
  /**
   * Genera una tabla de respaldo con estructura y datos completos previa a operaciones destructivas.
   * @param {string} table - Nombre de la tabla a respaldar.
   * @param {string} [prefix='_bak_v1_'] - Prefijo a asignar a la tabla clonada.
   * @returns {Promise<string|null>} Nombre de la tabla de respaldo creada o null si no fue necesario.
   */
  const backupTable = async (table, prefix = '_bak_v1_') => {
    const target = `${prefix}${table}`.slice(0, 64);
    if (!(await hasTable(table)) || (await hasTable(target))) return null;
    await q(`CREATE TABLE ${id(target)} LIKE ${id(table)}`);
    await q(`INSERT INTO ${id(target)} SELECT * FROM ${id(table)}`);
    return target;
  };

  return {
    q, rows, one, id, esc, db,
    hasTable, getColumn, hasColumn, columns, count,
    renameTable, renameColumn, modifyColumn, addColumn, dropColumn,
    foreignKeys, dropForeignKeysOn, dropAllForeignKeys,
    indexes, addIndex, dropIndexesOn, addForeignKey, primaryKey,
    createTable, dropTable, backupTable, targetCollation, normalizeCollation, setExact,
  };
};
