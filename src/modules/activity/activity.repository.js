/**
 * @file activity.repository.js
 * @description Repositorio de acceso a datos para el módulo de actividades y sus entidades relacionadas.
 * Encapsula todas las operaciones con la base de datos mediante Sequelize: consultas con joins (includes),
 * filtrado por fechas y relaciones, paginación, inserciones masivas, transacciones y borrado en cascada.
 */

import { Op } from 'sequelize';
import {
  sequelize, Activity, Attachment, Opportunity, Company, Contact, User, Task, TaskAssignee, ServiceOrder, RoadmapStop, Roadmap,
} from '../../shared/models/index.js';
import { OPEN_STATUSES } from '../opportunity/opportunity.entity.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración de asociaciones (eager loading) estándar para recuperar una actividad completa con su contexto:
 * oportunidad (y empresa), orden de servicio (y empresa), autor, archivos adjuntos y tareas generadas.
 */
export const includeActivity = [
  {
    model: Opportunity, as: 'opportunity', attributes: ['id', 'title', 'status', 'companyId', 'userId'], paranoid: false,
    include: [{ model: Company, as: 'company', attributes: ['id', 'legalName'], paranoid: false }],
  },
  {
    model: ServiceOrder, as: 'serviceOrder', attributes: ['id', 'orderNumber', 'companyId', 'customerName'], paranoid: false,
    include: [{ model: Company, as: 'company', attributes: ['id', 'legalName'], paranoid: false }],
  },
  { model: User, as: 'author', attributes: ['idUser', 'fullName'] },
  { model: Attachment, as: 'attachments' },
  { model: Task, as: 'tasks', attributes: ['id', 'title', 'status', 'dueDate'] },
];

/**
 * Consulta y lista actividades filtradas por diversos criterios con soporte de ordenamiento y paginación.
 * Permite filtrar por usuario, oportunidad, orden de servicio, rango de fechas y empresa vinculada.
 *
 * @param {Object} filters - Criterios de búsqueda (userId, opportunityId, serviceOrderId, fromDate, toDate, companyId, limit, page).
 * @returns {Promise<Activity[]>} Lista de actividades con sus asociaciones cargadas.
 */
export const findAll = async ({ userId, opportunityId, serviceOrderId, fromDate, toDate, companyId, limit, page }) => {
  const where = {};
  // Filtro por autor/usuario responsable
  if (userId) where.userId = userId;
  // Filtro por oportunidad comercial específica
  if (opportunityId) where.opportunityId = opportunityId;
  // Filtro por orden de servicio técnico específica
  if (serviceOrderId) where.serviceOrderId = serviceOrderId;
  // Filtro por rango de fechas en que ocurrió la actividad
  if (fromDate || toDate) {
    where.occurredAt = {
      ...(fromDate ? { [Op.gte]: fromDate } : {}),
      ...(toDate ? { [Op.lt]: toDate } : {}),
    };
  }
  // Si se filtra por empresa, se buscan tanto oportunidades como órdenes de servicio de dicha empresa
  if (companyId) {
    const [opps, orders] = await Promise.all([
      Opportunity.findAll({ where: { companyId }, attributes: ['id'], paranoid: false }),
      ServiceOrder.findAll({ where: { companyId }, attributes: ['id'], paranoid: false }),
    ]);
    where[Op.and] = [{
      [Op.or]: [
        { opportunityId: { [Op.in]: opps.map((o) => o.id).concat(0) } },
        { serviceOrderId: { [Op.in]: orders.map((o) => o.id).concat(0) } },
      ],
    }];
  }
  // Aplica opciones de paginación y orden descendente cronológico (más recientes primero)
  const queryOptions = applyPagination({
    where,
    include: includeActivity,
    order: [['occurredAt', 'DESC'], ['id', 'DESC']],
  }, { page, limit });

  return Activity.findAll(queryOptions);
};

/**
 * Busca una actividad por su clave primaria cargando todas sus relaciones asociadas.
 * @param {number|string} id - Identificador de la actividad.
 * @returns {Promise<Activity|null>}
 */
export const findByIdFull = (id) =>
  Activity.findByPk(id, { include: includeActivity });

/**
 * Busca una actividad por el UUID generado en el cliente (para evitar duplicados en operaciones offline).
 * @param {string} clientUuid - UUID emitido por la aplicación cliente.
 * @returns {Promise<Activity|null>}
 */
export const findByClientUuid = (clientUuid) =>
  Activity.findOne({ where: { clientUuid }, include: includeActivity });

/**
 * Inserta un nuevo registro de actividad en la base de datos.
 * @param {Object} data - Datos de la actividad.
 * @param {Object} [options={}] - Opciones de Sequelize (por ejemplo, transaction).
 * @returns {Promise<Activity>}
 */
export const create = (data, options = {}) =>
  Activity.create(data, options);

/**
 * Actualiza los datos de una instancia de actividad existente.
 * @param {Activity} activity - Instancia de la actividad a actualizar.
 * @param {Object} data - Campos a modificar.
 * @param {Object} [options={}] - Opciones de Sequelize (transacción, etc.).
 * @returns {Promise<Activity>}
 */
export const update = (activity, data, options = {}) =>
  activity.update(data, options);

/**
 * Elimina una actividad y administra sus entidades secundarias de forma atómica:
 * borra físicamente los adjuntos, desvincula las tareas relacionadas (asignando activityId = null)
 * y finalmente elimina el registro de la actividad.
 * @param {Activity} activity - Instancia de la actividad a eliminar.
 * @returns {Promise<void>}
 */
export const destroyWithChildren = (activity) =>
  sequelize.transaction(async (transaction) => {
    await Attachment.destroy({ where: { activityId: activity.id }, transaction });
    await Task.update({ activityId: null }, { where: { activityId: activity.id }, transaction });
    await activity.destroy({ transaction });
  });

/**
 * Inserta de manera masiva un conjunto de adjuntos asociados a una actividad dentro de una transacción.
 * @param {Object[]} rows - Lista de registros de adjuntos a crear.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<Attachment[]>}
 */
export const bulkCreateAttachments = (rows, transaction) =>
  Attachment.bulkCreate(rows, { transaction });

/**
 * Elimina un grupo de adjuntos específicos pertenecientes a una actividad según sus IDs.
 * @param {number} activityId - Identificador de la actividad propietaria.
 * @param {number[]} attachmentIds - Lista de IDs de los adjuntos a remover.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<number>} Cantidad de filas eliminadas.
 */
export const destroyAttachmentsByIds = (activityId, attachmentIds, transaction) =>
  Attachment.destroy({
    where: { activityId, id: { [Op.in]: attachmentIds } },
    transaction,
  });

/**
 * Recupera un adjunto incluyendo su contenido binario (columna `content` bajo el scope `withContent`)
 * e incluye el identificador de usuario autor de la actividad para validar permisos.
 * @param {number|string} id - Identificador del adjunto.
 * @returns {Promise<Attachment|null>}
 */
export const findAttachmentWithContent = (id) =>
  Attachment.scope('withContent').findByPk(id, {
    include: [{ model: Activity, as: 'activity', attributes: ['userId'] }],
  });

/**
 * Busca una oportunidad comercial por su ID.
 * @param {number|string} id - ID de la oportunidad.
 * @param {Object} [options={}] - Opciones de consulta (transacción, paranoid, etc.).
 * @returns {Promise<Opportunity|null>}
 */
export const findOpportunityById = (id, options = {}) =>
  Opportunity.findByPk(id, options);

/**
 * Busca la oportunidad abierta más reciente para una empresa dada, respetando si el usuario es administrador
 * o si la oportunidad está asignada a él / sin asignar.
 * @param {Object} params - Parámetros de búsqueda { companyId, admin, currentUserId, transaction }.
 * @returns {Promise<Opportunity|null>}
 */
export const findOpenOpportunityForCompany = ({ companyId, admin, currentUserId, transaction }) =>
  Opportunity.findOne({
    where: {
      companyId,
      status: { [Op.in]: OPEN_STATUSES },
      ...(admin ? {} : { [Op.or]: [{ userId: currentUserId }, { userId: null }] }),
    },
    order: [['lastActivityAt', 'DESC']],
    transaction,
  });

/**
 * Actualiza los campos de una oportunidad dentro de una transacción.
 * @param {Opportunity} opportunity - Instancia de la oportunidad.
 * @param {Object} changes - Cambios a aplicar.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<Opportunity>}
 */
export const updateOpportunity = (opportunity, changes, transaction) =>
  opportunity.update(changes, { transaction });

/**
 * Busca una empresa por su razón social exacta.
 * @param {string} legalName - Razón social de la empresa.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<Company|null>}
 */
export const findCompanyByLegalName = (legalName, transaction) =>
  Company.findOne({ where: { legalName }, transaction });

/**
 * Busca un contacto por su clave primaria.
 * @param {number|string} id - ID del contacto.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<Contact|null>}
 */
export const findContactById = (id, transaction) =>
  Contact.findByPk(id, { transaction });

/**
 * Busca una orden de servicio técnico por su ID.
 * @param {number|string} id - ID de la orden de servicio.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<ServiceOrder|null>}
 */
export const findServiceOrderById = (id, transaction) =>
  ServiceOrder.findByPk(id, { transaction });

/**
 * Busca una parada de hoja de ruta e incluye la hoja de ruta contenedora para comprobar el usuario propietario.
 * @param {number|string} id - ID de la parada de hoja de ruta (RoadmapStop).
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<RoadmapStop|null>}
 */
export const findRoadmapStopWithRoadmap = (id, transaction) =>
  RoadmapStop.findByPk(id, {
    include: [{ model: Roadmap, as: 'roadmap', attributes: ['userId'] }],
    transaction,
  });

/**
 * Actualiza el estado o datos de una parada de hoja de ruta.
 * @param {RoadmapStop} stop - Instancia de la parada a actualizar.
 * @param {Object} data - Datos nuevos.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<RoadmapStop>}
 */
export const updateRoadmapStop = (stop, data, transaction) =>
  stop.update(data, { transaction });

/**
 * Crea una nueva tarea en la base de datos dentro de una transacción.
 * @param {Object} data - Datos de la tarea a crear.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<Task>}
 */
export const createTask = (data, transaction) =>
  Task.create(data, { transaction });

/**
 * Inserta masivamente las asignaciones de usuarios a una tarea (tabla intermedia TaskAssignee).
 * @param {Object[]} rows - Registros de asignación { taskId, userId }.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<TaskAssignee[]>}
 */
export const bulkCreateTaskAssignees = (rows, transaction) =>
  TaskAssignee.bulkCreate(rows, { transaction });

/**
 * Cuenta la cantidad de usuarios existentes según una lista de identificadores.
 * @param {string[]} ids - Lista de IDs de usuario.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<number>}
 */
export const countUsersByIds = (ids, transaction) =>
  User.count({ where: { idUser: { [Op.in]: ids } }, transaction });

/**
 * Ejecuta una función callback envuelta en una transacción de base de datos administrada por Sequelize.
 * Realiza commit automáticamente si finaliza con éxito o rollback ante cualquier excepción.
 * @param {Function} fn - Función asíncrona que recibe el objeto transaction.
 * @returns {Promise<any>}
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
