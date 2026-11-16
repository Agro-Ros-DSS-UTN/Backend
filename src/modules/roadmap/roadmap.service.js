/**
 * @file roadmap.service.js
 * @description Capa de lógica de negocio y servicios para la gestión de hojas de ruta (Roadmaps) y paradas.
 * Contiene las reglas de negocio para la creación, consulta, actualización, ciclo de vida (inicio y fin),
 * validaciones estrictas de datos, control de acceso basado en roles y propiedad, serialización de DTOs
 * y despacho de notificaciones.
 */

import { ROADMAP_STATUSES } from './roadmap.entity.js';
import { STOP_STATUSES } from './roadmapStop.entity.js';
import * as roadmapRepository from './roadmap.repository.js';
import { badRequest, forbidden, notFound, toInt } from '../../shared/utils/http.js';
import { number, parseDate, text, oneOf, urlHttp } from '../../shared/utils/validation.js';
import { createNotification } from '../notification/notification.service.js';

/**
 * Convierte un valor a numérico o retorna null si es nulo o indefinido.
 * 
 * @param {any} v - Valor de entrada.
 * @returns {number|null} Número resultante o null.
 */
const num = (v) => (v !== null && v !== undefined ? Number(v) : null);

/**
 * Serializa y normaliza una parada de hoja de ruta a un objeto plano (DTO) para la respuesta de la API.
 * Resuelve la geolocalización en cascada (parada -> empresa -> localidad), extrae el contacto principal
 * y provee compatibilidad con la versión anterior (v1) de la API.
 * 
 * @param {Object} p - Instancia o registro de la parada a serializar.
 * @returns {Object} Objeto serializado con la información de la parada.
 */
export const serializeStop = (p) => {
  const j = typeof p.toJSON === 'function' ? p.toJSON() : p;
  // Sin coordenadas propias: se usan las de la empresa o, si no, las del centro de su localidad
  // (estas últimas se marcan como aproximadas para que el mapa no las muestre como el lugar real).
  const pair = (o) => (num(o?.latitude) !== null && num(o?.longitude) !== null ? [num(o.latitude), num(o.longitude)] : null);
  const own = pair(j);
  const fromCompany = own ? null : pair(j.company);
  const fromLocality = own || fromCompany ? null : pair(j.company?.locality);
  const [lat, lon] = own ?? fromCompany ?? fromLocality ?? [null, null];
  const locationSource = own ? 'parada' : fromCompany ? 'empresa' : fromLocality ? 'localidad' : null;
  // Contacto principal de la empresa (o el primero con teléfono).
  const contacts = Array.isArray(j.company?.contacts) ? j.company.contacts : [];
  const withPhone = contacts.filter((c) => c.phones?.length);
  const mainContact = withPhone.find((c) => c.isPrimary) || withPhone[0] || contacts.find((c) => c.isPrimary) || contacts[0] || null;
  return {
    id: j.id,
    roadmapId: j.roadmapId,
    order: j.sortOrder,
    companyId: j.companyId ?? null,
    company: j.company?.legalName ?? null,
    placeName: j.placeName,
    address: j.address ?? j.company?.address ?? null,
    locality: j.company?.locality?.name ?? null,
    contactName: mainContact?.fullName ?? null,
    contactPhone: mainContact?.phones?.[0]?.number ?? null,
    latitude: lat,
    longitude: lon,
    approximateCoordinates: locationSource === 'localidad',
    locationSource,
    status: j.status,
    estimatedTime: j.estimatedTime ?? null,
    notes: j.notes ?? null,
    url: j.url ?? null,
    source: j.source,
    activity: j.activity ?? null,
    // compatibilidad con las pantallas que usan la forma v1
    clientCompanyId: j.companyId ?? null,
    stopStatus: j.status,
  };
};

/**
 * Serializa y normaliza una hoja de ruta completa a un objeto plano (DTO) para la respuesta de la API.
 * Mapea las paradas internas, usuarios asignados/creadores y provee compatibilidad con la versión v1.
 * 
 * @param {Object} h - Instancia o registro de la hoja de ruta a serializar.
 * @returns {Object|null} Objeto serializado de la hoja de ruta o null si la entrada es nula.
 */
export const serializeRoadmap = (h) => {
  if (!h) return null;
  const j = typeof h.toJSON === 'function' ? h.toJSON() : h;
  const stops = (j.stops || []).map(serializeStop);
  return {
    id: j.id,
    name: j.name ?? null,
    description: j.description ?? null,
    date: j.date,
    plannedStartTime: j.plannedStartTime ?? null,
    plannedEndDate: j.plannedEndDate ?? null,
    plannedEndTime: j.plannedEndTime ?? null,
    status: j.status,
    userId: j.userId ?? null,
    assigned: j.assigned ? { idUser: j.assigned.idUser, fullName: j.assigned.fullName, role: j.assigned.role } : null,
    createdById: j.createdById ?? null,
    createdBy: j.createdBy ? { idUser: j.createdBy.idUser, fullName: j.createdBy.fullName } : null,
    estimatedDistanceKm: j.estimatedDistanceKm ?? 0,
    notes: j.notes ?? null,
    actualStartAt: j.actualStartAt ?? null,
    actualEndAt: j.actualEndAt ?? null,
    createdAt: j.createdAt,
    stops,
    // compatibilidad v1
    zoneName: j.name ?? null,
    roadmapDate: j.date,
    roadmapTime: j.plannedStartTime ?? null,
    proposedEndDate: j.plannedEndDate ?? null,
    proposedEndTime: j.plannedEndTime ?? null,
    assignedUserId: j.userId ?? null,
    actualStartDateTime: j.actualStartAt ?? null,
    actualEndDateTime: j.actualEndAt ?? null,
  };
};

/**
 * Valida y normaliza una cadena de texto horaria en formato de 24 horas (HH:MM).
 * 
 * @param {string} v - Valor horario recibido.
 * @param {string} field - Nombre del campo a validar (para mensajes de error).
 * @returns {string|null|undefined} Cadena en formato HH:MM, null si está vacío, o undefined si no fue provisto.
 * @throws {badRequest} Si el formato no coincide con HH:MM.
 */
const time = (v, field) => {
  if (v === undefined) return undefined;
  if (!v) return null;
  if (!/^\d{1,2}:\d{2}$/.test(String(v))) throw badRequest(`${field} debe tener el formato HH:MM`, { [field]: 'format' });
  return String(v);
};

/**
 * Limpia, valida y normaliza los datos de una parada planificada individual.
 * 
 * @param {Object} s - Datos sin procesar de la parada recibida en la petición.
 * @param {number} i - Índice de la parada dentro del arreglo (base 0).
 * @returns {Object} Objeto limpio con los atributos normalizados para la parada.
 */
const stopData = (s, i) => {
  const companyId = toInt(s.companyId ?? s.clientCompanyId);
  return {
    // Número de orden de la parada: debe ser un entero >= 1; si no se provee se usa el índice + 1
    sortOrder: number(s.order, `stops[${i}].order`, { integer: true, min: 1 }) || i + 1,
    // ID de la empresa vinculada si es válido
    companyId: companyId && !Number.isNaN(companyId) ? companyId : null,
    // Nombre o etiqueta del lugar de visita (máx 200 caracteres)
    placeName: text(s.placeName, `stops[${i}].placeName`, 200) || `Parada #${i + 1}`,
    // Dirección física del lugar
    address: text(s.address, `stops[${i}].address`, 255) ?? null,
    // Coordenadas geográficas con validación de rangos válidos de latitud y longitud
    latitude: number(s.latitude, `stops[${i}].latitude`, { min: -90, max: 90 }),
    longitude: number(s.longitude, `stops[${i}].longitude`, { min: -180, max: 180 }),
    // Estado inicial de la parada (por defecto 'pendiente')
    status: oneOf(s.status ?? s.stopStatus ?? 'pendiente', STOP_STATUSES, `stops[${i}].status`),
    // Horario estimado de la parada
    estimatedTime: text(s.estimatedTime, `stops[${i}].estimatedTime`, 50) ?? null,
    // Observaciones o notas de la visita
    notes: text(s.notes, `stops[${i}].notes`, 2000) ?? null,
    // Enlace o URL externa opcional
    url: urlHttp(s.url, `stops[${i}].url`) ?? null,
    // Origen de la parada: 'planificada' ya que se crea como parte de la planificación inicial
    source: 'planificada',
  };
};

/**
 * Extrae y valida los datos pertenecientes a la entidad Hoja de Ruta a partir del cuerpo de la solicitud.
 * 
 * @param {Object} b - Cuerpo de la solicitud con los campos de la hoja de ruta.
 * @returns {Object} Objeto con las propiedades validadas y listas para persistir.
 */
const roadmapData = (b) => {
  const d = {};
  const set = (k, v) => { if (v !== undefined) d[k] = v; };
  set('name', text(b.name ?? b.zoneName, 'name', 150));
  set('description', text(b.description, 'description', 200));
  set('date', b.date !== undefined || b.roadmapDate !== undefined ? parseDate(b.date ?? b.roadmapDate, 'date') : undefined);
  set('plannedStartTime', time(b.plannedStartTime ?? b.roadmapTime, 'plannedStartTime'));
  set('plannedEndDate', b.plannedEndDate !== undefined || b.proposedEndDate !== undefined ? parseDate(b.plannedEndDate ?? b.proposedEndDate, 'plannedEndDate') : undefined);
  set('plannedEndTime', time(b.plannedEndTime ?? b.proposedEndTime, 'plannedEndTime'));
  set('estimatedDistanceKm', b.estimatedDistanceKm !== undefined ? number(b.estimatedDistanceKm, 'estimatedDistanceKm', { min: 0 }) || 0 : undefined);
  set('notes', text(b.notes, 'notes', 5000));
  return d;
};

/**
 * Evalúa si el usuario autenticado tiene permisos para operar sobre una hoja de ruta específica.
 * Un usuario tiene permiso si es administrador o si es el usuario asignado a la ruta.
 * 
 * @param {Object} auth - Contexto de autenticación.
 * @param {boolean} auth.admin - Indica si el usuario es administrador.
 * @param {string} auth.currentUserId - ID del usuario actual.
 * @param {Object} h - Instancia de la hoja de ruta.
 * @returns {boolean} True si puede operar, false en caso contrario.
 */
const canOperate = ({ admin, currentUserId }, h) => admin || h.userId === currentUserId;

/**
 * Carga una hoja de ruta completa con todas sus relaciones desde el repositorio y verifica
 * tanto su existencia como los permisos de acceso del usuario solicitante.
 * 
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @param {number|string} id - ID de la hoja de ruta a cargar.
 * @returns {Promise<Object>} Instancia de la hoja de ruta encontrada.
 * @throws {notFound} Si la hoja de ruta no existe.
 * @throws {forbidden} Si el usuario no tiene permisos para acceder a esta ruta.
 */
const load = async (auth, id) => {
  const h = await roadmapRepository.findByIdFull(id);
  if (!h) throw notFound('Hoja de ruta');
  if (!canOperate(auth, h)) throw forbidden('Esta hoja de ruta está asignada a otro usuario');
  return h;
};

/**
 * Consulta y lista las hojas de ruta según los criterios de filtrado y permisos del usuario.
 * Los usuarios no administradores solo pueden consultar sus propias rutas.
 * 
 * @param {Object} [query={}] - Parámetros de consulta (userId, status, page, limit).
 * @param {Object} auth - Contexto de autenticación del usuario actual.
 * @returns {Promise<Array<Object>>} Lista de hojas de ruta serializadas.
 * @throws {forbidden} Si un usuario no administrador intenta ver rutas ajenas.
 */
export const listRoadmaps = async (query = {}, { admin, currentUserId }) => {
  const requested = query.userId;
  let userId;
  // Regla de seguridad: Si no es administrador, restringe forzosamente la consulta a sus propias rutas
  if (!admin) {
    if (requested && String(requested) !== currentUserId) throw forbidden('Solo podés ver tus hojas de ruta');
    userId = currentUserId;
  } else if (requested) {
    userId = String(requested);
  }
  // Valida el filtro de estado si fue enviado
  const status = query.status ? oneOf(String(query.status), ROADMAP_STATUSES, 'status') : undefined;
  // Consulta el repositorio con los filtros y paginación correspondientes
  const roadmaps = await roadmapRepository.findAll({
    userId,
    status,
    page: query.page,
    limit: query.limit,
  });
  // Retorna todas las hojas de ruta en formato DTO serializado
  return roadmaps.map(serializeRoadmap);
};

/**
 * Obtiene los detalles de una hoja de ruta específica por su identificador.
 * 
 * @param {number|string} id - ID de la hoja de ruta.
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Hoja de ruta serializada.
 */
export const getRoadmap = async (id, auth) => serializeRoadmap(await load(auth, id));

/**
 * Crea una nueva hoja de ruta junto con sus paradas planificadas.
 * Realiza la validación de usuario asignado, límite de paradas, existencia de empresas
 * asociadas en una transacción de base de datos y envía notificación al usuario asignado.
 * 
 * @param {Object} [body={}] - Datos de la hoja de ruta y paradas a crear.
 * @param {Object} auth - Contexto de autenticación del creador.
 * @returns {Promise<Object>} Hoja de ruta creada y serializada.
 * @throws {badRequest} Si la fecha falta, el usuario asignado no existe, excede 60 paradas o alguna empresa no existe.
 * @throws {forbidden} Si un usuario no administrador intenta asignar la ruta a otra persona.
 */
export const createRoadmap = async (body = {}, { admin, currentUserId }) => {
  // Extrae y valida los datos principales de la ruta
  const d = roadmapData(body);
  if (!d.date) throw badRequest('La fecha de la ruta es obligatoria', { date: 'required' });
  
  // Determina el usuario asignado a la ruta
  let userId = String(body.userId ?? body.assignedUserId ?? body.sellerId ?? currentUserId);
  // Solo administradores pueden asignar rutas a otros vendedores
  if (!admin && userId !== currentUserId) throw forbidden('Solo la administración puede asignar hojas de ruta a otros usuarios');
  
  // Verifica la existencia en base de datos del usuario asignado
  const assigned = await roadmapRepository.findUserById(userId);
  if (!assigned) throw badRequest('No se encontró el usuario asignado', { userId: 'missing' });
  userId = assigned.idUser;

  // Normaliza y valida el arreglo de paradas
  const stops = Array.isArray(body.stops) ? body.stops.map(stopData) : [];
  if (stops.length > 60) throw badRequest('Una hoja de ruta admite hasta 60 paradas');

  // Ejecuta la creación atómica dentro de una transacción de base de datos
  const h = await roadmapRepository.runTransaction(async (transaction) => {
    // Valida que todas las empresas indicadas en las paradas existan
    const ids = [...new Set(stops.map((p) => p.companyId).filter(Boolean))];
    if (ids.length && (await roadmapRepository.countCompaniesByIds(ids, transaction)) !== ids.length) {
      throw badRequest('Alguna empresa de las paradas no existe');
    }
    // Crea el registro de la hoja de ruta con estado inicial 'planificada'
    const roadmap = await roadmapRepository.create(
      { ...d, name: d.name || 'Recorrido', userId, createdById: currentUserId, status: 'planificada' },
      { transaction }
    );
    // Inserta en lote las paradas asociadas a la nueva hoja de ruta
    if (stops.length) {
      await roadmapRepository.bulkCreateStops(stops.map((p) => ({ ...p, roadmapId: roadmap.id })), transaction);
    }
    return roadmap;
  });

  // Si fue asignada a otro usuario, le genera una notificación del sistema
  if (userId !== currentUserId) {
    await createNotification(userId, 'hoja_ruta', `Nueva hoja de ruta para el ${d.date}: ${h.name}`, 'hoja_ruta', h.id);
  }

  // Retorna la hoja de ruta completa recién creada
  return serializeRoadmap(await roadmapRepository.findByIdFull(h.id));
};

/**
 * Actualiza los datos generales de una hoja de ruta y reemplaza sus paradas si está planificada.
 * 
 * @param {number|string} id - ID de la hoja de ruta a modificar.
 * @param {Object} [body={}] - Datos a actualizar (datos generales y/o nuevo arreglo de paradas).
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Hoja de ruta actualizada y serializada.
 * @throws {badRequest} Si la hoja de ruta ya está finalizada o el usuario a reasignar no existe.
 * @throws {forbidden} Si un usuario no admin intenta reasignar la ruta.
 */
export const updateRoadmap = async (id, body = {}, auth) => {
  const h = await load(auth, id);
  // No se permite modificar hojas de ruta que ya concluyeron
  if (h.status === 'finalizada') throw badRequest('La hoja de ruta ya fue finalizada');
  const d = roadmapData(body);

  // Reasignación de usuario: restringido únicamente al rol administrador
  if (body.userId !== undefined || body.assignedUserId !== undefined) {
    if (!auth.admin) throw forbidden('Solo la administración puede reasignar hojas de ruta');
    const u = await roadmapRepository.findUserById(String(body.userId ?? body.assignedUserId));
    if (!u) throw badRequest('No se encontró el usuario asignado');
    d.userId = u.idUser;
  }

  // Actualiza la hoja de ruta y opcionalmente reemplaza las paradas en una sola transacción
  await roadmapRepository.runTransaction(async (transaction) => {
    await roadmapRepository.update(h, d, { transaction });
    // Solo se permite reemplazar paradas en bloque si la ruta aún está en estado 'planificada'
    if (Array.isArray(body.stops) && h.status === 'planificada') {
      await roadmapRepository.replaceStops(h.id, body.stops.map(stopData), transaction);
    }
  });

  return serializeRoadmap(await roadmapRepository.findByIdFull(h.id));
};

/**
 * Actualiza el estado y/o las notas de una parada individual dentro de una hoja de ruta.
 * 
 * @param {number|string} id - ID de la parada a actualizar.
 * @param {Object} [body={}] - Datos con el nuevo estado o notas.
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Parada actualizada y serializada.
 * @throws {notFound} Si la parada no existe.
 * @throws {forbidden} Si la parada pertenece a la ruta de otro usuario.
 */
export const updateRoadmapStop = async (id, body = {}, auth) => {
  // Busca la parada junto con los datos de su hoja de ruta
  const p = await roadmapRepository.findStopWithRoadmap(id);
  if (!p) throw notFound('Parada');
  // Verifica que el usuario tenga permiso para operar sobre esta ruta
  if (!canOperate(auth, p.roadmap)) throw forbidden('Esta parada pertenece a la hoja de ruta de otro usuario');

  // Recolecta los cambios a aplicar
  const changes = {};
  if (body.status !== undefined || body.stopStatus !== undefined) {
    changes.status = oneOf(body.status ?? body.stopStatus, STOP_STATUSES, 'status');
  }
  if (body.notes !== undefined) changes.notes = text(body.notes, 'notes', 2000);

  // Aplica la actualización sobre la parada
  await roadmapRepository.updateStop(p, changes);
  return serializeStop(p);
};

/**
 * Inicia una hoja de ruta cambiando su estado a 'en_curso' y fijando el inicio temporal real.
 * 
 * @param {number|string} id - ID de la hoja de ruta a iniciar.
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Hoja de ruta iniciada y serializada.
 * @throws {badRequest} Si la hoja de ruta ya se encontraba finalizada.
 */
export const startRoadmap = async (id, auth) => {
  const h = await load(auth, id);
  if (h.status === 'finalizada') throw badRequest('Esta hoja de ruta ya fue finalizada');
  // Actualiza estado a en_curso y establece actualStartAt con la fecha/hora actual si no tenía una previa
  await roadmapRepository.update(h, { status: 'en_curso', actualStartAt: h.actualStartAt || new Date() });
  return serializeRoadmap(h);
};

/**
 * Marca una hoja de ruta como finalizada y registra la fecha/hora real de finalización.
 * 
 * @param {number|string} id - ID de la hoja de ruta a finalizar.
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Hoja de ruta finalizada y serializada.
 * @throws {badRequest} Si la hoja de ruta ya se encontraba finalizada.
 */
export const completeRoadmap = async (id, auth) => {
  const h = await load(auth, id);
  if (h.status === 'finalizada') throw badRequest('Esta hoja de ruta ya fue finalizada');
  // Actualiza estado a finalizada y registra la marca temporal de finalización
  await roadmapRepository.update(h, { status: 'finalizada', actualEndAt: new Date() });
  return serializeRoadmap(h);
};

// Parada no planificada, agregada en el camino (texto libre + enlace http(s) opcional).
/**
 * Agrega una parada no planificada (ad-hoc) sobre la marcha a una hoja de ruta.
 * 
 * @param {number|string} id - ID de la hoja de ruta a la que se sumará la parada.
 * @param {Object} [body={}] - Datos de la parada (text/placeName, companyId opcional, coordenadas, notas, url).
 * @param {Object} auth - Contexto de autenticación del usuario.
 * @returns {Promise<Object>} Parada creada y serializada.
 * @throws {badRequest} Si la ruta está finalizada, no tiene descripción o la empresa indicada no existe.
 */
export const addRoadmapStop = async (id, body = {}, auth) => {
  const h = await load(auth, id);
  if (h.status === 'finalizada') throw badRequest('La hoja de ruta ya fue finalizada');

  // Valida que se haya especificado el nombre o motivo de la visita
  const placeName = text(body.text ?? body.placeName, 'text', 200);
  if (!placeName) throw badRequest('Ingresá una descripción para la parada', { text: 'required' });

  // Si se vinculó una empresa, valida su existencia previa
  const companyId = toInt(body.companyId);
  if (companyId && !(await roadmapRepository.findCompanyById(companyId))) {
    throw badRequest('La empresa indicada no existe');
  }

  // Calcula el próximo número de orden para ubicarla al final del recorrido
  const last = (h.stops || []).reduce((m, p) => Math.max(m, p.sortOrder || 0), 0);

  // Crea la parada ad-hoc directamente como completada
  const p = await roadmapRepository.createStop({
    roadmapId: h.id,
    sortOrder: last + 1,
    placeName,
    companyId: companyId || null,
    url: urlHttp(body.url, 'url') ?? null,
    notes: text(body.notes, 'notes', 2000) ?? null,
    latitude: number(body.latitude, 'latitude', { min: -90, max: 90 }),
    longitude: number(body.longitude, 'longitude', { min: -180, max: 180 }),
    status: 'completada',
    source: 'adhoc',
  });
  return serializeStop(p);
};

/**
 * Elimina una hoja de ruta y sus paradas asociadas.
 * Solo puede ser realizada por un administrador o por el usuario que creó originalmente la ruta.
 * 
 * @param {number|string} id - ID de la hoja de ruta a eliminar.
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @returns {Promise<{ message: string, id: number }>} Mensaje de confirmación y el ID de la ruta eliminada.
 * @throws {notFound} Si la hoja de ruta no existe.
 * @throws {forbidden} Si el usuario no es admin ni el creador de la ruta.
 */
export const removeRoadmap = async (id, { admin, currentUserId }) => {
  const h = await roadmapRepository.findById(id);
  if (!h) throw notFound('Hoja de ruta');
  // Verificación de propiedad o privilegios de administrador
  if (!admin && h.createdById !== currentUserId) {
    throw forbidden('Solo la administración o quien creó la hoja de ruta pueden eliminarla');
  }
  // Elimina la ruta y sus paradas en cascada segura
  await roadmapRepository.destroyWithStops(h);
  return { message: 'Hoja de ruta eliminada', id: h.id };
};

