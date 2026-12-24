/**
 * @file activity.service.js
 * @description Capa de servicio y lógica de negocio para la gestión de actividades comerciales y de servicio técnico.
 * Implementa el caso de uso CUU01 (Registrar actividad) y sus operaciones asociadas:
 * - Normalización y validación de tipos de contacto, fechas no futuras y montos.
 * - Validación y procesamiento de adjuntos (imágenes, audios y documentos en formato base64 Data URL).
 * - Resolución y vinculación con Oportunidades comerciales o con Órdenes de Servicio técnico (mutuamente excluyentes).
 * - Creación automática o vinculación de oportunidades en línea.
 * - Actualización del estado y fecha de última actividad de oportunidades vinculadas.
 * - Sincronización y marcado de paradas de hoja de ruta (RoadmapStop) completadas.
 * - Creación de una o múltiples tareas de seguimiento con asignación y notificación de usuarios.
 * - Soporte de idempotencia para sincronizaciones offline mediante `clientUuid`.
 * - Control estricto de permisos (usuarios estándar solo acceden a sus propios registros; administradores a todos).
 */

import { ACTIVITY_CONTACT_TYPES } from './activity.entity.js';
import { TASK_TYPES, LEVELS } from '../task/task.entity.js';
import { OPPORTUNITY_STATUSES } from '../opportunity/opportunity.entity.js';
import * as activityRepository from './activity.repository.js';
import { badRequest, forbidden, notFound, toInt } from '../../shared/utils/http.js';
import { dataUrl, number, parseDate, parseDateTime, text, oneOf } from '../../shared/utils/validation.js';
import { createOpportunityInTransaction } from '../opportunity/opportunity.service.js';
import { createNotification } from '../notification/notification.service.js';
import { planTask } from '../task/task.service.js';
import { runInBackground, syncTask } from '../task/taskCalendar.service.js';
import { runReminderSweep } from '../task/taskReminder.service.js';

// Mapa de conversión para compatibilidad con versiones anteriores de la API y tipos en español con mayúsculas/tildes
const V1_TYPE = { Visita: 'visita', 'Visita presencial': 'visita', Llamada: 'llamada', WhatsApp: 'whatsapp', Whatsapp: 'whatsapp', Email: 'email', Correo: 'email', Ensayo: 'ensayo', 'Ensayo a campo': 'ensayo', 'Reunión': 'reunion', Reunion: 'reunion' };

/**
 * Normaliza el tipo de contacto a un valor estándar en minúsculas y sin acentos.
 * @param {string} t - Tipo de contacto ingresado.
 * @returns {string} Tipo normalizado ('visita' por defecto).
 */
const normalizeType = (t) => (t ? V1_TYPE[t] || String(t).toLowerCase() : 'visita');

/**
 * Transforma un modelo de actividad o registro plano en el DTO (Data Transfer Object) estandarizado para la API.
 * Mapea información de la empresa, oportunidad, orden de servicio, autor, archivos adjuntos y tareas.
 * Incluye campos adicionales de compatibilidad con pantallas y clientes heredados (v1).
 *
 * @param {Object|Activity} a - Instancia o JSON de la actividad.
 * @returns {Object|null} Objeto serializado de la actividad.
 */
export const serializeActivity = (a) => {
  if (!a) return null;
  const j = typeof a.toJSON === 'function' ? a.toJSON() : a;
  // La empresa se obtiene de la oportunidad o de la orden de servicio asociada
  const company = j.opportunity?.company || j.serviceOrder?.company || null;
  // Los adjuntos se serializan sin su contenido pesado, exponiendo la URL para su descarga bajo demanda
  const attachments = (j.attachments || []).map((x) => ({ id: x.id, type: x.type, fileName: x.fileName, mimeType: x.mimeType, sizeKb: x.sizeKb, url: `/attachments/${x.id}` }));
  return {
    id: j.id,
    contactType: j.contactType,
    occurredAt: j.occurredAt,
    description: j.description ?? null,
    result: j.result ?? null,
    saleAmount: j.saleAmount !== null && j.saleAmount !== undefined ? Number(j.saleAmount) : null,
    noFollowUp: Boolean(j.noFollowUp),
    opportunityId: j.opportunityId ?? null,
    opportunity: j.opportunity ? { id: j.opportunity.id, title: j.opportunity.title, status: j.opportunity.status } : null,
    serviceOrderId: j.serviceOrderId ?? null,
    serviceOrder: j.serviceOrder ? { id: j.serviceOrder.id, orderNumber: j.serviceOrder.orderNumber } : null,
    companyId: company?.id ?? null,
    company: company?.legalName ?? j.serviceOrder?.customerName ?? null,
    roadmapStopId: j.roadmapStopId ?? null,
    userId: j.userId ?? null,
    author: j.author ? { idUser: j.author.idUser, fullName: j.author.fullName } : null,
    attachments,
    tasks: j.tasks,
    createdAt: j.createdAt,
    clientUuid: j.clientUuid ?? null,
    // Campos de compatibilidad con las pantallas que usan la estructura de la versión 1
    formId: j.id,
    idUser: j.userId ?? null,
    authorName: j.author?.fullName ?? null,
  };
};

/**
 * Procesa, valida y normaliza los archivos adjuntos enviados en el cuerpo de la petición.
 * Da soporte al formato moderno (`attachments`) y al formato heredado (`fileAttachment` con foto y audio).
 * Valida el formato base64 (Data URL), el límite de archivos (máximo 6) y calcula tamaños y tipos MIME.
 *
 * @param {Object} body - Cuerpo de la solicitud HTTP.
 * @returns {Array<Object>} Lista de adjuntos formateados y listos para persistir.
 */
// Pantallas viejas mandaban { photoUrl, audioData } en "fileAttachment".
const attachmentsOf = (body) => {
  const listing = [];
  // Agrega adjuntos enviados en formato de arreglo moderno
  if (Array.isArray(body.attachments)) listing.push(...body.attachments);
  // Compatibilidad con formato v1 de un único adjunto agrupado
  const v1 = body.fileAttachment;
  if (v1 && typeof v1 === 'object') {
    if (v1.photoUrl) listing.push({ type: 'foto', content: v1.photoUrl });
    if (v1.audioData) listing.push({ type: 'audio', content: v1.audioData });
  }
  // Restricción de seguridad y capacidad: máximo 6 archivos por interacción
  if (listing.length > 6) throw badRequest('Se pueden adjuntar hasta 6 archivos por actividad');
  return listing.map((x, i) => {
    // Valida que el contenido sea un Data URL válido de hasta 6 MB
    const content = dataUrl(x.content ?? x.data ?? x.url, `attachments[${i}]`, 6);
    if (!content) return null;
    const mime = content.slice(5, content.indexOf(';'));
    // Determina el tipo de adjunto ('foto', 'audio' o 'documento') según tipo explícito o MIME type
    const type = x.type && ['foto', 'audio', 'documento'].includes(x.type) ? x.type : mime.startsWith('image/') ? 'foto' : mime.startsWith('audio/') ? 'audio' : 'documento';
    return {
      type,
      fileName: text(x.fileName ?? x.name, 'fileName', 200) ?? null,
      mimeType: mime,
      // Calcula el tamaño aproximado en KB decodificando el largo de la cadena base64
      sizeKb: Math.ceil(((content.length - content.indexOf(',') - 1) * 3) / 4 / 1024),
      content,
    };
  }).filter(Boolean);
};

/**
 * Valida y extrae los campos propios de la actividad a partir del cuerpo recibido.
 * Asegura tipos de contacto válidos, textos saneados, montos numéricos no negativos
 * y valida que la fecha ocurrida no sea en el futuro.
 *
 * @param {Object} b - Objeto con los datos crudos del cuerpo de la petición.
 * @returns {Object} Objeto con las propiedades validadas de la actividad.
 */
const activityData = (b) => {
  const d = {};
  if (b.contactType !== undefined) d.contactType = oneOf(normalizeType(b.contactType), ACTIVITY_CONTACT_TYPES, 'contactType');
  if (b.occurredAt !== undefined) {
    d.occurredAt = parseDateTime(b.occurredAt, 'occurredAt');
    // Una actividad registra algo que ya pasó (margen de 15 min por relojes desfasados).
    if (d.occurredAt && d.occurredAt.getTime() > Date.now() + 15 * 60000) throw badRequest('La fecha de la actividad no puede ser futura. Para algo pendiente, creá una tarea.', { occurredAt: 'future' });
  }
  if (b.description !== undefined) d.description = text(b.description, 'description', 10000);
  if (b.result !== undefined) d.result = text(b.result, 'result', 255);
  if (b.saleAmount !== undefined) d.saleAmount = number(b.saleAmount, 'saleAmount', { min: 0 });
  if (b.noFollowUp !== undefined) d.noFollowUp = Boolean(b.noFollowUp);
  return d;
};

// Oportunidad de la actividad: id explícito, alta en línea, o (pantallas v1)
// la oportunidad abierta más reciente de la empresa, creándola si no hay.
// Un vendedor solo carga actividades en sus oportunidades (o en las que no tienen vendedor).
/**
 * Verifica si el usuario actual tiene permisos para asociar actividades a una oportunidad.
 * Los administradores tienen acceso total; los vendedores solo a oportunidades propias o no asignadas.
 */
const canUseOpportunity = ({ admin, currentUserId }, o) => admin || !o.userId || o.userId === currentUserId;

/**
 * Resuelve la oportunidad a la que quedará vinculada la actividad:
 * 1. Si se pasa un `opportunityId`, se valida su existencia y permisos de acceso.
 * 2. Si no se pasa pero se indica una empresa o datos de nueva oportunidad (`newOpportunity`),
 *    busca una oportunidad abierta existente o crea una nueva dentro de la transacción actual.
 *
 * @param {Object} auth - Contexto de autenticación { admin, currentUserId }.
 * @param {Object} body - Cuerpo de la petición.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @returns {Promise<{ opportunity: Opportunity|null, created: boolean }>}
 */
const resolveOpportunity = async ({ admin, currentUserId }, body, transaction) => {
  const id = toInt(body.opportunityId);
  // Caso 1: ID de oportunidad explícito provisto por el cliente
  if (id && !Number.isNaN(id)) {
    const o = await activityRepository.findOpportunityById(id, { transaction });
    if (!o) throw badRequest('La oportunidad indicada no existe', { opportunityId: 'missing' });
    if (!canUseOpportunity({ admin, currentUserId }, o)) throw forbidden('Esta oportunidad está asignada a otro vendedor');
    return { opportunity: o, created: false };
  }
  // Caso 2: Se debe asociar a una empresa dada (o dar de alta oportunidad en línea)
  const newOppData = body.newOpportunity;
  let companyId = toInt(newOppData?.companyId ?? body.companyId);
  // Si vino el nombre de la empresa como texto en vez de su ID, se busca por razón social
  if (!companyId && typeof body.company === 'string' && body.company.trim()) {
    const e = await activityRepository.findCompanyByLegalName(body.company.trim(), transaction);
    if (!e) throw badRequest(`No existe la empresa "${body.company.trim()}". Registrala primero o elegila de la lista.`, { company: 'missing' });
    companyId = e.id;
  }
  if (!companyId) return { opportunity: null, created: false };
  // Si no se solicitó crear una oportunidad nueva explícita, se busca si ya hay una abierta
  if (!newOppData) {
    const open = await activityRepository.findOpenOpportunityForCompany({ companyId, admin, currentUserId, transaction });
    if (open) return { opportunity: open, created: false };
  }
  // Crea una nueva oportunidad en línea dentro de la transacción
  const o = await createOpportunityInTransaction({ admin, currentUserId }, { ...(newOppData || {}), companyId }, transaction);
  return { opportunity: o, created: true };
};

// El contacto de la tarea: el indicado (si es de la empresa) o, por defecto, el de la oportunidad.
/**
 * Determina y valida el contacto asociado a una tarea de seguimiento.
 * Asegura que el contacto pertenezca a la empresa vinculada; si no se indica, usa el de la oportunidad.
 */
const taskContact = async (t, companyId, defaultContact, transaction) => {
  const id = toInt(t.contactId);
  if (!id) return defaultContact || null;
  const c = await activityRepository.findContactById(id, transaction);
  if (!c || (companyId && c.companyId && c.companyId !== companyId)) throw badRequest('El contacto de la tarea no pertenece a la empresa', { 'task.contactId': 'otherCompany' });
  return c.id;
};

/**
 * Crea una tarea de seguimiento derivada de una actividad dentro de una transacción.
 * Valida los datos requeridos (título; la fecha de vencimiento es opcional), registra la tarea y asigna los usuarios correspondientes.
 *
 * @param {Object} auth - Contexto del usuario creador { currentUserId }.
 * @param {Activity} activity - Instancia de la actividad padre.
 * @param {number} companyId - ID de la empresa vinculada.
 * @param {Object} t - Datos de la tarea a crear.
 * @param {Object} transaction - Transacción activa de Sequelize.
 * @param {number|null} [defaultContact=null] - Contacto por defecto proveniente de la oportunidad.
 * @returns {Promise<{ task: Task, assignees: string[] }>}
 */
const createFollowUpTask = async ({ currentUserId }, activity, companyId, t, transaction, defaultContact = null) => {
  const title = text(t.title ?? t.description, 'task.title', 200);
  const notes = text(t.notes, 'task.notes', 5000);
  if (!title) throw badRequest('Indicá qué hay que hacer en la tarea de seguimiento', { 'task.title': 'required' });
  // La fecha límite es opcional: la actividad registra lo que ya pasó y el seguimiento
  // puede quedar sin fecha (la tarea se carga igual y se fecha después si hace falta).
  const dueDate = parseDate(t.dueDate, 'task.dueDate') ?? null;
  // Inserción del registro principal de la tarea
  const task = await activityRepository.createTask({
    title,
    description: text(t.description, 'task.description', 5000),
    type: oneOf(t.type || 'llamada', TASK_TYPES, 'task.type'),
    priority: oneOf(t.priority || 'Media', LEVELS, 'task.priority'),
    dueDate,
    dueTime: /^\d{2}:\d{2}$/.test(t.dueTime || '') ? t.dueTime : null,
    notes: notes ?? null,
    companyId,
    contactId: await taskContact(t, companyId, defaultContact, transaction),
    activityId: activity.id,
    createdById: currentUserId,
  }, transaction);
  // Determina los usuarios asignados (por defecto el creador si no se especifican)
  const assignees = Array.isArray(t.assigneeIds) && t.assigneeIds.length ? [...new Set(t.assigneeIds.map(String))] : [currentUserId];
  // Valida que todos los IDs de usuarios asignados existan efectivamente en la base de datos
  if ((await activityRepository.countUsersByIds(assignees, transaction)) !== assignees.length) {
    throw badRequest('Algún usuario asignado no existe');
  }
  // Asocia los usuarios a la tarea en la tabla intermedia
  await activityRepository.bulkCreateTaskAssignees(assignees.map((userId) => ({ taskId: task.id, userId })), transaction);
  // Mismo circuito que una tarea común: recordatorio por defecto, mail de asignación y calendario
  await planTask(task, transaction, { assigned: assignees.filter((id) => id !== currentUserId) });
  return { task, assignees };
};

/**
 * Carga una actividad por su ID para modificarla y valida que el usuario actual pueda hacerlo (P-3).
 * Lanza 404 si no existe o 403 si un vendedor intenta editar o eliminar la actividad de otro.
 *
 * @param {Object} auth - Contexto de autenticación { admin, currentUserId }.
 * @param {number|string} id - ID de la actividad.
 * @returns {Promise<Activity>}
 */
const load = async ({ admin, currentUserId }, id) => {
  const a = await activityRepository.findByIdFull(id);
  if (!a) throw notFound('Actividad');
  if (!admin && a.userId !== currentUserId) throw forbidden('Solo podés editar o eliminar tus propias actividades');
  return a;
};

/**
 * Lista las actividades aplicando filtros de búsqueda y paginación.
 * Todos los usuarios (administradores y vendedores) ven las actividades de todo el equipo;
 * editar y eliminar sigue limitado al autor o a la administración (ver `load`).
 *
 * @param {Object} query - Parámetros de consulta (filtros, fechas, paginación).
 * @returns {Promise<Array<Object>>} Lista de actividades serializadas.
 */
export const listActivities = async (query = {}) => {
  // Filtro opcional por vendedor (?userId=); sin él se listan las de todos
  const userId = query.userId ? String(query.userId) : undefined;
  const opportunityId = query.opportunityId ? toInt(query.opportunityId) : undefined;
  const serviceOrderId = query.serviceOrderId ? toInt(query.serviceOrderId) : undefined;
  const companyId = query.companyId ? toInt(query.companyId) : undefined;
  const from = parseDate(query.from, 'from');
  const to = parseDate(query.to, 'to');
  const fromDate = from ? parseDateTime(from) : undefined;
  // toDate incluye todo el día seleccionado sumando 24 horas (86400000 ms)
  const toDate = to ? new Date(parseDateTime(to).getTime() + 86400000) : undefined;
  const page = query.page ? Number(query.page) : undefined;
  const limit = query.limit ? Math.min(Number(query.limit) || 1000, 3000) : undefined;
  const activities = await activityRepository.findAll({
    userId,
    opportunityId,
    serviceOrderId,
    fromDate,
    toDate,
    companyId,
    limit,
    page,
  });
  return activities.map(serializeActivity);
};

/**
 * Recupera una actividad específica por su ID. La lectura está abierta a todo el equipo.
 * @param {number|string} id - Identificador de la actividad.
 * @returns {Promise<Object>} Actividad serializada.
 */
export const getActivity = async (id) => {
  const a = await activityRepository.findByIdFull(id);
  if (!a) throw notFound('Actividad');
  return serializeActivity(a);
};

// CUU01 — Registrar una actividad. Todo en una transacción: oportunidad (si se
// crea en línea), actividad, adjuntos y tarea de seguimiento.
/**
 * Caso de uso CUU01: Registra una nueva actividad de forma íntegra y transaccional.
 * - Soporta deduplicación por `clientUuid` para reintentos offline sin duplicar datos.
 * - Asocia la actividad a una Orden de Servicio o a una Oportunidad (validando exclusividad).
 * - Marca paradas de hoja de ruta como completadas si corresponde.
 * - Inserta los archivos adjuntos.
 * - Actualiza la fecha de última actividad y estado de la oportunidad asociada.
 * - Crea tareas de seguimiento (salvo si `noFollowUp` es true) y notifica a los asignados.
 *
 * @param {Object} body - Datos de la solicitud.
 * @param {Object} auth - Contexto de autenticación { admin, currentUserId }.
 * @returns {Promise<{ status: number, payload: Object }>}
 */
export const createActivity = async (body = {}, { admin, currentUserId }) => {
  const clientUuid = text(body.clientUuid, 'clientUuid', 36);
  if (clientUuid) {
    // Reenvío desde la cola offline: si ya se guardó, se devuelve la misma sin volver a insertarla.
    const previous = await activityRepository.findByClientUuid(clientUuid);
    if (previous) {
      if (previous.userId !== currentUserId && !admin) throw forbidden();
      return {
        status: 200,
        payload: { message: 'La actividad ya estaba registrada', data: serializeActivity(previous), duplicate: true },
      };
    }
  }
  const d = activityData(body);
  if (!d.occurredAt) d.occurredAt = new Date();
  const attachments = attachmentsOf(body);
  const serviceOrderId = toInt(body.serviceOrderId);

  // Ejecución transaccional para garantizar consistencia total
  const result = await activityRepository.runTransaction(async (transaction) => {
    let opportunity = null;
    let created = false;
    let companyId = null;

    // Validación de pertenencia exclusiva: o es servicio técnico o es comercial
    if (serviceOrderId) {
      if (body.opportunityId || body.newOpportunity) throw badRequest('Una actividad pertenece a una oportunidad o a una orden de servicio, no a ambas');
      const os = await activityRepository.findServiceOrderById(serviceOrderId, transaction);
      if (!os) throw badRequest('La orden de servicio no existe', { serviceOrderId: 'missing' });
      companyId = os.companyId;
    } else {
      // Resuelve o crea la oportunidad comercial
      ({ opportunity, created } = await resolveOpportunity({ admin, currentUserId }, body, transaction));
      if (!opportunity) throw badRequest('Elegí la empresa y la oportunidad de la actividad (o creá una nueva).', { opportunityId: 'required' });
      companyId = opportunity.companyId;
    }

    // Si la actividad proviene de una parada de hoja de ruta, se actualiza a 'completada'
    let roadmapStopId = toInt(body.roadmapStopId);
    if (roadmapStopId) {
      const stop = await activityRepository.findRoadmapStopWithRoadmap(roadmapStopId, transaction);
      if (!stop || (!admin && stop.roadmap?.userId !== currentUserId)) roadmapStopId = null;
      else if (stop.status !== 'completada') await activityRepository.updateRoadmapStop(stop, { status: 'completada' }, transaction);
    }

    // Persistencia del registro principal de la actividad
    const activity = await activityRepository.create({
      ...d,
      contactType: d.contactType || 'visita',
      opportunityId: opportunity?.id ?? null,
      serviceOrderId: serviceOrderId || null,
      roadmapStopId: roadmapStopId || null,
      userId: currentUserId, // el autor siempre es quien está logueado
      createdAt: new Date(),
      clientUuid,
    }, { transaction });

    // Guardado masivo de archivos adjuntos asociados
    if (attachments.length) {
      await activityRepository.bulkCreateAttachments(attachments.map((x) => ({ ...x, activityId: activity.id })), transaction);
    }

    // Actualiza la última interacción en la oportunidad y avanza el estado si estaba en 'Prospecto'
    if (opportunity) {
      const changes = { lastActivityAt: d.occurredAt > (opportunity.lastActivityAt || 0) ? d.occurredAt : opportunity.lastActivityAt };
      if (opportunity.status === 'Prospecto') changes.status = 'Contactado';
      if (body.opportunityStatus) changes.status = oneOf(body.opportunityStatus, OPPORTUNITY_STATUSES, 'opportunityStatus');
      await activityRepository.updateOpportunity(opportunity, changes, transaction);
    }

    // Tareas de seguimiento (una o varias). "noFollowUp" deja constancia de que no hacen falta.
    const requested = Array.isArray(body.tasks) ? body.tasks : (body.task || body.followUp ? [body.task || body.followUp] : []);
    if (requested.length > 8) throw badRequest('Se pueden generar hasta 8 tareas de seguimiento por actividad');
    const tasks = [];
    if (!d.noFollowUp) {
      for (const t of requested) {
        tasks.push(await createFollowUpTask({ currentUserId }, activity, companyId, t, transaction, opportunity?.contactId));
      }
    }
    return { activity, createdOpportunity: created ? opportunity : null, tasks };
  });

  // Notificación a los usuarios asignados a las tareas creadas (excluyendo al propio autor)
  for (const t of result.tasks) {
    for (const u of t.assignees.filter((x) => x !== currentUserId)) {
      await createNotification(u, 'tarea_asignada', `Nueva tarea: ${t.task.title}`, 'tarea', t.task.id);
    }
  }

  // Mails y calendario van en segundo plano: no demoran el registro de la actividad
  if (result.tasks.length) {
    runInBackground(runReminderSweep);
    for (const t of result.tasks) runInBackground(() => syncTask(t.task.id));
  }

  // Carga y serializa la actividad final con todas sus relaciones creadas
  const full = await activityRepository.findByIdFull(result.activity.id);
  return {
    status: 201,
    payload: {
      message: 'Actividad registrada',
      data: serializeActivity(full),
      createdOpportunity: result.createdOpportunity ? { id: result.createdOpportunity.id, title: result.createdOpportunity.title } : null,
      taskId: result.tasks[0]?.task.id ?? null,
      taskIds: result.tasks.map((t) => t.task.id),
    },
  };
};

/**
 * Actualiza los campos de una actividad existente, agregando nuevos adjuntos o eliminando los indicados.
 * Permite reasignar la oportunidad siempre que la actividad no pertenezca a una orden de servicio.
 *
 * @param {number|string} id - Identificador de la actividad.
 * @param {Object} body - Datos actualizados y listas de adjuntos a agregar/remover.
 * @param {Object} auth - Contexto de autorización.
 * @returns {Promise<Object>} Actividad actualizada y serializada.
 */
export const updateActivity = async (id, body = {}, auth) => {
  const a = await load(auth, id);
  const d = activityData(body);
  const attachments = attachmentsOf(body);
  await activityRepository.runTransaction(async (transaction) => {
    // Si se modifica la oportunidad vinculada, se verifica su existencia y permisos
    const newOpp = toInt(body.opportunityId);
    if (newOpp && !Number.isNaN(newOpp) && newOpp !== a.opportunityId && !a.serviceOrderId) {
      const target = await activityRepository.findOpportunityById(newOpp, { transaction });
      if (!target) throw badRequest('La oportunidad indicada no existe');
      if (!canUseOpportunity(auth, target)) throw forbidden('Esta oportunidad está asignada a otro vendedor');
      d.opportunityId = newOpp;
    }
    // Actualiza los campos principales de la actividad
    await activityRepository.update(a, d, { transaction });
    // Inserción de nuevos adjuntos si se proveyeron
    if (attachments.length) {
      await activityRepository.bulkCreateAttachments(attachments.map((x) => ({ ...x, activityId: a.id })), transaction);
    }
    // Eliminación de adjuntos solicitados
    if (Array.isArray(body.removeAttachments) && body.removeAttachments.length) {
      await activityRepository.destroyAttachmentsByIds(a.id, body.removeAttachments.map(Number), transaction);
    }
  });
  const full = await activityRepository.findByIdFull(a.id);
  return serializeActivity(full);
};

/**
 * Elimina una actividad y desvincula/elimina sus entidades dependientes de forma transaccional.
 * @param {number|string} id - ID de la actividad a eliminar.
 * @param {Object} auth - Contexto de autorización del usuario.
 * @returns {Promise<{ message: string, id: number }>}
 */
export const removeActivity = async (id, auth) => {
  const a = await load(auth, id);
  await activityRepository.destroyWithChildren(a);
  return { message: 'Actividad eliminada', id: a.id };
};

// Contenido de un adjunto (data URL). Como las actividades son visibles para todo el equipo,
// sus adjuntos también: cualquier usuario autenticado puede verlos.
/**
 * Recupera los metadatos y el contenido binario (base64) de un archivo adjunto.
 *
 * @param {number|string} id - ID del adjunto.
 * @returns {Promise<Object>} Datos del adjunto incluyendo su contenido completo.
 */
export const getActivityAttachment = async (id) => {
  const adj = await activityRepository.findAttachmentWithContent(id);
  if (!adj) throw notFound('Adjunto');
  return { id: adj.id, type: adj.type, mimeType: adj.mimeType, fileName: adj.fileName, content: adj.content };
};
