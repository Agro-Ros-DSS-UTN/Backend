/**
 * @file task.service.js
 * @description Servicio de lógica de negocio para la gestión de tareas (Tasks).
 * Contiene las operaciones para listar, consultar, crear, modificar, finalizar,
 * cambiar de estado y eliminar tareas. Gestiona además la asignación múltiple de usuarios,
 * la sincronización con Google Calendar, el envío de notificaciones internas del sistema
 * y el barrido periódico de recordatorios de vencimiento por correo electrónico (48h y 24h).
 */

import { TASK_TYPES, LEVELS, TASK_STATUSES } from './task.entity.js';
import * as taskRepository from './task.repository.js';
import * as googleCalendarRepository from '../../shared/repositories/googleCalendar.repository.js';
import * as mailRepository from '../../shared/repositories/mail.repository.js';
import { badRequest, forbidden, notFound, toInt } from '../../shared/utils/http.js';
import { parseDate, required, text, oneOf } from '../../shared/utils/validation.js';
import { createNotification } from '../notification/notification.service.js';

// Diccionario de compatibilidad con versiones anteriores (v1): mapea estados en minúsculas
// o variantes a los nombres canónicos definidos en el modelo.
const V1_STATUS = { pendiente: 'Pendiente', 'en progreso': 'Pendiente', finalizada: 'Finalizada', completada: 'Finalizada', cancelada: 'Cancelada' };

/**
 * Normaliza una cadena de estado a su valor canónico compatible con el sistema.
 * @param {string} e - Estado a normalizar.
 * @returns {string} Estado normalizado o el valor original si no existe mapeo.
 */
const normalizeStatus = (e) => (e ? V1_STATUS[String(e).toLowerCase()] || e : e);

/**
 * Transforma una entidad o registro de Tarea en un objeto DTO limpio para la respuesta de la API.
 * Estandariza estructuras anidadas (asignaciones, contacto, actividad, creador) y mantiene
 * retrocompatibilidad con las propiedades esperadas por la versión 1 del frontend.
 * 
 * @param {Object} t - Instancia de la tarea devuelta por Sequelize o JSON plano.
 * @returns {Object|null} Objeto serializado de la tarea, o null si t es nulo.
 */
export const serializeTask = (t) => {
  if (!t) return null;
  const j = typeof t.toJSON === 'function' ? t.toJSON() : t;

  // Formatea la lista de asignaciones de usuarios a la tarea
  const assignments = (j.assignments || []).map((a) => ({
    userId: a.userId,
    fullName: a.user?.fullName ?? null,
    role: a.user?.role ?? null,
    // compatibilidad v1
    idUser: a.userId,
    User: a.user ? { idUser: a.user.idUser, fullName: a.user.fullName, role: a.user.role } : null,
  }));

  // Función auxiliar para normalizar el rol
  const roleOf = (r) => (r === 'administrador' ? 'administrador' : 'vendedor');

  return {
    id: j.id,
    title: j.title,
    description: j.description ?? null,
    type: j.type,
    priority: j.priority,
    status: j.status,
    createdAt: j.createdAt,
    dueDate: j.dueDate ?? null,
    dueTime: j.dueTime ?? null,
    notes: j.notes ?? null,
    companyId: j.companyId ?? null,
    company: j.company?.legalName ?? null,
    contactId: j.contactId ?? null,
    // `contact` sigue siendo texto (como en v1); el detalle va aparte.
    contact: j.contact?.fullName ?? null,
    contactDetails: j.contact ? {
      id: j.contact.id, fullName: j.contact.fullName, jobTitle: j.contact.jobTitle ?? null, email: j.contact.email ?? null,
      phones: (j.contact.phones || []).map((t) => t.number),
    } : null,
    activityId: j.activityId ?? null,
    activity: j.activity ? {
      id: j.activity.id, contactType: j.activity.contactType, occurredAt: j.activity.occurredAt,
      opportunity: j.activity.opportunity ? { id: j.activity.opportunity.id, title: j.activity.opportunity.title } : null,
    } : null,
    createdById: j.createdById ?? null,
    createdBy: j.createdBy ? { idUser: j.createdBy.idUser, fullName: j.createdBy.fullName } : null,
    completedById: j.completedById ?? null,
    completedBy: j.completedBy ? { idUser: j.completedBy.idUser, fullName: j.completedBy.fullName } : null,
    completedAt: j.completedAt ?? null,
    assignments,
    assigneeIds: assignments.map((a) => a.userId),
    // compatibilidad v1
    assignedTo: assignments.map((a) => a.fullName).filter(Boolean).join(', ') || null,
    activityFormId: j.activityId ?? null,
    ActivityForm: j.activity ? { contactType: j.activity.contactType, company: j.company?.legalName ?? null, occurredAt: j.activity.occurredAt } : null,
    createdByRole: j.createdBy ? roleOf(j.createdBy.role) : null,
    recipientRole: assignments.some((a) => a.role === 'vendedor') ? 'vendedor' : assignments.length ? 'administrador' : null,
  };
};

/**
 * Evalúa si una tarea es visible para el usuario solicitante.
 * Regla de visibilidad: Visible para administración (todas), asignados y quien la creó.
 * 
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @param {Object} task - Registro de la tarea.
 * @returns {Promise<boolean>} True si el usuario tiene permiso de lectura.
 */
const visible = async ({ admin, currentUserId }, task) => {
  if (admin || task.createdById === currentUserId) return true;
  return Boolean(await taskRepository.findAssignment(task.id, currentUserId));
};

/**
 * Valida, sanitiza y mapea los datos de entrada del cuerpo de la petición para crear o editar una tarea.
 * Resuelve vínculos con empresas, contactos y actividades existentes en la base de datos.
 * 
 * @param {Object} b - Cuerpo de la petición (req.body).
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @param {Object|null} actual - Estado actual de la tarea si es una edición (opcional).
 * @returns {Promise<Object>} Objeto con los campos sanitizados listos para persistir.
 */
const taskData = async (b, transaction, actual = null) => {
  const d = {};
  // Validación de título y descripción
  if (b.title !== undefined || b.description !== undefined) d.title = text(b.title ?? b.description, 'title', 200);
  if (b.description !== undefined) d.description = text(b.description, 'description', 5000);
  // Validación de tipo de tarea y nivel de prioridad
  if (b.type !== undefined) d.type = oneOf(String(b.type).toLowerCase(), TASK_TYPES, 'type');
  if (b.priority !== undefined) d.priority = oneOf(b.priority, LEVELS, 'priority');
  // Validación de fechas y horarios de vencimiento
  if (b.dueDate !== undefined) d.dueDate = parseDate(b.dueDate, 'dueDate');
  if (b.dueTime !== undefined) {
    if (b.dueTime && !/^\d{2}:\d{2}$/.test(b.dueTime)) throw badRequest('La hora debe tener el formato HH:MM', { dueTime: 'format' });
    d.dueTime = b.dueTime || null;
  }
  if (b.notes !== undefined) d.notes = text(b.notes, 'notes', 5000);

  // Validación y vinculación de empresa (por ID o por nombre de fantasía/legal)
  if (b.companyId !== undefined) {
    d.companyId = b.companyId ? toInt(b.companyId) : null;
    if (d.companyId && !(await taskRepository.findCompanyById(d.companyId, transaction))) {
      throw badRequest('La empresa indicada no existe', { companyId: 'missing' });
    }
  } else if (b.company !== undefined) {
    // Pantalla v1: nombre de la empresa. Si no está registrada, el nombre queda en las notas.
    const name = text(b.company, 'company', 150);
    const e = name ? await taskRepository.findCompanyByLegalName(name, transaction) : null;
    d.companyId = e?.id ?? null;
    if (name && !e) d.notes = [d.notes ?? b.notes, `Empresa: ${name}`].filter(Boolean).join('\n');
  }

  // Contacto de la tarea (P-7): vínculo a un contacto cargado. Tiene que ser de la
  // empresa de la tarea; si la tarea no tiene empresa, toma la del contacto.
  if (b.contactId) {
    d.contactId = toInt(b.contactId);
  } else if (typeof b.contact === 'string' && b.contact.trim()) {
    // Pantalla v1: nombre escrito. Se vincula si coincide con un contacto de la empresa;
    // si no, queda en las notas.
    const name = text(b.contact, 'contact', 150);
    const c = name ? await taskRepository.findContactByNameAndCompany({ fullName: name, companyId: d.companyId }, transaction) : null;
    d.contactId = c?.id ?? null;
    if (name && !c && !(d.notes || b.notes || '').includes(name)) {
      d.notes = [d.notes ?? text(b.notes, 'notes', 5000), `Contacto: ${name}`].filter(Boolean).join('\n');
    }
  } else if (b.contactId !== undefined || b.contact !== undefined) {
    d.contactId = null;
  }

  // Comprueba la coherencia entre el contacto y la empresa asociada a la tarea
  if (d.contactId) {
    const c = await taskRepository.findContactById(d.contactId, { transaction });
    if (!c) throw badRequest('El contacto indicado no existe', { contactId: 'missing' });
    const taskCompany = d.companyId !== undefined ? d.companyId : actual?.companyId ?? null;
    if (taskCompany && c.companyId && c.companyId !== taskCompany) {
      throw badRequest('El contacto no pertenece a la empresa de la tarea', { contactId: 'otherCompany' });
    }
    if (!taskCompany && c.companyId) d.companyId = c.companyId;
  } else if (d.companyId !== undefined && d.contactId === undefined && actual?.contactId) {
    // Cambió la empresa: si el contacto anterior era de otra empresa, se desvincula.
    const c = await taskRepository.findContactById(actual.contactId, { transaction, paranoid: false });
    if (c && c.companyId !== d.companyId) d.contactId = null;
  }

  // Vinculación opcional con una actividad previa
  const activityId = b.activityId !== undefined ? b.activityId : b.activityFormId;
  if (activityId !== undefined) {
    d.activityId = activityId ? toInt(activityId) : null;
    if (d.activityId && !(await taskRepository.findActivityById(d.activityId, transaction))) {
      throw badRequest('La actividad indicada no existe', { activityId: 'missing' });
    }
  }
  return d;
};

/**
 * Sincroniza la lista de usuarios asignados a una tarea.
 * Elimina las asignaciones que ya no aplican (y sus eventos de Google Calendar)
 * y da de alta las nuevas asignaciones en la base de datos.
 * 
 * @param {Object} task - Registro de la tarea.
 * @param {Array<string>} ids - Lista de IDs de usuarios a asignar.
 * @param {Object} transaction - Transacción de base de datos activa.
 * @returns {Promise<Array<string>>} Lista de IDs de usuarios que fueron agregados recientemente.
 */
const syncAssignees = async (task, ids, transaction) => {
  if (!Array.isArray(ids)) return [];
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  // Valida que todos los usuarios asignados existan realmente
  if (unique.length && (await taskRepository.countUsersByIds(unique, transaction)) !== unique.length) {
    throw badRequest('Algún usuario asignado no existe', { assigneeIds: 'missing' });
  }
  // Obtiene asignaciones actuales para comparar
  const current = await taskRepository.findAssignmentsByTask(task.id, { transaction });
  const toRemove = current.filter((a) => !unique.includes(a.userId));
  // Remueve asignaciones descartadas y elimina sus eventos en el calendario
  for (const a of toRemove) {
    if (a.calendarEventId) googleCalendarRepository.deleteEvent(a.calendarEventId).catch(() => {});
    await taskRepository.destroyAssignment(a, { transaction });
  }
  // Determina e inserta únicamente los nuevos usuarios asignados
  const add = unique.filter((id) => !current.some((a) => a.userId === id));
  if (add.length) {
    await taskRepository.bulkCreateAssignments(add.map((userId) => ({ taskId: task.id, userId })), { transaction });
  }
  return add;
};

/**
 * Tareas secundarias posteriores a la asignación de usuarios (notificaciones internas y Google Calendar).
 * Se ejecutan fuera de la transacción principal en modo best-effort para no abortar la persistencia de datos.
 * 
 * @param {Object} authContext - Contexto del usuario que ejecuta la acción ({ currentUserId, currentUserFullName }).
 * @param {Object} task - Tarea asignada.
 * @param {Array<string>} added - Lista de IDs de usuarios recién agregados.
 */
const afterAssign = async ({ currentUserId, currentUserFullName }, task, added) => {
  for (const userId of added) {
    // Notifica al usuario en la plataforma si no es él mismo quien se asignó
    if (userId !== currentUserId) {
      await createNotification(userId, 'tarea_asignada', `${currentUserFullName || 'Te asignaron'}: ${task.title}`, 'tarea', task.id);
    }
    // Intenta agendar el evento en el Google Calendar del usuario asignado
    const row = await taskRepository.findAssignmentWithUser(task.id, userId);
    if (row?.user) {
      const r = await googleCalendarRepository.createEventForAssignee(task, row.user);
      if (r.success) await taskRepository.updateAssignment(row, { calendarEventId: r.eventId });
    }
  }
};

/**
 * Consulta el listado de tareas aplicando filtros de búsqueda y restricciones de permisos según rol.
 * 
 * @param {Object} query - Parámetros de consulta (status, companyId, userId, page, limit).
 * @param {Object} auth - Contexto de autenticación del usuario solicitante ({ admin, currentUserId }).
 * @returns {Promise<Array<Object>>} Lista de tareas serializadas.
 */
export const listTasks = async (query = {}, { admin, currentUserId }) => {
  const status = query.status ? normalizeStatus(String(query.status)) : undefined;
  const companyId = query.companyId ? toInt(query.companyId) : undefined;
  const tasks = await taskRepository.findAll({
    status,
    companyId,
    admin,
    currentUserId,
    filterUserId: query.userId,
    page: query.page,
    limit: query.limit,
  });
  return tasks.map(serializeTask);
};

/**
 * Obtiene el detalle completo de una tarea por su identificador único.
 * Verifica la existencia de la tarea y valida que el usuario tenga acceso.
 * 
 * @param {number|string} id - ID de la tarea.
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @returns {Promise<Object>} Tarea serializada con todos sus datos y relaciones.
 */
export const getTask = async (id, auth) => {
  const t = await taskRepository.findByIdFull(id);
  if (!t) throw notFound('Tarea');
  if (!(await visible(auth, t))) throw forbidden('No tenés acceso a esta tarea');
  return serializeTask(t);
};

/**
 * Crea una nueva tarea en el sistema dentro de una transacción de base de datos.
 * Asigna al creador por defecto si no se especifican asignados, y agenda notificaciones y eventos.
 * 
 * @param {Object} body - Datos de la tarea a crear.
 * @param {Object} authContext - Contexto del creador ({ currentUserId, currentUserFullName }).
 * @returns {Promise<Object>} Tarea creada y serializada.
 */
export const createTask = async (body = {}, { currentUserId, currentUserFullName }) => {
  let added = [];
  const task = await taskRepository.runTransaction(async (transaction) => {
    const d = await taskData(body, transaction);
    required(d, ['title']);
    // Crea la tarea con estado inicial Pendiente
    const t = await taskRepository.create({ ...d, status: 'Pendiente', createdById: currentUserId }, { transaction });
    // Si no se indicaron asignados, se asigna al propio creador
    const ids = Array.isArray(body.assigneeIds) && body.assigneeIds.length ? body.assigneeIds : [currentUserId];
    added = await syncAssignees(t, ids, transaction);
    return t;
  });
  // Dispara integraciones externas (calendario y notificaciones)
  await afterAssign({ currentUserId, currentUserFullName }, task, added);
  const full = await taskRepository.findByIdFull(task.id);
  return serializeTask(full);
};

/**
 * Actualiza los datos de una tarea existente.
 * Solo está permitido para administradores o quien haya creado la tarea.
 * Los cambios de estado no se realizan desde aquí, sino desde endpoints específicos.
 * 
 * @param {number|string} id - ID de la tarea a actualizar.
 * @param {Object} body - Datos a modificar.
 * @param {Object} authContext - Contexto del usuario ({ admin, currentUserId, currentUserFullName }).
 * @returns {Promise<Object>} Tarea actualizada y serializada.
 */
export const updateTask = async (id, body = {}, { admin, currentUserId, currentUserFullName }) => {
  const t = await taskRepository.findById(id);
  if (!t) throw notFound('Tarea');
  if (!admin && t.createdById !== currentUserId) throw forbidden('Solo la administración o quien creó la tarea pueden editarla');
  // Se impide el cambio directo de estado a través de la edición general
  if (body.status !== undefined && normalizeStatus(body.status) !== t.status) {
    throw badRequest('El estado se cambia con "Finalizar" o "Reabrir", no desde la edición', { status: 'useEndpoint' });
  }
  let added = [];
  await taskRepository.runTransaction(async (transaction) => {
    const d = await taskData(body, transaction, t);
    if (d.title === null) throw badRequest('El título no puede quedar vacío');
    await taskRepository.update(t, d, { transaction });
    added = await syncAssignees(t, body.assigneeIds, transaction);
  });
  await afterAssign({ currentUserId, currentUserFullName }, t, added);
  const full = await taskRepository.findByIdFull(t.id);
  return serializeTask(full);
};

/**
 * Marca una tarea como finalizada registrando al usuario responsable y la fecha/hora actual.
 * Puede ser ejecutado por administradores o por cualquier usuario asignado a la tarea.
 * 
 * @param {number|string} id - ID de la tarea a finalizar.
 * @param {Object} authContext - Contexto del usuario ({ admin, currentUserId, currentUserFullName }).
 * @returns {Promise<Object>} Tarea finalizada y serializada.
 */
export const completeTask = async (id, { admin, currentUserId, currentUserFullName }) => {
  const t = await taskRepository.findById(id);
  if (!t) throw notFound('Tarea');
  if (t.status === 'Finalizada') throw badRequest('La tarea ya está finalizada');
  const assigned = await taskRepository.findAssignment(t.id, currentUserId);
  if (!admin && !assigned) throw forbidden('Solo los asignados o la administración pueden finalizar esta tarea');
  
  // Actualiza el estado a Finalizada y registra la autoría del cierre
  await taskRepository.update(t, { status: 'Finalizada', completedById: currentUserId, completedAt: new Date() });
  
  // Si quien la finalizó no es el creador, le envía una notificación avisándole
  if (t.createdById && t.createdById !== currentUserId) {
    await createNotification(t.createdById, 'tarea_finalizada', `${currentUserFullName || 'Un usuario'} finalizó: ${t.title}`, 'tarea', t.id);
  }
  const full = await taskRepository.findByIdFull(t.id);
  return serializeTask(full);
};

/**
 * Modifica el estado de una tarea (Pendiente, Finalizada, Cancelada).
 * Ofrece compatibilidad con endpoints generales de cambio de estado delegando
 * en completeTask cuando el nuevo estado es 'Finalizada'.
 * 
 * @param {number|string} id - ID de la tarea.
 * @param {Object} body - Objeto con el nuevo estado { status }.
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Mensaje y datos de la tarea resultante.
 */
export const changeTaskStatus = async (id, body = {}, auth) => {
  const status = oneOf(normalizeStatus(body?.status), TASK_STATUSES, 'status');
  if (status === 'Finalizada') {
    const data = await completeTask(id, auth);
    return { message: 'Tarea finalizada', data };
  }
  const t = await taskRepository.findById(id);
  if (!t) throw notFound('Tarea');
  const assigned = await taskRepository.findAssignment(t.id, auth.currentUserId);
  if (!auth.admin && t.createdById !== auth.currentUserId && !assigned) throw forbidden('No tenés acceso a esta tarea');
  // Solo el creador o un administrador pueden cancelar una tarea
  if (status === 'Cancelada' && !auth.admin && t.createdById !== auth.currentUserId) {
    throw forbidden('Solo quien creó la tarea o la administración pueden cancelarla');
  }
  // Limpia los datos de finalización si se reabre o se cancela
  await taskRepository.update(t, { status, completedById: null, completedAt: null });
  const full = await taskRepository.findByIdFull(t.id);
  return { message: 'Estado actualizado', data: serializeTask(full) };
};

/**
 * Elimina una tarea y sus asignaciones asociadas.
 * Remueve los eventos sincronizados en Google Calendar de todos los usuarios asignados.
 * 
 * @param {number|string} id - ID de la tarea.
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @returns {Promise<Object>} Mensaje de confirmación con el ID eliminado.
 */
export const removeTask = async (id, { admin, currentUserId }) => {
  const t = await taskRepository.findById(id);
  if (!t) throw notFound('Tarea');
  if (!admin && t.createdById !== currentUserId) throw forbidden('Solo la administración o quien creó la tarea pueden eliminarla');
  const assignments = await taskRepository.findAssignmentsByTask(t.id);
  await taskRepository.destroyWithAssignees(t);
  // Limpia los eventos agendados en los calendarios de Google
  for (const a of assignments) {
    if (a.calendarEventId) googleCalendarRepository.deleteEvent(a.calendarEventId).catch(() => {});
  }
  return { message: 'Tarea eliminada', id: t.id };
};

/**
 * Calcula la fecha y hora exacta de vencimiento de una tarea como objeto Date.
 * Considera la zona horaria de Argentina (-03:00) y toma las 23:59 si no se especificó hora.
 * 
 * @param {Object} task - Registro de la tarea.
 * @returns {Date|null} Fecha de vencimiento o null si no posee fecha válida.
 */
const due = (task) => {
  if (!task?.dueDate) return null;
  const time = /^\d{2}:\d{2}$/.test(task.dueTime || '') ? task.dueTime : '23:59';
  const d = new Date(`${task.dueDate}T${time}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Realiza un barrido periódico sobre las tareas pendientes para enviar correos de recordatorio.
 * Envía alertas automáticas cuando faltan 48 horas y 24 horas para el vencimiento de la tarea.
 * Diseñado para ser invocado por jobs/cron programados; nunca arroja excepciones fatales.
 * 
 * @returns {Promise<Object>} Resumen del barrido ({ sent48, sent24, checked }).
 */
export const runTaskReminderSweep = async () => {
  // Obtiene asignaciones de tareas que aún no completaron sus recordatorios
  const rows = await taskRepository.findPendingReminderAssignments();
  const now = Date.now();
  let sent48 = 0;
  let sent24 = 0;
  for (const row of rows) {
    const v = due(row.task);
    if (!v) continue;
    const hours = (v.getTime() - now) / 3600000;
    // Si la tarea ya venció, se omite
    if (hours < 0) continue;
    // Recordatorio de 48 horas antes
    if (!row.reminder48hSent && hours <= 48) {
      if ((await mailRepository.sendTaskReminder(row.task, row.user, 48)).success) {
        row.reminder48hSent = true;
        await taskRepository.saveAssignment(row);
        sent48++;
      }
    }
    // Recordatorio de 24 horas antes
    if (!row.reminder24hSent && hours <= 24) {
      if ((await mailRepository.sendTaskReminder(row.task, row.user, 24)).success) {
        row.reminder24hSent = true;
        await taskRepository.saveAssignment(row);
        sent24++;
      }
    }
  }
  if (sent48 || sent24) console.log(`[taskReminders] Recordatorios enviados — 48h: ${sent48}, 24h: ${sent24}`);
  return { sent48, sent24, checked: rows.length };
};
