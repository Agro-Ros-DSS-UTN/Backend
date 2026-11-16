/**
 * Repositorio de Órdenes de Servicio (Service Orders).
 * Capa de acceso a datos que centraliza las operaciones sobre la tabla de órdenes de servicio,
 * productos aplicados durante el trabajo, evaluaciones post-tratamiento, asignación de técnicos
 * y entidades asociadas (empresas, catálogo de servicios, oportunidades y actividades) mediante Sequelize.
 */
import { Op } from 'sequelize';
import {
  sequelize, ServiceOrder, AppliedProduct, ServiceEvaluation, Employee, Company, CatalogItem, Opportunity, User, Activity,
} from '../../shared/models/index.js';
import { ORDER_EXECUTOR_ROLES } from '../employee/employee.entity.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Inclusiones (joins) predeterminadas para cargar todas las relaciones de una orden de servicio:
 * - Productos aplicados junto con la información básica del catálogo.
 * - Evaluación post-servicio (resultado, PPM, fotos, satisfacción).
 * - Técnicos asignados (empleados con rol habilitado), omitiendo atributos de la tabla intermedia.
 * - Empresa / Cliente asociada (incluye eliminados lógicamente con paranoid: false).
 * - Servicio contratado desde el catálogo de ítems.
 * - Oportunidad comercial vinculada.
 * - Usuario que creó la orden.
 */
export const includeServiceOrder = [
  { model: AppliedProduct, as: 'appliedProducts', include: [{ model: CatalogItem, as: 'item', attributes: ['id', 'name'] }] },
  { model: ServiceEvaluation, as: 'evaluation' },
  { model: Employee, as: 'technicians', attributes: ['id', 'fullName', 'licenseNumber', 'role'], through: { attributes: [] } },
  { model: Company, as: 'company', attributes: ['id', 'legalName', 'cuit'], paranoid: false },
  { model: CatalogItem, as: 'service', attributes: ['id', 'name', 'serviceType'] },
  { model: Opportunity, as: 'opportunity', attributes: ['id', 'title', 'status'], paranoid: false },
  { model: User, as: 'createdBy', attributes: ['idUser', 'fullName'] },
];

/**
 * Obtiene un listado paginado de órdenes de servicio con filtros opcionales.
 * 
 * @param {Object} filters - Filtros de consulta.
 * @param {string} [filters.status] - Estado de la orden (ej. Programada, En Ejecución, Completada).
 * @param {number} [filters.companyId] - ID de la empresa/cliente.
 * @param {string} [filters.from] - Fecha límite inferior para la fecha programada.
 * @param {string} [filters.to] - Fecha límite superior para la fecha programada.
 * @param {boolean} [filters.paranoid=true] - Si es false, incluye órdenes eliminadas lógicamente.
 * @param {number} [filters.page] - Número de página para paginación.
 * @param {number} [filters.limit] - Cantidad de registros por página.
 * @returns {Promise<Array>} Lista de órdenes de servicio encontradas.
 */
export const findAll = ({ status, companyId, from, to, paranoid = true, page, limit }) => {
  const where = {};
  // Filtrado por estado si fue especificado
  if (status) where.status = status;
  // Filtrado por empresa cliente
  if (companyId) where.companyId = companyId;
  // Filtrado por rango de fechas sobre la fecha programada
  if (from || to) {
    where.scheduledDate = {
      ...(from ? { [Op.gte]: from } : {}),
      ...(to ? { [Op.lte]: to } : {}),
    };
  }
  // Aplica paginación y ordenamiento descendente por fecha programada e ID
  const queryOptions = applyPagination({
    where,
    include: includeServiceOrder,
    order: [['scheduledDate', 'DESC'], ['id', 'DESC']],
    paranoid,
  }, { page, limit });

  return ServiceOrder.findAll(queryOptions);
};

/**
 * Busca una orden de servicio por su clave primaria (ID).
 * 
 * @param {number} id - Identificador único de la orden.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize (ej. transacción).
 * @returns {Promise<ServiceOrder|null>} Instancia de la orden o null si no existe.
 */
export const findById = (id, options = {}) =>
  ServiceOrder.findByPk(id, options);

/**
 * Busca una orden de servicio por su ID cargando todas sus relaciones completas.
 * Permite incluir opcionalmente las visitas técnicas registradas como actividades.
 * 
 * @param {number} id - Identificador único de la orden.
 * @param {Object} [options] - Opciones de carga.
 * @param {boolean} [options.withTechnicalVisits=false] - Si es true, incluye visitas técnicas asociadas.
 * @returns {Promise<ServiceOrder|null>} Orden de servicio con sus modelos relacionados.
 */
export const findByIdFull = (id, { withTechnicalVisits = false } = {}) =>
  ServiceOrder.findByPk(id, {
    include: withTechnicalVisits
      ? [...includeServiceOrder, { model: Activity, as: 'technicalVisits', attributes: ['id', 'occurredAt', 'description', 'userId'] }]
      : includeServiceOrder,
  });

/**
 * Busca una orden de servicio por su número identificador único legible.
 * Incluye registros dados de baja lógicamente (paranoid: false) para evitar colisiones de unicidad.
 * 
 * @param {string} orderNumber - Número legible de orden.
 * @returns {Promise<ServiceOrder|null>} Orden encontrada o null.
 */
export const findByOrderNumber = (orderNumber) =>
  ServiceOrder.findOne({ where: { orderNumber }, paranoid: false });

/**
 * Crea una nueva orden de servicio en la base de datos.
 * 
 * @param {Object} data - Datos para inicializar la orden.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<ServiceOrder>} Registro creado.
 */
export const create = (data, options = {}) =>
  ServiceOrder.create(data, options);

/**
 * Actualiza los campos de una instancia existente de orden de servicio.
 * 
 * @param {ServiceOrder} order - Instancia a actualizar.
 * @param {Object} data - Datos con las modificaciones.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<ServiceOrder>} Instancia actualizada.
 */
export const update = (order, data, options = {}) =>
  order.update(data, options);

/**
 * Realiza la baja lógica (soft delete) de una orden de servicio.
 * 
 * @param {ServiceOrder} order - Instancia a dar de baja.
 * @returns {Promise<void>}
 */
export const destroy = (order) =>
  order.destroy();

/**
 * Restaura una orden de servicio previamente dada de baja lógicamente.
 * 
 * @param {ServiceOrder} order - Instancia a restaurar.
 * @returns {Promise<void>}
 */
export const restore = (order) =>
  order.restore();

/**
 * Asocia una lista de técnicos (empleados) a la orden de servicio mediante la tabla intermedia.
 * 
 * @param {ServiceOrder} order - Instancia de la orden.
 * @param {Array<number>} technicianIds - Lista de IDs de empleados con rol de técnico.
 * @param {Object} transaction - Transacción de Sequelize activa.
 * @returns {Promise<void>}
 */
export const setTechnicians = (order, technicianIds, transaction) =>
  order.setTechnicians(technicianIds, { transaction });

/**
 * Reemplaza los productos aplicados asociados a una orden de servicio:
 * primero elimina los existentes y luego inserta en bloque los nuevos productos.
 * 
 * @param {number} serviceOrderId - ID de la orden de servicio.
 * @param {Array<Object>} rows - Lista de nuevos productos aplicados.
 * @param {Object} transaction - Transacción de Sequelize activa.
 */
export const replaceAppliedProducts = async (serviceOrderId, rows, transaction) => {
  await AppliedProduct.destroy({ where: { serviceOrderId }, transaction });
  if (rows.length) {
    await AppliedProduct.bulkCreate(rows.map((p) => ({ ...p, serviceOrderId })), { transaction });
  }
};

/**
 * Inserta de forma masiva múltiples registros de productos aplicados.
 * 
 * @param {Array<Object>} rows - Registros de productos a insertar.
 * @param {Object} transaction - Transacción de Sequelize activa.
 * @returns {Promise<Array<AppliedProduct>>}
 */
export const bulkCreateAppliedProducts = (rows, transaction) =>
  AppliedProduct.bulkCreate(rows, { transaction });

/**
 * Busca la evaluación de servicio vinculada a una orden determinada.
 * 
 * @param {number} serviceOrderId - ID de la orden.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<ServiceEvaluation|null>}
 */
export const findEvaluationByOrderId = (serviceOrderId, transaction) =>
  ServiceEvaluation.findOne({ where: { serviceOrderId }, transaction });

/**
 * Crea el registro de una nueva evaluación de servicio.
 * 
 * @param {Object} payload - Datos de la evaluación post-tratamiento.
 * @param {Object} transaction - Transacción de Sequelize activa.
 * @returns {Promise<ServiceEvaluation>}
 */
export const createEvaluation = (payload, transaction) =>
  ServiceEvaluation.create(payload, { transaction });

// Se actualiza por orden (no por la instancia): el número de evaluación es parte de la
// clave primaria y puede cambiar.
export const updateEvaluationByOrderId = (serviceOrderId, payload, transaction) =>
  ServiceEvaluation.update(payload, { where: { serviceOrderId }, transaction });

// Evaluación de otra orden que ya use ese número.
export const findEvaluationByNumber = (evaluationNumber, exceptOrderId, transaction) =>
  ServiceEvaluation.findOne({ where: { evaluationNumber, serviceOrderId: { [Op.ne]: exceptOrderId } }, transaction });

/**
 * Busca una empresa por su ID.
 * 
 * @param {number} id - ID de la empresa.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<Company|null>}
 */
export const findCompanyById = (id, transaction) =>
  Company.findByPk(id, { transaction });

/**
 * Busca una empresa por su razón social exacta.
 * 
 * @param {string} legalName - Razón social de la empresa.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<Company|null>}
 */
export const findCompanyByLegalName = (legalName, transaction) =>
  Company.findOne({ where: { legalName }, transaction });

/**
 * Busca un ítem del catálogo por su ID.
 * 
 * @param {number} id - ID del ítem.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<CatalogItem|null>}
 */
export const findServiceItemById = (id, transaction) =>
  CatalogItem.findByPk(id, { transaction });

/**
 * Busca un servicio en el catálogo por su nombre.
 * 
 * @param {string} name - Nombre del servicio.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<CatalogItem|null>}
 */
export const findServiceItemByName = (name, transaction) =>
  CatalogItem.findOne({ where: { type: 'servicio', name }, transaction });

/**
 * Busca una oportunidad comercial por su ID.
 * 
 * @param {number} id - ID de la oportunidad.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<Opportunity|null>}
 */
export const findOpportunityById = (id, transaction) =>
  Opportunity.findByPk(id, { transaction });

/**
 * Busca un empleado ejecutor (rol técnico o supervisor) por su nombre completo.
 * 
 * @param {string} fullName - Nombre completo del empleado.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<Employee|null>}
 */
export const findExecutorEmployeeByName = (fullName, transaction) =>
  Employee.findOne({
    where: { fullName, role: { [Op.in]: ORDER_EXECUTOR_ROLES } },
    transaction,
  });

/**
 * Busca y valida empleados activos que tengan roles de ejecución a partir de una lista de IDs.
 * 
 * @param {Array<number>} ids - Lista de IDs de empleados.
 * @param {Object} [transaction] - Transacción de Sequelize.
 * @returns {Promise<Array<Employee>>} Lista de empleados válidos encontrados.
 */
export const findActiveExecutorEmployeesByIds = (ids, transaction) =>
  Employee.findAll({
    where: { id: { [Op.in]: ids }, role: { [Op.in]: ORDER_EXECUTOR_ROLES }, active: true },
    attributes: ['id'],
    transaction,
  });

/**
 * Ejecuta una función callback dentro de una transacción gestionada por Sequelize.
 * Si la función completa con éxito, la transacción hace commit; si arroja error, hace rollback.
 * 
 * @param {Function} fn - Función asíncrona que recibe el objeto transaction.
 * @returns {Promise<*>} Resultado de la función ejecutada.
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
