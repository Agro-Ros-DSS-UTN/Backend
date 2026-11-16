/**
 * @file objective.repository.js
 * @description Repositorio de acceso a datos para el modelo de Objetivos Comerciales (Objective).
 * Centraliza las consultas a base de datos mediante Sequelize: operaciones CRUD,
 * gestión de relaciones many-to-many (empresas, ítems de catálogo y promociones asociadas),
 * detección de solapamiento de fechas y cálculo de avance real de objetivos (visitas, ventas,
 * nuevos clientes, cotizaciones y órdenes de servicio).
 */

import { Op, fn, col } from 'sequelize';
import {
  sequelize, Objective, User, Company, CatalogItem, Promotion, Activity, Opportunity, ServiceOrder,
} from '../../shared/models/index.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración común de inclusión (eager loading) para cargar las entidades relacionadas a un objetivo:
 * - seller: Usuario vendedor asignado.
 * - companies: Empresas asociadas al objetivo (through omitido para no retornar datos de tabla intermedia).
 * - items: Artículos o servicios de catálogo asociados.
 * - promotions: Promociones aplicables al objetivo.
 */
export const includeObjective = [
  { model: User, as: 'seller', attributes: ['idUser', 'fullName', 'role'] },
  { model: Company, as: 'companies', attributes: ['id', 'legalName'], through: { attributes: [] }, paranoid: false },
  { model: CatalogItem, as: 'items', attributes: ['id', 'name', 'type'], through: { attributes: [] } },
  { model: Promotion, as: 'promotions', attributes: ['id', 'name', 'color'], through: { attributes: [] } },
];

/**
 * Obtiene todos los objetivos comerciales que coincidan con los filtros y la paginación.
 * 
 * @param {Object} filters - Filtros de consulta.
 * @param {string} [filters.userId] - Filtro opcional por vendedor asignado.
 * @param {string} [filters.activeDate] - Filtro de fecha para obtener objetivos vigentes en dicha fecha.
 * @param {number} [filters.page] - Número de página para paginación.
 * @param {number} [filters.limit] - Cantidad de registros por página.
 * @returns {Promise<Objective[]>} Lista de objetivos encontrados con sus relaciones incluidas.
 */
export const findAll = ({ userId, activeDate, page, limit }) => {
  const where = {};
  // Filtra por vendedor si se especificó
  if (userId) where.userId = userId;
  // Filtra por vigencia en una fecha determinada (startDate <= activeDate <= endDate)
  if (activeDate) {
    where.startDate = { [Op.lte]: activeDate };
    where.endDate = { [Op.gte]: activeDate };
  }
  // Aplica paginación y ordenamiento descendente por fecha de inicio e id
  const queryOptions = applyPagination({
    where,
    include: includeObjective,
    order: [['startDate', 'DESC'], ['id', 'DESC']],
  }, { page, limit });
  return Objective.findAll(queryOptions);
};

/**
 * Busca un objetivo por su ID primario permitiendo opciones adicionales de Sequelize.
 * @param {number|string} id - ID del objetivo.
 * @param {Object} [options={}] - Opciones de búsqueda de Sequelize.
 * @returns {Promise<Objective|null>} Instancia del objetivo o null.
 */
export const findById = (id, options = {}) =>
  Objective.findByPk(id, options);

/**
 * Busca un objetivo por su ID primario trayendo todas sus relaciones asociadas (includeObjective).
 * @param {number|string} id - ID del objetivo.
 * @returns {Promise<Objective|null>} Objetivo con relaciones o null.
 */
export const findByIdFull = (id) =>
  Objective.findByPk(id, { include: includeObjective });

/**
 * Busca si existe otro objetivo del mismo tipo que se solape en el rango de fechas para el mismo usuario.
 * Permite excluir un ID determinado en caso de ser una actualización.
 * 
 * @param {string} userId - ID del usuario/vendedor.
 * @param {string} objectiveType - Tipo de objetivo ('visitas', 'ventas', etc.).
 * @param {string} startDate - Fecha de inicio.
 * @param {string} endDate - Fecha de fin.
 * @param {number|string} [excludeId] - ID a excluir de la búsqueda (para validación de updates).
 * @returns {Promise<Objective|null>} Objetivo solapado si existe.
 */
export const findOverlapping = (userId, objectiveType, startDate, endDate, excludeId) =>
  Objective.findOne({
    where: {
      userId,
      objectiveType,
      startDate: { [Op.lte]: endDate },
      endDate: { [Op.gte]: startDate },
      ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
    },
  });

/**
 * Crea y persiste un nuevo objetivo en la base de datos.
 * @param {Object} data - Datos del objetivo.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Objective>} Instancia creada.
 */
export const create = (data, options = {}) =>
  Objective.create(data, options);

/**
 * Actualiza los atributos de una instancia existente de objetivo.
 * @param {Objective} objective - Instancia del modelo a modificar.
 * @param {Object} data - Valores actualizados.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Objective>} Instancia modificada.
 */
export const update = (objective, data, options = {}) =>
  objective.update(data, options);

/**
 * Elimina un objetivo de forma segura dentro de una transacción,
 * desvinculando primero sus relaciones many-to-many con empresas, ítems y promociones.
 * @param {Objective} objective - Instancia del objetivo a eliminar.
 * @returns {Promise<void>}
 */
export const destroyWithRelations = (objective) =>
  sequelize.transaction(async (transaction) => {
    // Limpia tablas intermedias antes de eliminar el registro principal
    await objective.setCompanies([], { transaction });
    await objective.setItems([], { transaction });
    await objective.setPromotions([], { transaction });
    await objective.destroy({ transaction });
  });

/**
 * Asocia una lista de empresas a un objetivo dentro de una transacción.
 * @param {Objective} objective - Instancia del objetivo.
 * @param {Array<number|string>} companyIds - IDs de empresas a vincular.
 * @param {Object} transaction - Transacción de Sequelize.
 */
export const setCompanies = (objective, companyIds, transaction) =>
  objective.setCompanies(companyIds, { transaction });

/**
 * Asocia una lista de ítems de catálogo a un objetivo dentro de una transacción.
 * @param {Objective} objective - Instancia del objetivo.
 * @param {Array<number|string>} itemIds - IDs de ítems a vincular.
 * @param {Object} transaction - Transacción de Sequelize.
 */
export const setItems = (objective, itemIds, transaction) =>
  objective.setItems(itemIds, { transaction });

/**
 * Asocia una lista de promociones a un objetivo dentro de una transacción.
 * @param {Objective} objective - Instancia del objetivo.
 * @param {Array<number|string>} promotionIds - IDs de promociones a vincular.
 * @param {Object} transaction - Transacción de Sequelize.
 */
export const setPromotions = (objective, promotionIds, transaction) =>
  objective.setPromotions(promotionIds, { transaction });

/**
 * Cuenta la cantidad de empresas existentes que coinciden con los IDs suministrados
 * para verificar que todos los IDs existan antes de vincularlos.
 */
export const countCompaniesByIds = (ids, transaction) =>
  Company.count({ where: { id: ids }, transaction });

/**
 * Cuenta la cantidad de ítems de catálogo existentes que coinciden con los IDs suministrados.
 */
export const countCatalogItemsByIds = (ids, transaction) =>
  CatalogItem.count({ where: { id: ids }, transaction });

/**
 * Cuenta la cantidad de promociones existentes que coinciden con los IDs suministrados.
 */
export const countPromotionsByIds = (ids, transaction) =>
  Promotion.count({ where: { id: ids }, transaction });

/**
 * Busca un usuario por su ID primario para comprobar que el vendedor exista.
 */
export const findUserById = (userId) =>
  User.findByPk(userId);

// ── Cálculos de avance real del objetivo ──

/**
 * Cuenta la cantidad de actividades de tipo 'visita' realizadas por un usuario en un rango de fechas.
 * Si se definieron empresas objetivo (`companyIds`), solo contabiliza visitas vinculadas a esas empresas.
 * 
 * @param {Object} params - Parámetros de cálculo.
 * @param {string} params.userId - ID del vendedor.
 * @param {string|Date} params.from - Fecha desde.
 * @param {string|Date} params.to - Fecha hasta.
 * @param {Array<number|string>} params.companyIds - IDs de empresas filtro.
 * @returns {Promise<number>} Cantidad de visitas registradas.
 */
export const countVisitActivities = ({ userId, from, to, companyIds }) =>
  Activity.count({
    where: { userId, contactType: 'visita', occurredAt: { [Op.gte]: from, [Op.lt]: to } },
    include: companyIds.length
      ? [{ model: Opportunity, as: 'opportunity', where: { companyId: { [Op.in]: companyIds } }, attributes: [], paranoid: false }]
      : [],
  });

/**
 * Calcula la suma total monetaria de ventas (`sale_amount`) registradas en las actividades del vendedor.
 * Permite filtrar por un conjunto específico de empresas si el objetivo fue acotado a ellas.
 * 
 * @param {Object} params - Parámetros de cálculo.
 * @param {string} params.userId - ID del vendedor.
 * @param {string|Date} params.from - Fecha desde.
 * @param {string|Date} params.to - Fecha hasta.
 * @param {Array<number|string>} params.companyIds - IDs de empresas filtro.
 * @returns {Promise<number>} Monto acumulado de ventas.
 */
export const sumSalesActivities = async ({ userId, from, to, companyIds }) => {
  const r = await Activity.findOne({
    attributes: [[fn('COALESCE', fn('SUM', col('sale_amount')), 0), 'total']],
    where: { userId, occurredAt: { [Op.gte]: from, [Op.lt]: to } },
    include: companyIds.length
      ? [{ model: Opportunity, as: 'opportunity', where: { companyId: { [Op.in]: companyIds } }, attributes: [], paranoid: false }]
      : [],
    raw: true,
  });
  return Number(r?.total || 0);
};

/**
 * Cuenta la cantidad de nuevas empresas o clientes registrados por el vendedor en el rango de fechas.
 * 
 * @param {Object} params - Parámetros de cálculo.
 * @param {string} params.userId - ID del vendedor.
 * @param {string|Date} params.from - Fecha desde.
 * @param {string|Date} params.to - Fecha hasta.
 * @returns {Promise<number>} Cantidad de empresas creadas.
 */
export const countNewCompaniesBySeller = ({ userId, from, to }) =>
  Company.count({
    where: { createdById: userId, createdAt: { [Op.gte]: from, [Op.lt]: to } },
  });

/**
 * Cuenta la cantidad de oportunidades comerciales cotizadas o ganadas por el vendedor en el rango de fechas.
 * Opcionalmente acotado a empresas específicas si el objetivo lo determina.
 * 
 * @param {Object} params - Parámetros de cálculo.
 * @param {string} params.userId - ID del vendedor.
 * @param {string|Date} params.from - Fecha desde.
 * @param {string|Date} params.to - Fecha hasta.
 * @param {Array<number|string>} params.companyIds - IDs de empresas filtro.
 * @returns {Promise<number>} Cantidad de oportunidades cotizadas o ganadas.
 */
export const countQuotedOpportunities = ({ userId, from, to, companyIds }) =>
  Opportunity.count({
    where: {
      userId,
      status: { [Op.in]: ['Cotizado', 'Ganada'] },
      lastActivityAt: { [Op.gte]: from, [Op.lt]: to },
      ...(companyIds.length ? { companyId: { [Op.in]: companyIds } } : {}),
    },
  });

/**
 * Cuenta la cantidad de órdenes de servicio en estado 'Completada' asociadas al vendedor
 * cuya fecha de finalización (`completedDate`) se encuentre dentro del rango del objetivo.
 * 
 * @param {Object} params - Parámetros de cálculo.
 * @param {string} params.userId - ID del vendedor.
 * @param {string} params.startDate - Fecha de inicio.
 * @param {string} params.endDate - Fecha de fin.
 * @param {Array<number|string>} params.companyIds - IDs de empresas filtro.
 * @returns {Promise<number>} Cantidad de órdenes completadas.
 */
export const countCompletedServiceOrders = ({ userId, startDate, endDate, companyIds }) =>
  ServiceOrder.count({
    where: {
      status: 'Completada',
      completedDate: { [Op.between]: [startDate, endDate] },
      ...(companyIds.length ? { companyId: { [Op.in]: companyIds } } : {}),
    },
    include: [{ model: Opportunity, as: 'opportunity', where: { userId }, attributes: [], paranoid: false }],
  });

/**
 * Ejecuta una función callback dentro de una transacción gestionada por Sequelize.
 * @param {Function} fn - Función asíncrona que recibe el objeto transaction.
 * @returns {Promise<any>} Resultado devuelto por el callback.
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
