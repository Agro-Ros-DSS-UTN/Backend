/**
 * Propósito general del módulo:
 * Capa de servicio y lógica de negocio para las Líneas de Producto (`ProductLine`).
 *
 * Responsabilidades:
 * - Clasificación heurística inteligente de categorías en base al nombre de la línea comercial.
 * - Validación, saneamiento y normalización de datos de entrada (compatibilidad con alias como lineName o description).
 * - Transformación y serialización de modelos Sequelize para respuestas uniformes en la API REST.
 * - Gestión del ciclo de vida de las líneas de producto: listado, consulta con productos asociados,
 *   creación asistida, actualización de datos y eliminación protegida (prevención de borrado con productos dependientes).
 * - Funciones de soporte para la importación y alta rápida de ítems de catálogo (`productLineIdByName`, `productLineExists`).
 */

import { LINE_CATEGORIES } from './productLine.entity.js';
import * as productLineRepository from './productLine.repository.js';
import { conflict, notFound, pick } from '../../shared/utils/http.js';
import { required, text, oneOf } from '../../shared/utils/validation.js';

// Categoría sugerida a partir del nombre de la línea.
/**
 * Infiere de forma automática la categoría de una línea de producto analizando palabras clave
 * dentro de su nombre (por ejemplo: fumigación, rodenticida, insecticida, fertilizante).
 *
 * @param {string} name - Nombre descriptivo de la línea de producto.
 * @returns {string} Categoría inferida ('fumigante'|'rodenticida'|'insecticida'|'fertilizante'|'otro').
 */
const categoryOf = (name = '') => {
  const n = name.toLowerCase();
  if (n.includes('fumig') || n.includes('fosf')) return 'fumigante';
  if (n.includes('roden') || n.includes('cebo')) return 'rodenticida';
  if (n.includes('insect')) return 'insecticida';
  if (n.includes('fertil') || n.includes('foliar')) return 'fertilizante';
  return 'otro';
};

/**
 * Serializa una instancia de `ProductLine` a un formato plano JSON estandarizado para la API.
 * Asegura la presencia de alias de compatibilidad (`lineName`) y castea de forma segura `itemCount`.
 *
 * @param {object} l - Instancia del modelo o dato plano de la línea de producto.
 * @returns {object} Objeto serializado para consumo de clientes HTTP.
 */
export const serializeProductLine = (l) => {
  const j = typeof l.toJSON === 'function' ? l.toJSON() : l;
  return { ...j, lineName: j.name, itemCount: j.itemCount !== undefined ? Number(j.itemCount) : undefined };
};

/**
 * Filtra, sanitiza y valida los datos recibidos del cuerpo de la petición (body).
 * Resuelve alias de versiones anteriores (`lineName`, `description`) y aplica validaciones
 * de tipo de texto, longitud máxima y categorías admitidas.
 *
 * @param {object} b - Datos recibidos en la solicitud.
 * @returns {object} Objeto con los campos normalizados y validados.
 */
const lineData = (b) => {
  // Extrae y normaliza las propiedades admitidas resolviendo alias del nombre
  const d = pick({ ...b, name: b.name ?? b.lineName ?? b.description }, ['name', 'code', 'category']);
  // Valida que el nombre sea un texto válido de hasta 100 caracteres
  if (d.name !== undefined) d.name = text(d.name, 'name', 100);
  // Valida que el código sea un texto de hasta 30 caracteres
  if (d.code !== undefined) d.code = text(d.code, 'code', 30);
  // Valida que la categoría especificada pertenezca a la enumeración LINE_CATEGORIES
  if (d.category !== undefined) d.category = oneOf(d.category, LINE_CATEGORIES, 'category');
  return d;
};

/**
 * Obtiene todas las líneas de producto registradas y las devuelve serializadas.
 *
 * @returns {Promise<Array<object>>} Lista de líneas de producto serializadas.
 */
export const listProductLines = async () => {
  const productLines = await productLineRepository.findAll();
  return productLines.map(serializeProductLine);
};

/**
 * Obtiene el detalle de una línea de producto por su ID, incluyendo sus productos asociados.
 *
 * @param {number|string} id - Identificador de la línea.
 * @returns {Promise<object>} Línea de producto serializada con sus ítems.
 * @throws {notFound} Si la línea de producto no existe.
 */
export const getProductLine = async (id) => {
  const l = await productLineRepository.findById(id, { withItems: true });
  if (!l) throw notFound('Línea de producto');
  return serializeProductLine(l);
};

/**
 * Registra una nueva línea de producto.
 * Valida que el nombre esté presente y autocompleta la categoría mediante heurística si no se envió una explícita.
 *
 * @param {object} body - Datos para crear la línea (name, code, category).
 * @returns {Promise<object>} Línea de producto creada y serializada.
 */
export const createProductLine = async (body = {}) => {
  const d = lineData(body);
  required(d, ['name']);
  const l = await productLineRepository.create({ ...d, category: d.category || categoryOf(d.name) });
  return serializeProductLine(l);
};

/**
 * Actualiza los atributos de una línea de producto existente identificada por su ID.
 *
 * @param {number|string} id - Identificador de la línea a actualizar.
 * @param {object} body - Nuevos datos para la línea.
 * @returns {Promise<object>} Línea de producto actualizada y serializada.
 * @throws {notFound} Si la línea no existe.
 */
export const updateProductLine = async (id, body = {}) => {
  const l = await productLineRepository.findById(id);
  if (!l) throw notFound('Línea de producto');
  await productLineRepository.update(l, lineData(body));
  return serializeProductLine(l);
};

/**
 * Elimina una línea de producto de la base de datos previa verificación de integridad referencial.
 * Si existen productos o ítems de catálogo vinculados a esta línea, se impide la eliminación
 * lanzando una excepción de conflicto HTTP 409.
 *
 * @param {number|string} id - Identificador de la línea a eliminar.
 * @returns {Promise<object>} Mensaje confirmando la eliminación.
 * @throws {notFound} Si la línea no existe.
 * @throws {conflict} Si la línea posee productos asociados.
 */
export const removeProductLine = async (id) => {
  const l = await productLineRepository.findById(id);
  if (!l) throw notFound('Línea de producto');
  // Verifica si existen productos asociados a la línea antes de eliminar
  const used = await productLineRepository.countItems(l.id);
  if (used) throw conflict(`No se puede eliminar: ${used} productos pertenecen a esta línea.`);
  await productLineRepository.destroy(l);
  return { message: 'Línea eliminada' };
};

// Para el alta de productos: id de la línea con ese nombre, creándola si no existe.
/**
 * Obtiene el ID de una línea de producto a partir de su nombre.
 * Si la línea no existe previamente en la base de datos, la crea de forma automática
 * asignando una categoría sugerida según su nombre. Se emplea en la creación/importación de productos.
 *
 * @param {string} name - Nombre de la línea de producto.
 * @returns {Promise<number|null>} ID de la línea encontrada o creada, o null si el nombre está vacío.
 */
export const productLineIdByName = async (name) => {
  if (!name) return null;
  const [l] = await productLineRepository.findOrCreateByName({ name, category: categoryOf(name) });
  return l.id;
};

/**
 * Comprueba de forma booleana la existencia de una línea de producto por su ID.
 *
 * @param {number|string} id - Identificador de la línea a verificar.
 * @returns {Promise<boolean>} True si la línea existe en la base de datos, false de lo contrario.
 */
export const productLineExists = async (id) => Boolean(await productLineRepository.findById(id));
