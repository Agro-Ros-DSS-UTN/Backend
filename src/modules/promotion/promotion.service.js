/**
 * @file promotion.service.js
 * @description Capa de lógica de negocio (servicio) para la gestión de promociones.
 * Implementa las reglas de validación de vigencias temporales, normalización de datos,
 * serialización de respuestas con cálculo de vigencia actual, asociación de productos
 * individuales o por líneas completas, y transacciones de base de datos.
 */

import * as promotionRepository from './promotion.repository.js';
import { badRequest, notFound, toInt } from '../../shared/utils/http.js';
import { parseDate, text, todayAR } from '../../shared/utils/validation.js';

/**
 * Serializa y normaliza un objeto de promoción para la respuesta de la API.
 * Convierte el modelo de Sequelize a un objeto plano, aplana la información de los
 * artículos asociados y calcula dinámicamente si la promoción está vigente hoy en Argentina.
 * 
 * @param {Object} p - Instancia o registro de la promoción
 * @returns {Object|null} Promoción serializada o null si no se proporcionó
 */
export const serializePromotion = (p) => {
  if (!p) return null;
  // Obtiene el objeto plano JSON si es una instancia Sequelize
  const j = typeof p.toJSON === 'function' ? p.toJSON() : p;
  const today = todayAR();
  return {
    ...j,
    // Mapea la lista de items reduciendo la estructura a los campos necesarios
    items: (j.items || []).map((i) => ({ id: i.id, name: i.name, type: i.type, productLine: i.productLine?.name ?? null })),
    // Calcula si la fecha actual se encuentra dentro del rango de vigencia de la promoción
    current: j.startDate <= today && j.endDate >= today,
  };
};

/**
 * Procesa, valida y sanitiza los campos de una promoción recibidos en el cuerpo de la petición.
 * Solo incluye en el objeto resultante aquellos campos que fueron explícitamente enviados.
 * 
 * @param {Object} b - Cuerpo de la solicitud HTTP (req.body)
 * @returns {Object} Objeto con los datos normalizados para persistir
 */
const promotionData = (b) => {
  const d = {};
  const set = (k, v) => { if (v !== undefined) d[k] = v; };
  // Valida y normaliza cadenas de texto con longitud máxima permitida
  set('name', text(b.name, 'name', 100));
  set('description', text(b.description, 'description', 255));
  set('benefit', text(b.benefit, 'benefit', 120));
  set('conditions', text(b.conditions, 'conditions', 255));
  // Valida el formato del color como código hexadecimal
  if (b.color !== undefined) {
    if (b.color && !/^#[0-9a-fA-F]{3,8}$/.test(b.color)) throw badRequest('El color debe ser un código hexadecimal (#RRGGBB)', { color: 'format' });
    d.color = b.color || null;
  }
  // Parsea y valida las fechas de inicio y fin
  set('startDate', b.startDate !== undefined ? parseDate(b.startDate, 'startDate') : undefined);
  set('endDate', b.endDate !== undefined ? parseDate(b.endDate, 'endDate') : undefined);
  return d;
};

/**
 * Guarda las asociaciones de artículos de catálogo para una promoción dada.
 * Admite especificar una lista directa de IDs (`itemIds`) o asociar todos los
 * artículos activos pertenecientes a determinadas líneas de producto (`productLineIds`).
 * 
 * @param {Object} p - Instancia de la promoción
 * @param {Object} b - Cuerpo de la petición que contiene itemIds o productLineIds
 * @param {Object} transaction - Transacción de base de datos activa
 */
const saveItems = async (p, b, transaction) => {
  let ids;
  if (Array.isArray(b.itemIds)) ids = b.itemIds;
  else if (Array.isArray(b.productLineIds)) {
    // Promoción por línea completa: se asocian todos los productos activos de esas líneas.
    const items = await promotionRepository.findActiveItemsByProductLineIds(b.productLineIds.map(Number), transaction);
    ids = items.map((i) => i.id);
  }
  if (!ids) return;
  // Elimina valores duplicados e inválidos
  const unique = [...new Set(ids.map((x) => toInt(x)).filter(Boolean))];
  // Valida que todos los IDs provistos existan efectivamente en el catálogo
  if (unique.length && (await promotionRepository.countCatalogItemsByIds(unique, transaction)) !== unique.length) {
    throw badRequest('Algún producto no existe');
  }
  // Persiste las relaciones en la tabla intermedia
  await promotionRepository.setItems(p, unique, transaction);
};

/**
 * Lista las promociones registradas en el sistema.
 * Permite filtrar por estado activo (vigentes al día de hoy) y soporta paginación.
 * 
 * @param {Object} [query={}] - Parámetros de consulta (active, page, limit)
 * @returns {Promise<Array>} Lista de promociones serializadas
 */
export const listPromotions = async (query = {}) => {
  // Si query.active es '1', filtra tomando como fecha límite la fecha actual de Argentina
  const activeDate = query.active === '1'
    ? todayAR()
    : undefined;
  const promos = await promotionRepository.findAll({
    activeDate,
    page: query.page,
    limit: query.limit,
  });
  return promos.map(serializePromotion);
};

/**
 * Obtiene los detalles completos de una promoción según su identificador único.
 * 
 * @param {number} id - ID de la promoción
 * @returns {Promise<Object>} Promoción serializada con sus relaciones
 * @throws {Error} 404 NotFound si la promoción no existe
 */
export const getPromotion = async (id) => {
  const p = await promotionRepository.findByIdFull(id);
  if (!p) throw notFound('Promoción');
  return serializePromotion(p);
};

/**
 * Registra una nueva promoción en el sistema y asocia sus artículos correspondientes.
 * Valida la obligatoriedad de nombre y fechas, así como la coherencia cronológica de la vigencia.
 * 
 * @param {Object} [body={}] - Datos de la promoción a crear
 * @param {Object} context - Contexto del usuario
 * @param {string} context.currentUserId - ID del usuario autenticado que realiza la creación
 * @returns {Promise<Object>} Promoción creada serializada con sus relaciones cargadas
 * @throws {Error} 400 BadRequest si faltan campos requeridos o las fechas son inválidas
 */
export const createPromotion = async (body = {}, { currentUserId }) => {
  const d = promotionData(body);
  // Validaciones de reglas de negocio para creación
  if (!d.name) throw badRequest('El nombre de la promoción es obligatorio', { name: 'required' });
  if (!d.startDate || !d.endDate) throw badRequest('Indicá la vigencia (fecha de inicio y fin)', { startDate: 'required' });
  if (d.endDate < d.startDate) throw badRequest('La fecha de fin no puede ser anterior a la de inicio', { endDate: 'beforeStart' });
  
  // Ejecuta la creación del registro y la vinculación de artículos dentro de una transacción atómica
  const p = await promotionRepository.runTransaction(async (transaction) => {
    const promo = await promotionRepository.create({ ...d, createdById: currentUserId }, { transaction });
    await saveItems(promo, body, transaction);
    return promo;
  });
  // Retorna la promoción recién creada con todos sus datos y relaciones completas
  return serializePromotion(await promotionRepository.findByIdFull(p.id));
};

/**
 * Modifica una promoción existente y actualiza sus artículos asociados si se proveen.
 * Valida la existencia del registro, la validez del nuevo nombre y la consistencia de las fechas.
 * 
 * @param {number} id - ID de la promoción a modificar
 * @param {Object} [body={}] - Datos a actualizar
 * @returns {Promise<Object>} Promoción modificada y serializada
 * @throws {Error} 404 NotFound si la promoción no existe
 * @throws {Error} 400 BadRequest si los datos actualizados infringen reglas de validación
 */
export const updatePromotion = async (id, body = {}) => {
  const p = await promotionRepository.findById(id);
  if (!p) throw notFound('Promoción');
  const d = promotionData(body);
  if (d.name === null) throw badRequest('El nombre no puede quedar vacío');
  
  // Comprueba la coherencia cronológica combinando fechas existentes y nuevas
  const ini = d.startDate || p.startDate;
  const end = d.endDate || p.endDate;
  if (end < ini) throw badRequest('La fecha de fin no puede ser anterior a la de inicio');
  
  // Actualiza la entidad y reasocia los artículos dentro de una transacción
  await promotionRepository.runTransaction(async (transaction) => {
    await promotionRepository.update(p, d, { transaction });
    await saveItems(p, body, transaction);
  });
  // Retorna la versión actualizada y completa
  return serializePromotion(await promotionRepository.findByIdFull(p.id));
};

/**
 * Elimina una promoción del sistema junto con sus asociaciones vinculadas.
 * 
 * @param {number} id - ID de la promoción a dar de baja
 * @returns {Promise<{message: string}>} Mensaje de confirmación de eliminación
 * @throws {Error} 404 NotFound si la promoción no existe
 */
export const removePromotion = async (id) => {
  const p = await promotionRepository.findById(id);
  if (!p) throw notFound('Promoción');
  // Elimina la promoción y limpia sus tablas intermedias asociadas
  await promotionRepository.destroyWithRelations(p);
  return { message: 'Promoción eliminada' };
};

