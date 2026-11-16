/**
 * @file text.js
 * @description Utilidades de normalización y comparación tolerante de cadenas de texto.
 * Especialmente diseñado para la conciliación e indexación de datos no estructurados o escritos a mano
 * (procedentes de migraciones de la versión v1), permitiendo identificar equivalencias entre nombres
 * comerciales o razones sociales a pesar de diferencias de acentuación, puntuación o tipos societarios.
 */

// Comparación tolerante de nombres escritos a mano (migración de texto libre v1).
// "ACA  San Genaro S.A." y "aca san genaro" dan la misma clave.
/**
 * Genera una clave canónica normalizada a partir de un nombre o razón social.
 * Realiza las siguientes transformaciones secuenciales:
 * 1. Descompone caracteres Unicode mediante forma NFD para separar letras de sus marcas de acentuación.
 * 2. Remueve diacríticos y tildes mediante expresión regular.
 * 3. Convierte toda la cadena a minúsculas.
 * 4. Remueve sufijos de figuras societarias comunes al final del nombre (S.A., S.R.L., S.A.S., con o sin puntos/espacios).
 * 5. Reemplaza cualquier carácter no alfanumérico por un espacio en blanco.
 * 6. Elimina espacios sobrantes en los extremos.
 *
 * @param {string} s - Texto o nombre a normalizar.
 * @returns {string} Clave simplificada para comparación unificada.
 */
export const nameKey = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(s\.?\s?a\.?|s\.?\s?r\.?\s?l\.?|s\.?\s?a\.?\s?s\.?)\s*$/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Arma un índice clave → [filas] para buscar por nombre.
/**
 * Construye un mapa (Map) en memoria indexado por la clave normalizada del campo indicado.
 * Permite agrupar registros que representen a la misma entidad con variaciones de escritura,
 * optimizando las búsquedas de correlación durante procesos de migración a complejidad O(1).
 *
 * @param {Array<object>} rows - Colección de objetos o filas a indexar.
 * @param {string} field - Propiedad del objeto que contiene el nombre a normalizar.
 * @returns {Map<string, Array<object>>} Estructura Map que vincula cada clave normalizada con su lista de registros asociados.
 */
export const indexByName = (rows, field) => {
  const m = new Map();
  for (const f of rows) {
    // Genera la clave normalizada para el campo indicado
    const k = nameKey(f[field]);
    if (!k) continue;
    // Si la clave aún no está en el mapa, inicializa un array vacío
    if (!m.has(k)) m.set(k, []);
    // Agrega la fila al grupo de coincidencias
    m.get(k).push(f);
  }
  return m;
};
