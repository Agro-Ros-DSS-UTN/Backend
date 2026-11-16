/**
 * @file catalogItem.service.js
 * @description Capa de lógica de negocio (servicio) para la administración de ítems del catálogo.
 * Gestiona la validación de atributos, sanitización de datos, compatibilidad con la versión 1 de la API,
 * transformación de formatos (serialización) y reglas de integridad al crear, actualizar o dar de baja ítems.
 */

import { SERVICE_TYPES } from './catalogItem.entity.js';
import * as catalogItemRepository from './catalogItem.repository.js';
import { productLineExists, productLineIdByName } from '../product-line/productLine.service.js';
import { badRequest, notFound, pick } from '../../shared/utils/http.js';
import { dataUrl, number, required, text, oneOf, urlHttp } from '../../shared/utils/validation.js';

// Etiqueta utilizada para compatibilidad con la versión anterior (v1) al categorizar servicios
const V1_SERVICE = 'Servicio Agronómico';

// Ítems del catálogo (productos y servicios).
/**
 * Transforma y normaliza una entidad CatalogItem a un objeto plano JSON.
 * Convierte valores numéricos a tipo Number y genera campos compatibles con la v1 del frontend.
 * 
 * @param {CatalogItem|Object} i - Instancia del modelo o dato crudo del ítem
 * @returns {Object|null} Objeto serializado con datos canónicos y retrocompatibles
 */
export const serializeItem = (i) => {
  if (!i) return null;
  // Convertir instancia de Sequelize a objeto JavaScript si aplica
  const j = typeof i.toJSON === 'function' ? i.toJSON() : i;
  const price = j.referencePrice !== null && j.referencePrice !== undefined ? Number(j.referencePrice) : null;
  return {
    id: j.id,
    type: j.type,
    name: j.name,
    code: j.code ?? null,
    description: j.description ?? null,
    referencePrice: price,
    unitCost: j.unitCost !== null && j.unitCost !== undefined ? Number(j.unitCost) : null,
    billingFrequency: j.billingFrequency ?? null,
    stockAvailable: j.stockAvailable ?? null,
    active: Boolean(j.active),
    image: j.image ?? undefined,
    productLineId: j.productLineId ?? null,
    productLine: j.productLine ? { id: j.productLine.id, name: j.productLine.name, category: j.productLine.category } : null,
    activeIngredient: j.activeIngredient ?? null,
    presentation: j.presentation ?? null,
    serviceType: j.serviceType ?? null,
    unitOfMeasure: j.unitOfMeasure ?? null,
    createdAt: j.createdAt,
    // compatibilidad v1 (pantalla de productos)
    ref: j.code ?? null,
    unitPrice: price ?? 0,
    costPerUnit: j.unitCost !== null && j.unitCost !== undefined ? Number(j.unitCost) : 0,
    imageUrl: j.image ?? null,
    productType: j.type === 'servicio' ? V1_SERVICE : (j.productLine?.name ?? null),
    serviceTypeName: j.type === 'servicio' ? j.name : undefined,
  };
};

/**
 * Valida, normaliza y filtra los datos recibidos en el cuerpo de la petición (body).
 * Resuelve compatibilidades de nombres de propiedades v1 y aplica validaciones estrictas
 * de formato, longitud y relaciones existentes en la base de datos.
 * 
 * @param {Object} b - Cuerpo de la solicitud entrante
 * @param {string|null} [forcedType] - Tipo impuesto explícitamente por el endpoint ('producto' o 'servicio')
 * @returns {Promise<Object>} Objeto sanitizado y listo para persistir
 */
const itemData = async (b, forcedType) => {
  // Mapeo y filtrado de propiedades permitidas, integrando alias de la versión 1
  const d = pick({
    ...b,
    code: b.code !== undefined ? b.code : b.ref,
    referencePrice: b.referencePrice !== undefined ? b.referencePrice : b.unitPrice,
    unitCost: b.unitCost !== undefined ? b.unitCost : b.costPerUnit,
    image: b.image !== undefined ? b.image : b.imageUrl,
  }, ['type', 'name', 'code', 'description', 'referencePrice', 'unitCost', 'billingFrequency', 'stockAvailable', 'active', 'image', 'productLineId', 'activeIngredient', 'presentation', 'serviceType', 'unitOfMeasure']);
  
  if (forcedType) d.type = forcedType;
  
  // La pantalla v1 manda "productType": un servicio o el nombre de una línea.
  if (b.productType !== undefined && !forcedType) {
    if (/servicio/i.test(b.productType)) d.type = 'servicio';
    else {
      d.type = d.type || 'producto';
      // Si no se proporcionó productLineId, se busca el ID a partir del nombre de la línea
      if (d.productLineId === undefined) d.productLineId = await productLineIdByName(text(b.productType, 'productType', 100));
    }
  }

  // Validaciones de tipo y formato de cadenas
  if (d.type !== undefined) d.type = oneOf(d.type, ['producto', 'servicio'], 'type');
  if (d.name !== undefined) d.name = text(d.name, 'name', 150);
  if (d.code !== undefined) d.code = text(d.code, 'code', 50);
  if (d.description !== undefined) d.description = text(d.description, 'description', 5000);
  
  // Validaciones de importes numéricos
  if (d.referencePrice !== undefined) d.referencePrice = number(d.referencePrice, 'referencePrice', { min: 0 });
  if (d.unitCost !== undefined) d.unitCost = number(d.unitCost, 'unitCost', { min: 0 });
  if (d.billingFrequency !== undefined) d.billingFrequency = text(d.billingFrequency, 'billingFrequency', 50);
  if (d.stockAvailable !== undefined) d.stockAvailable = number(d.stockAvailable, 'stockAvailable', { integer: true, min: 0 });
  if (d.active !== undefined) d.active = Boolean(d.active);
  
  // Validación de imagen (seguridad contra esquemas maliciosos como javascript:)
  if (d.image !== undefined) {
    // Imagen embebida (data URL) o enlace http(s); nunca javascript: u otros esquemas.
    d.image = d.image && String(d.image).startsWith('data:') ? dataUrl(d.image, 'image', 3) : urlHttp(d.image, 'image');
  }
  
  // Validación de existencia de la línea de producto en la base de datos
  if (d.productLineId !== undefined && d.productLineId !== null) {
    d.productLineId = number(d.productLineId, 'productLineId', { integer: true });
    if (!(await productLineExists(d.productLineId))) {
      throw badRequest('La línea indicada no existe', { productLineId: 'missing' });
    }
  }
  
  // Validaciones adicionales específicas para productos y servicios
  if (d.activeIngredient !== undefined) d.activeIngredient = text(d.activeIngredient, 'activeIngredient', 150);
  if (d.presentation !== undefined) d.presentation = text(d.presentation, 'presentation', 100);
  if (d.serviceType !== undefined) d.serviceType = oneOf(d.serviceType || null, SERVICE_TYPES, 'serviceType');
  if (d.unitOfMeasure !== undefined) d.unitOfMeasure = text(d.unitOfMeasure, 'unitOfMeasure', 30);
  return d;
};

/**
 * Consulta y lista ítems del catálogo según criterios de búsqueda y filtros.
 * 
 * @param {Object} [query={}] - Parámetros de consulta (query string)
 * @param {string|null} [forcedType=null] - Tipo fijado por la ruta si corresponde
 * @returns {Promise<Object[]>} Colección de ítems formateados y serializados
 */
export const listCatalogItems = async (query = {}, forcedType = null) => {
  const type = forcedType || (query.type ? oneOf(String(query.type), ['producto', 'servicio'], 'type') : undefined);
  const active = query.active === '1';
  const productLineId = query.productLineId ? Number(query.productLineId) : undefined;
  const q = String(query.q || '').trim();
  const withoutImage = query.withoutImage === '1';
  const items = await catalogItemRepository.findAll({ type, active, productLineId, q, withoutImage });
  return items.map(serializeItem);
};

/**
 * Obtiene el detalle completo de un ítem del catálogo por su ID.
 * Incluye la imagen completa y los datos de la línea de producto asociada.
 * 
 * @param {number|string} id - ID del ítem
 * @throws {NotFoundError} Si el ítem no existe
 * @returns {Promise<Object>} Ítem serializado
 */
export const getCatalogItem = async (id) => {
  const i = await catalogItemRepository.findById(id, { withImage: true, withProductLine: true });
  if (!i) throw notFound('Ítem del catálogo');
  return serializeItem(i);
};

/**
 * Registra un nuevo producto o servicio en el catálogo.
 * 
 * @param {Object} [body={}] - Datos del ítem
 * @param {string|null} [forcedType=null] - Tipo forzado si el endpoint lo determina
 * @returns {Promise<Object>} Mensaje de confirmación y datos del ítem creado
 */
export const createCatalogItem = async (body = {}, forcedType = null) => {
  // Normaliza el nombre tomando body.name o fallback a serviceType
  const d = await itemData({ ...body, name: body.name ?? body.serviceType }, forcedType);
  if (!d.type) d.type = 'producto';
  // Exige obligatoriedad del campo 'name'
  required(d, ['name']);
  const i = await catalogItemRepository.create(d);
  const full = await catalogItemRepository.findById(i.id, { withImage: true, withProductLine: true });
  return {
    message: d.type === 'servicio' ? 'Servicio creado' : 'Producto creado',
    data: serializeItem(full),
  };
};

/**
 * Modifica los datos de un ítem existente en el catálogo.
 * 
 * @param {number|string} id - ID del ítem a modificar
 * @param {Object} [body={}] - Nuevos atributos
 * @throws {NotFoundError} Si el ítem no existe
 * @throws {BadRequestError} Si el nombre se intenta dejar vacío
 * @returns {Promise<Object>} Ítem actualizado y serializado
 */
export const updateCatalogItem = async (id, body = {}) => {
  const i = await catalogItemRepository.findById(id);
  if (!i) throw notFound('Ítem del catálogo');
  const d = await itemData(body);
  if (d.name === null) throw badRequest('El nombre no puede quedar vacío');
  await catalogItemRepository.update(i, d);
  const full = await catalogItemRepository.findById(i.id, { withImage: true, withProductLine: true });
  return serializeItem(full);
};

// Si el ítem ya figura en órdenes u oportunidades se desactiva en vez de borrarse.
/**
 * Elimina o desactiva un ítem del catálogo.
 * Implementa una política de protección de datos: si el ítem ya fue utilizado en órdenes de servicio
 * o productos aplicados (o viola restricciones de clave foránea), se marca como inactivo (`active: false`)
 * en lugar de destruirlo físicamente para preservar la integridad histórica.
 * 
 * @param {number|string} id - ID del ítem
 * @throws {NotFoundError} Si el ítem no existe
 * @returns {Promise<Object>} Respuesta con mensaje y estado resultante
 */
export const removeCatalogItem = async (id) => {
  const i = await catalogItemRepository.findById(id);
  if (!i) throw notFound('Ítem del catálogo');
  
  // Verificar si tiene historial de uso en órdenes de servicio
  const used = await catalogItemRepository.countUsageInOrders(i.id);
  if (used) {
    // Desactivar lógicamente para no romper relaciones históricas
    await catalogItemRepository.update(i, { active: false });
    return { message: 'El ítem figura en órdenes de servicio: se desactivó en lugar de eliminarse.', data: { id: i.id, active: false } };
  }
  
  try {
    // Si no tiene usos registrados, procede con la eliminación física
    await catalogItemRepository.destroy(i);
  } catch (e) {
    // Manejo de contingencia ante violación de clave foránea no detectada previamente
    if (e.name === 'SequelizeForeignKeyConstraintError') {
      await catalogItemRepository.update(i, { active: false });
      return { message: 'El ítem está en uso: se desactivó en lugar de eliminarse.', data: { id: i.id, active: false } };
    }
    throw e;
  }
  return { message: 'Ítem eliminado', id: i.id };
};
