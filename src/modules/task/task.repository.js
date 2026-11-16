/**
 * Repositorio de Tareas (Tasks).
 * Capa de acceso a datos que gestiona las operaciones de base de datos con Sequelize para el módulo de tareas:
 * consultas avanzadas con filtrado de visibilidad por rol/usuario, carga de relaciones completas,
 * gestión atómica de asignaciones a responsables, detección de recordatorios y validación de entidades asociadas.
 */
import { Op } from 'sequelize';
import {
  sequelize, Task, TaskAssignee, User, Company, Contact, ContactPhone, Activity, Opportunity,
} from '../../shared/models/index.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Inclusiones (joins) predeterminadas para obtener el detalle íntegro de una tarea:
 * - Asignaciones de usuarios responsables con sus datos personales (nombre, rol, email).
 * - Usuario que creó la tarea.
 * - Usuario que marcó la tarea como completada.
 * - Empresa cliente asociada (incluso si está dada de baja lógicamente).
 * - Contacto vinculado con sus números de teléfono registrados.
 * - Actividad comercial vinculada y la oportunidad correspondiente.
 */
export const includeTask = [
  { model: TaskAssignee, as: 'assignments', include: [{ model: User, as: 'user', attributes: ['idUser', 'fullName', 'role', 'email'] }] },
  { model: User, as: 'createdBy', attributes: ['idUser', 'fullName', 'role'] },
  { model: User, as: 'completedBy', attributes: ['idUser', 'fullName', 'role'] },
  { model: Company, as: 'company', attributes: ['id', 'legalName'], paranoid: false },
  {
    model: Contact, as: 'contact', attributes: ['id', 'fullName', 'jobTitle', 'email', 'companyId'], paranoid: false,
    include: [{ model: ContactPhone, as: 'phones', attributes: ['number'] }],
  },
  {
    model: Activity, as: 'activity', attributes: ['id', 'contactType', 'occurredAt', 'description', 'opportunityId'],
    include: [{ model: Opportunity, as: 'opportunity', attributes: ['id', 'title'], paranoid: false }],
  },
];

/**
 * Consulta y pagina tareas según los filtros solicitados y los permisos de acceso del usuario:
 * - Si no es admin, solo puede ver tareas donde es el creador o donde figura asignado.
 * - Si es admin y define filterUserId, se restringen los resultados a las tareas asignadas a dicho usuario.
 * 
 * @param {Object} params - Parámetros de consulta y contexto del usuario.
 * @param {string} [params.status] - Filtro opcional por estado.
 * @param {number} [params.companyId] - Filtro opcional por empresa cliente.
 * @param {boolean} params.admin - Indica si el usuario actual posee rol de administrador.
 * @param {string|number} params.currentUserId - ID del usuario autenticado.
 * @param {string|number} [params.filterUserId] - ID del usuario asignado para filtrar (solo administradores).
 * @param {number} [params.page] - Número de página.
 * @param {number} [params.limit] - Cantidad de registros por página.
 * @returns {Promise<Array<Task>>} Lista de tareas encontradas.
 */
export const findAll = async ({ status, companyId, admin, currentUserId, filterUserId, page, limit }) => {
  const where = {};
  if (status) where.status = status;
  if (companyId) where.companyId = companyId;
  // Restricción de visibilidad para usuarios regulares: solo tareas propias o asignadas
  if (!admin) {
    const mine = await TaskAssignee.findAll({ where: { userId: currentUserId }, attributes: ['taskId'] });
    where[Op.or] = [
      { createdById: currentUserId },
      { id: { [Op.in]: mine.map((m) => m.taskId).concat(0) } },
    ];
  } else if (filterUserId) {
    // Administrador filtrando por un usuario asignado específico
    const assignedRows = await TaskAssignee.findAll({ where: { userId: String(filterUserId) }, attributes: ['taskId'] });
    where.id = { [Op.in]: assignedRows.map((m) => m.taskId).concat(0) };
  }
  const queryOptions = applyPagination({ where, include: includeTask, order: [['id', 'DESC']] }, { page, limit });
  return Task.findAll(queryOptions);
};

/**
 * Busca una tarea por su ID primario simple (sin relaciones cargadas).
 * 
 * @param {number} id - Identificador de la tarea.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Task|null>} Instancia de la tarea o null.
 */
export const findById = (id, options = {}) =>
  Task.findByPk(id, options);

/**
 * Busca una tarea por su ID cargando todas sus relaciones y asociaciones completas.
 * 
 * @param {number} id - Identificador de la tarea.
 * @returns {Promise<Task|null>} Tarea con asignados, contactos, empresa y actividad cargados.
 */
export const findByIdFull = (id) =>
  Task.findByPk(id, { include: includeTask });

/**
 * Crea una nueva tarea en la base de datos.
 * 
 * @param {Object} data - Datos para la nueva tarea.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Task>} Registro de la tarea recién creada.
 */
export const create = (data, options = {}) =>
  Task.create(data, options);

/**
 * Actualiza los campos de una instancia existente de tarea.
 * 
 * @param {Task} task - Instancia del modelo a modificar.
 * @param {Object} data - Datos actualizados.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Task>} Instancia de tarea modificada.
 */
export const update = (task, data, options = {}) =>
  task.update(data, options);

/**
 * Elimina una tarea y todas sus asignaciones asociadas de forma atómica dentro de una transacción.
 * 
 * @param {Task} task - Instancia de la tarea a eliminar.
 * @returns {Promise<void>}
 */
export const destroyWithAssignees = (task) =>
  sequelize.transaction(async (transaction) => {
    // Elimina primero los registros de la tabla intermedia de responsables
    await TaskAssignee.destroy({ where: { taskId: task.id }, transaction });
    // Elimina luego la tarea principal
    await task.destroy({ transaction });
  });

/**
 * Busca una asignación concreta de una tarea a un usuario.
 * 
 * @param {number} taskId - ID de la tarea.
 * @param {string|number} userId - ID del usuario asignado.
 * @returns {Promise<TaskAssignee|null>}
 */
export const findAssignment = (taskId, userId) =>
  TaskAssignee.findOne({ where: { taskId, userId } });

/**
 * Busca una asignación de tarea a un usuario, incluyendo los datos personales del usuario.
 * 
 * @param {number} taskId - ID de la tarea.
 * @param {string|number} userId - ID del usuario.
 * @returns {Promise<TaskAssignee|null>}
 */
export const findAssignmentWithUser = (taskId, userId) =>
  TaskAssignee.findOne({
    where: { taskId, userId },
    include: [{ model: User, as: 'user', attributes: ['idUser', 'fullName', 'email'] }],
  });

/**
 * Obtiene todas las asignaciones de usuarios vinculadas a una tarea.
 * 
 * @param {number} taskId - ID de la tarea.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize.
 * @returns {Promise<Array<TaskAssignee>>}
 */
export const findAssignmentsByTask = (taskId, options = {}) =>
  TaskAssignee.findAll({ where: { taskId }, ...options });

/**
 * Elimina un registro individual de asignación de tarea.
 * 
 * @param {TaskAssignee} assignment - Instancia de la asignación.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize.
 * @returns {Promise<void>}
 */
export const destroyAssignment = (assignment, options = {}) =>
  assignment.destroy(options);

/**
 * Crea en bloque múltiples asignaciones de usuarios a una tarea.
 * 
 * @param {Array<Object>} rows - Lista de asignaciones con taskId y userId.
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<Array<TaskAssignee>>}
 */
export const bulkCreateAssignments = (rows, options = {}) =>
  TaskAssignee.bulkCreate(rows, options);

/**
 * Actualiza los datos de una instancia de asignación de tarea.
 * 
 * @param {TaskAssignee} assignment - Instancia de la asignación.
 * @param {Object} data - Datos a actualizar (ej. marcas de recordatorios).
 * @returns {Promise<TaskAssignee>}
 */
export const updateAssignment = (assignment, data) =>
  assignment.update(data);

/**
 * Guarda las modificaciones realizadas sobre una instancia de asignación de tarea.
 * 
 * @param {TaskAssignee} assignment - Instancia de asignación.
 * @returns {Promise<TaskAssignee>}
 */
export const saveAssignment = (assignment) =>
  assignment.save();

/**
 * Consulta todas las asignaciones de tareas pendientes cuyos recordatorios (a 48h o 24h)
 * aún no han sido enviados, cargando la información de la tarea, empresa y usuario para despachar emails.
 * 
 * @returns {Promise<Array<TaskAssignee>>} Asignaciones con recordatorios pendientes.
 */
export const findPendingReminderAssignments = () =>
  TaskAssignee.findAll({
    where: { [Op.or]: [{ reminder48hSent: false }, { reminder24hSent: false }] },
    include: [
      { model: Task, as: 'task', where: { status: 'Pendiente' }, include: [{ model: Company, as: 'company', attributes: ['legalName'] }] },
      { model: User, as: 'user', attributes: ['idUser', 'fullName', 'email'] },
    ],
  });

/**
 * Cuenta la cantidad de usuarios existentes a partir de un conjunto de IDs para validar asignaciones.
 * 
 * @param {Array<string|number>} ids - Lista de IDs de usuarios.
 * @param {Object} [transaction] - Transacción de Sequelize activa.
 * @returns {Promise<number>} Cantidad de usuarios válidos encontrados.
 */
export const countUsersByIds = (ids, transaction) =>
  User.count({ where: { idUser: { [Op.in]: ids } }, transaction });

/**
 * Busca una empresa por su ID.
 * 
 * @param {number} id - ID de la empresa.
 * @param {Object} [transaction] - Transacción de Sequelize activa.
 * @returns {Promise<Company|null>}
 */
export const findCompanyById = (id, transaction) =>
  Company.findByPk(id, { transaction });

/**
 * Busca una empresa por su razón social.
 * 
 * @param {string} legalName - Razón social de la empresa.
 * @param {Object} [transaction] - Transacción de Sequelize activa.
 * @returns {Promise<Company|null>}
 */
export const findCompanyByLegalName = (legalName, transaction) =>
  Company.findOne({ where: { legalName }, transaction });

/**
 * Busca un contacto por su ID.
 * 
 * @param {number} id - ID del contacto.
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<Contact|null>}
 */
export const findContactById = (id, options = {}) =>
  Contact.findByPk(id, options);

/**
 * Busca un contacto por su nombre completo y opcionalmente por la empresa a la que pertenece.
 * 
 * @param {Object} params - Criterios de búsqueda.
 * @param {string} params.fullName - Nombre completo del contacto.
 * @param {number} [params.companyId] - ID de la empresa vinculada.
 * @param {Object} [transaction] - Transacción de Sequelize activa.
 * @returns {Promise<Contact|null>}
 */
export const findContactByNameAndCompany = ({ fullName, companyId }, transaction) =>
  Contact.findOne({
    where: { fullName, ...(companyId ? { companyId } : {}) },
    transaction,
  });

/**
 * Busca una actividad registrada en el CRM por su ID.
 * 
 * @param {number} id - ID de la actividad comercial.
 * @param {Object} [transaction] - Transacción de Sequelize activa.
 * @returns {Promise<Activity|null>}
 */
export const findActivityById = (id, transaction) =>
  Activity.findByPk(id, { transaction });

/**
 * Ejecuta una operación compuesta dentro de una transacción atómica gestionada por Sequelize.
 * 
 * @param {Function} fn - Función asíncrona que recibe la transacción.
 * @returns {Promise<*>} Resultado devuelto por la función ejecutada.
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
