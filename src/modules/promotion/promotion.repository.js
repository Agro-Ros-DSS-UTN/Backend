/**
 * @file promotion.repository.js
 * @description Capa de acceso a datos (repositorio) para el modelo de Promociones.
 * Encapsula todas las operaciones con la base de datos utilizando Sequelize:
 * consultas con filtros y paginación, carga ansiosa (eager loading) de relaciones,
 * operaciones CRUD y transacciones para mantener la integridad referencial.
 */

import { Op } from 'sequelize';
import { sequelize, Promotion, CatalogItem, ProductLine } from '../../shared/models/index.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración de inclusión (eager loading) para consultas de promociones.
 * Incluye los artículos de catálogo vinculados a través de la relación N:M
 * y la línea de producto a la que pertenece cada artículo.
 */
export const includePromotion = [
  {
    model: CatalogItem,
    as: 'items',
    attributes: ['id', 'name', 'type', 'productLineId'],
    through: { attributes: [] }, // Omite los campos de la tabla intermedia en el resultado
    include: [{ model: ProductLine, as: 'productLine', attributes: ['id', 'name'] }],
  },
];

/**
 * Obtiene todas las promociones registradas, permitiendo filtrar por vigencia y paginar resultados.
 * 
 * @param {Object} params - Parámetros de consulta
 * @param {string} [params.activeDate] - Fecha de referencia para filtrar promociones vigentes
 * @param {number} [params.page] - Número de página para paginación
 * @param {number} [params.limit] - Cantidad de registros por página
 * @returns {Promise<Array>} Listado de promociones encontradas
 */
export const findAll = ({ activeDate, page, limit }) => {
  const where = {};
  // Si se pasa una fecha de vigencia, se verifica que la fecha caiga dentro del rango [startDate, endDate]
  if (activeDate) {
    where.startDate = { [Op.lte]: activeDate };
    where.endDate = { [Op.gte]: activeDate };
  }
  // Aplica paginación y orden descendente por fecha de inicio y por ID
  const queryOptions = applyPagination({
    where,
    include: includePromotion,
    order: [['startDate', 'DESC'], ['id', 'DESC']],
  }, { page, limit });

  return Promotion.findAll(queryOptions);
};

/**
 * Busca una promoción por su clave primaria (ID).
 * 
 * @param {number} id - Identificador de la promoción
 * @param {Object} [options={}] - Opciones adicionales de consulta Sequelize
 * @returns {Promise<Object|null>} Instancia de la promoción o null si no existe
 */
export const findById = (id, options = {}) =>
  Promotion.findByPk(id, options);

/**
 * Busca una promoción por su ID cargando todas sus relaciones asociadas (items y líneas de producto).
 * 
 * @param {number} id - Identificador de la promoción
 * @returns {Promise<Object|null>} Promoción con sus relaciones cargadas o null
 */
export const findByIdFull = (id) =>
  Promotion.findByPk(id, { include: includePromotion });

/**
 * Crea un nuevo registro de promoción en la base de datos.
 * 
 * @param {Object} data - Datos de la promoción a insertar
 * @param {Object} [options={}] - Opciones adicionales (ej. transacción)
 * @returns {Promise<Object>} Registro creado
 */
export const create = (data, options = {}) =>
  Promotion.create(data, options);

/**
 * Actualiza una instancia de promoción existente con nuevos valores.
 * 
 * @param {Object} promotion - Instancia de Promotion a actualizar
 * @param {Object} data - Nuevos datos a aplicar
 * @param {Object} [options={}] - Opciones adicionales (ej. transacción)
 * @returns {Promise<Object>} Instancia actualizada
 */
export const update = (promotion, data, options = {}) =>
  promotion.update(data, options);

/**
 * Elimina una promoción de forma atómica y segura dentro de una transacción,
 * desvinculando primero sus relaciones de muchos a muchos con artículos y objetivos.
 * 
 * @param {Object} promotion - Instancia de la promoción a eliminar
 * @returns {Promise<void>}
 */
export const destroyWithRelations = (promotion) =>
  sequelize.transaction(async (transaction) => {
    // Desvincula los artículos asociados en la tabla intermedia
    await promotion.setItems([], { transaction });
    // Desvincula los objetivos asociados
    await promotion.setObjectives([], { transaction });
    // Elimina el registro principal de la promoción
    await promotion.destroy({ transaction });
  });

/**
 * Obtiene los IDs de los artículos de catálogo activos pertenecientes a un conjunto de líneas de producto.
 * 
 * @param {Array<number>} productLineIds - IDs de las líneas de producto
 * @param {Object} [transaction] - Objeto de transacción de Sequelize
 * @returns {Promise<Array>} Lista de artículos activos con solo su atributo 'id'
 */
export const findActiveItemsByProductLineIds = (productLineIds, transaction) =>
  CatalogItem.findAll({
    where: { productLineId: { [Op.in]: productLineIds }, active: true },
    attributes: ['id'],
    transaction,
  });

/**
 * Cuenta la cantidad de artículos de catálogo existentes a partir de un arreglo de IDs.
 * Utilizado para validar la existencia efectiva de todos los productos a asociar.
 * 
 * @param {Array<number>} ids - Lista de IDs a verificar
 * @param {Object} [transaction] - Objeto de transacción de Sequelize
 * @returns {Promise<number>} Cantidad de items coincidentes encontrados
 */
export const countCatalogItemsByIds = (ids, transaction) =>
  CatalogItem.count({ where: { id: ids }, transaction });

/**
 * Asocia una lista de artículos a una promoción en la tabla intermedia 'promotion_items'.
 * Reemplaza cualquier asociación anterior por las indicadas en itemIds.
 * 
 * @param {Object} promotion - Instancia de la promoción
 * @param {Array<number>} itemIds - IDs de los artículos a asociar
 * @param {Object} [transaction] - Objeto de transacción de Sequelize
 * @returns {Promise<void>}
 */
export const setItems = (promotion, itemIds, transaction) =>
  promotion.setItems(itemIds, { transaction });

/**
 * Ejecuta una función callback dentro de una transacción administrada de Sequelize.
 * Si la función finaliza con éxito, confirma (commit) los cambios; si lanza error, revierte (rollback).
 * 
 * @param {Function} fn - Función asíncrona que recibe la transacción como parámetro
 * @returns {Promise<*>} Resultado devuelto por la función
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);

