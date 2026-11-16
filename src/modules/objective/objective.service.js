/**
 * Servicio de Lógica de Negocio: Objetivos Comerciales.
 *
 * Contiene la lógica central para la gestión de metas y objetivos asignados a los vendedores:
 * - Creación, consulta, actualización y eliminación de objetivos.
 * - Validación de períodos, solapamientos temporales y asignación de usuarios activos.
 * - Cálculo del progreso real en tiempo de ejecución según el tipo de meta:
 *   visitas, ventas facturadas, nuevos clientes prospectados, cotizaciones u órdenes de servicio.
 * - Sincronización de relaciones N:M con empresas objetivo, productos/servicios y promociones.
 * - Notificaciones automáticas al vendedor ante la asignación de metas.
 */
import { OBJECTIVE_TYPES, PERIOD_TYPES } from './objective.entity.js';
import * as objectiveRepository from './objective.repository.js';
import { badRequest, conflict, forbidden, notFound, toInt } from '../../shared/utils/http.js';
import { number, parseDate, text, oneOf } from '../../shared/utils/validation.js';
import { createNotification } from '../notification/notification.service.js';

/**
 * Normaliza y homologa el tipo de objetivo recibido desde el cliente a los valores estándar permitidos.
 * Remueve tildes/diacríticos y analiza prefijos comunes (ej. "visitas", "cotizaciones", etc.).
 *
 * @param {string} t - Cadena o identificador del tipo de objetivo.
 * @returns {string|undefined} Tipo de objetivo normalizado o undefined si el valor es vacío.
 */
export const normalizeObjectiveType = (t) => {
  if (OBJECTIVE_TYPES.includes(t)) return t;
  const n = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!n) return undefined;
  if (n.startsWith('visit')) return 'visitas';
  if (n.startsWith('cotiz')) return 'cotizaciones';
  if (n.includes('nuev') || n.includes('prospec')) return 'nuevosClientes';
  if (n.startsWith('servic')) return 'servicios';
  return 'ventas';
};

/**
 * Convierte un objeto Date a formato ISO de fecha 'YYYY-MM-DD'.
 */
const ymd = (d) => d.toISOString().slice(0, 10);

/**
 * Obtiene la fecha (Date UTC) correspondiente al lunes de una semana ISO dada de un año específico.
 *
 * @param {number} year - Año de consulta.
 * @param {number} week - Número de semana ISO (1-53).
 * @returns {Date} Objeto Date configurado en el lunes de dicha semana.
 */
const isoWeekMonday = (year, week) => {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - day + 1 + (week - 1) * 7);
  return monday;
};

/**
 * Calcula el número de semana ISO de una fecha dada en formato 'YYYY-MM-DD'.
 *
 * @param {string} date - Fecha en formato 'YYYY-MM-DD'.
 * @returns {number} Número de semana ISO en el año.
 */
const isoWeek = (date) => {
  const t = new Date(`${date}T00:00:00Z`);
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7);
};

// Rango del período: fechas explícitas, o (pantalla v1) número de semana del año en curso.
/**
 * Determina y valida el rango de fechas (inicio y fin) a partir del cuerpo de la solicitud y el tipo de período.
 *
 * @param {object} b - Datos recibidos en la petición (fechas o semana del año).
 * @param {string} periodType - Tipo de período ('semanal', 'mensual', etc.).
 * @returns {{ startDate: string, endDate: string }} Rango de fechas normalizado en formato YYYY-MM-DD.
 */
const rangeOf = (b, periodType) => {
  let startDate = parseDate(b.startDate, 'startDate');
  let endDate = parseDate(b.endDate, 'endDate');
  // Si no se proporcionó fecha de inicio pero sí semana de período (v1), se calcula a partir del lunes de dicha semana
  if (!startDate && b.weekPeriod) {
    const week = number(b.weekPeriod, 'weekPeriod', { integer: true, min: 1, max: 53 });
    const monday = isoWeekMonday(new Date().getUTCFullYear(), week);
    startDate = ymd(monday);
  }
  // Si hay fecha de inicio pero no de fin, se infiere la fecha de fin según el período
  if (startDate && !endDate) {
    const d = new Date(`${startDate}T00:00:00Z`);
    if (periodType === 'mensual') { d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); } else d.setUTCDate(d.getUTCDate() + 6);
    endDate = ymd(d);
  }
  // Validación de coherencia cronológica
  if (startDate && endDate && endDate < startDate) throw badRequest('La fecha de fin no puede ser anterior a la de inicio', { endDate: 'beforeStart' });
  return { startDate, endDate };
};

// Avance real del objetivo dentro de su período, según el tipo.
/**
 * Consulta la base de datos para calcular el progreso real acumulado por el vendedor
 * en el período del objetivo, según su tipología de meta.
 *
 * @param {object} o - Instancia o datos del objetivo.
 * @returns {Promise<number>} Valor numérico del progreso actual.
 */
const calculateProgress = async (o) => {
  if (!o.userId) return 0;
  // Conversión de fechas al huso horario local (-03:00) abarcando todo el día final
  const from = new Date(`${o.startDate}T00:00:00-03:00`);
  const to = new Date(new Date(`${o.endDate}T00:00:00-03:00`).getTime() + 86400000);
  const companyIds = (o.companies || []).map((e) => e.id);
  // Cálculo según el tipo de objetivo
  switch (o.objectiveType) {
    case 'visitas':
      // Cantidad de actividades de visita registradas
      return objectiveRepository.countVisitActivities({ userId: o.userId, from, to, companyIds });
    case 'ventas':
      // Suma del monto de ventas de actividades cerradas
      return objectiveRepository.sumSalesActivities({ userId: o.userId, from, to, companyIds });
    case 'nuevosClientes':
      // Cantidad de nuevas empresas asignadas al vendedor en el rango
      return objectiveRepository.countNewCompaniesBySeller({ userId: o.userId, from, to });
    case 'cotizaciones':
      // Cantidad de oportunidades en estado Cotizado
      return objectiveRepository.countQuotedOpportunities({ userId: o.userId, from, to, companyIds });
    case 'servicios':
      // Cantidad de órdenes de servicio completadas
      return objectiveRepository.countCompletedServiceOrders({ userId: o.userId, startDate: o.startDate, endDate: o.endDate, companyIds });
    default:
      return 0;
  }
};

/**
 * Transforma un modelo de objetivo a un objeto plano (DTO) para la respuesta de la API.
 * Calcula métricas de progreso, porcentaje de cumplimiento y estado actual ('completed', 'overdue', 'in_progress').
 *
 * @param {object} o - Instancia de Objetivo (Sequelize o plano).
 * @param {object} options - Opciones de serialización.
 * @param {boolean} options.withProgress - Si se debe calcular y adjuntar el avance real en la respuesta.
 * @returns {Promise<object>} Objeto formateado con toda la información y relaciones del objetivo.
 */
export const serializeObjective = async (o, { withProgress = true } = {}) => {
  const j = typeof o.toJSON === 'function' ? o.toJSON() : o;
  const target = j.targetAmount !== null && j.targetAmount !== undefined ? Number(j.targetAmount) : null;
  const progress = withProgress ? await calculateProgress(o) : null;
  const companies = (j.companies || []).map((e) => ({ id: e.id, legalName: e.legalName }));
  return {
    id: j.id,
    description: j.description,
    objectiveType: j.objectiveType,
    periodType: j.periodType,
    startDate: j.startDate,
    endDate: j.endDate,
    targetAmount: target,
    progress,
    percentage: target && progress !== null ? Math.min(999, Math.round((progress / target) * 100)) : null,
    userId: j.userId ?? null,
    seller: j.seller ? { idUser: j.seller.idUser, fullName: j.seller.fullName, role: j.seller.role } : null,
    companies,
    items: (j.items || []).map((i) => ({ id: i.id, name: i.name, type: i.type })),
    promotions: (j.promotions || []).map((p) => ({ id: p.id, name: p.name, color: p.color })),
    createdById: j.createdById ?? null,
    createdAt: j.createdAt,
    status: target && progress >= target ? 'completed' : j.endDate < ymd(new Date(Date.now() - 3 * 3600000)) ? 'overdue' : 'in_progress',
    // compatibilidad v1
    currentProgress: progress,
    idUser: j.userId ?? null,
    sellerId: j.userId ?? null,
    weekPeriod: j.startDate ? isoWeek(j.startDate) : null,
    clientCompanyId: companies[0]?.id ?? null,
    ClientCompany: companies[0] ? { id: companies[0].id, companyName: companies[0].legalName } : null,
  };
};

/**
 * Normaliza una lista de identificadores recibida, eliminando duplicados y filtrando enteros inválidos.
 *
 * @param {Array|any} v - Lista de IDs o de objetos con propiedad id.
 * @returns {number[]|undefined} Array de enteros únicos o undefined si no era un array.
 */
const idList = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => toInt(typeof x === 'object' ? x.id : x)).filter((x) => x && !Number.isNaN(x)))] : undefined);

/**
 * Sincroniza las relaciones N:M asociadas a un objetivo (empresas, ítems del catálogo y promociones).
 * Valida previamente la existencia en la base de datos de todas las entidades antes de persistir.
 *
 * @param {object} o - Instancia de Objetivo.
 * @param {object} b - Payload recibido en la solicitud.
 * @param {object} transaction - Transacción de base de datos activa.
 */
const saveRelations = async (o, b, transaction) => {
  const companies = idList(b.companyIds) ?? (b.clientCompanyId !== undefined ? idList(b.clientCompanyId ? [b.clientCompanyId] : []) : undefined);
  const items = idList(b.itemIds);
  const promos = idList(b.promotionIds);
  // Validación y sincronización de empresas objetivo
  if (companies) {
    if (companies.length && (await objectiveRepository.countCompaniesByIds(companies, transaction)) !== companies.length) {
      throw badRequest('Alguna empresa no existe');
    }
    await objectiveRepository.setCompanies(o, companies, transaction);
  }
  // Validación y sincronización de productos/servicios del catálogo
  if (items) {
    if (items.length && (await objectiveRepository.countCatalogItemsByIds(items, transaction)) !== items.length) {
      throw badRequest('Algún producto o servicio no existe');
    }
    await objectiveRepository.setItems(o, items, transaction);
  }
  // Validación y sincronización de promociones
  if (promos) {
    if (promos.length && (await objectiveRepository.countPromotionsByIds(promos, transaction)) !== promos.length) {
      throw badRequest('Alguna promoción no existe');
    }
    await objectiveRepository.setPromotions(o, promos, transaction);
  }
};

/**
 * Extrae y valida los datos propios del objetivo a partir del payload recibido.
 *
 * @param {object} b - Cuerpo de la solicitud.
 * @returns {object} Objeto con las propiedades validadas listas para el modelo.
 */
const objectiveData = (b) => {
  const d = {};
  if (b.description !== undefined) d.description = text(b.description, 'description', 150);
  if (b.objectiveType !== undefined) d.objectiveType = oneOf(normalizeObjectiveType(b.objectiveType), OBJECTIVE_TYPES, 'objectiveType');
  if (b.periodType !== undefined) d.periodType = oneOf(b.periodType, PERIOD_TYPES, 'periodType');
  if (b.targetAmount !== undefined) d.targetAmount = number(b.targetAmount, 'targetAmount', { min: 0 });
  return d;
};

/**
 * Obtiene el listado de objetivos aplicando filtros por vendedor y vigencia.
 * Si el usuario no es admin, solo puede visualizar sus propios objetivos.
 *
 * @param {object} query - Parámetros de consulta en URL (userId, active).
 * @param {object} context - Contexto de autenticación ({ admin, currentUserId }).
 * @returns {Promise<Array>} Lista de objetivos serializados con sus avances.
 */
export const listObjectives = async (query = {}, { admin, currentUserId }) => {
  const requested = query.userId;
  const userId = !admin ? currentUserId : (requested ? String(requested) : undefined);
  const activeDate = query.active === '1' ? ymd(new Date(Date.now() - 3 * 3600000)) : undefined;
  const objectives = await objectiveRepository.findAll({ userId, activeDate });
  return Promise.all(objectives.map((o) => serializeObjective(o)));
};

/**
 * Obtiene el detalle de un objetivo específico por su ID.
 * Controla que un vendedor no administrador no pueda acceder a objetivos de otros vendedores.
 *
 * @param {number|string} id - Identificador del objetivo.
 * @param {object} context - Contexto de autenticación ({ admin, currentUserId }).
 * @returns {Promise<object>} Objetivo serializado.
 */
export const getObjective = async (id, { admin, currentUserId }) => {
  const o = await objectiveRepository.findByIdFull(id);
  if (!o) throw notFound('Objetivo');
  if (!admin && o.userId !== currentUserId) throw forbidden('Este objetivo es de otro vendedor');
  return serializeObjective(o);
};

// CUU02 — Asignar un objetivo a un vendedor (solo administración).
/**
 * Crea y asigna un nuevo objetivo comercial a un vendedor (CUU02).
 * Valida período, meta numérica, vendedor existente y activo, y detecta solapamientos
 * con otros objetivos del mismo tipo para el vendedor en las mismas fechas.
 *
 * @param {object} body - Datos del nuevo objetivo.
 * @param {object} context - Contexto del usuario ({ currentUserId }).
 * @returns {Promise<object>} Objetivo creado y serializado.
 */
export const createObjective = async (body = {}, { currentUserId }) => {
  const d = objectiveData(body);
  d.objectiveType = d.objectiveType || 'ventas';
  d.periodType = d.periodType || 'semanal';
  const { startDate, endDate } = rangeOf(body, d.periodType);
  if (!startDate) throw badRequest('Indicá el período del objetivo (fecha de inicio)', { startDate: 'required' });
  if (!d.targetAmount) throw badRequest('La meta debe ser mayor a cero', { targetAmount: 'required' });
  // Identificación y validación del vendedor asignado
  const userId = String(body.userId ?? body.idUser ?? body.sellerId ?? '');
  const seller = userId ? await objectiveRepository.findUserById(userId) : null;
  if (!seller) throw badRequest('Elegí un vendedor existente para asignar el objetivo', { userId: 'missing' });
  if (seller.accountStatus !== 'Activo') throw badRequest('El vendedor elegido está inactivo', { userId: 'inactive' });
  // Verificación de solapamiento de fechas con otros objetivos del mismo tipo
  const overlap = await objectiveRepository.findOverlapping(seller.idUser, d.objectiveType, startDate, endDate);
  if (overlap && !body.force) {
    throw conflict(`${seller.fullName} ya tiene un objetivo de ${d.objectiveType} entre ${overlap.startDate} y ${overlap.endDate}. ¿Querés crearlo igual?`, {
      existing: { id: overlap.id, description: overlap.description, startDate: overlap.startDate, endDate: overlap.endDate },
    });
  }
  // Creación atómica del objetivo y sus tablas intermedias dentro de una transacción
  const o = await objectiveRepository.runTransaction(async (transaction) => {
    const obj = await objectiveRepository.create(
      { ...d, description: d.description || `Objetivo de ${d.objectiveType}`, startDate, endDate, userId: seller.idUser, createdById: currentUserId },
      { transaction }
    );
    await saveRelations(obj, body, transaction);
    return obj;
  });
  // Creación de notificación para alertar al vendedor sobre la nueva meta asignada
  await createNotification(seller.idUser, 'objetivo', `Nuevo objetivo: ${o.description} (${startDate} a ${endDate})`, 'objetivo', o.id);
  const full = await objectiveRepository.findByIdFull(o.id);
  return serializeObjective(full);
};

/**
 * Actualiza los datos y relaciones de un objetivo existente.
 * Valida la existencia del objetivo, reajusta fechas o vendedor si cambiaron,
 * y verifica posibles solapamientos temporales.
 *
 * @param {number|string} id - Identificador del objetivo a modificar.
 * @param {object} body - Datos a actualizar.
 * @returns {Promise<object>} Objetivo actualizado y serializado.
 */
export const updateObjective = async (id, body = {}) => {
  const o = await objectiveRepository.findById(id);
  if (!o) throw notFound('Objetivo');
  const d = objectiveData(body);
  // Recálculo del rango de fechas si se enviaron fechas o período
  if (body.startDate !== undefined || body.endDate !== undefined || body.weekPeriod !== undefined) {
    Object.assign(d, rangeOf({ startDate: body.startDate ?? o.startDate, endDate: body.endDate ?? (body.startDate ? undefined : o.endDate), weekPeriod: body.weekPeriod }, d.periodType || o.periodType));
  }
  // Reasignación y validación del vendedor si fue modificado
  if (body.userId !== undefined || body.idUser !== undefined || body.sellerId !== undefined) {
    const u = await objectiveRepository.findUserById(String(body.userId ?? body.idUser ?? body.sellerId));
    if (!u) throw badRequest('Elegí un vendedor existente');
    d.userId = u.idUser;
  }
  // Control de solapamientos con otros objetivos del vendedor
  const overlap = await objectiveRepository.findOverlapping(d.userId || o.userId, d.objectiveType || o.objectiveType, d.startDate || o.startDate, d.endDate || o.endDate, o.id);
  if (overlap && !body.force) {
    throw conflict(`Ya hay un objetivo del mismo tipo entre ${overlap.startDate} y ${overlap.endDate}. ¿Guardar igual?`, {
      existing: { id: overlap.id, description: overlap.description },
    });
  }
  // Actualización persistente dentro de transacción
  await objectiveRepository.runTransaction(async (transaction) => {
    await objectiveRepository.update(o, d, { transaction });
    await saveRelations(o, body, transaction);
  });
  const full = await objectiveRepository.findByIdFull(o.id);
  return serializeObjective(full);
};

/**
 * Elimina un objetivo de la base de datos junto con sus asociaciones en tablas intermedias.
 *
 * @param {number|string} id - Identificador del objetivo a eliminar.
 * @returns {Promise<{ message: string }>} Mensaje de confirmación.
 */
export const removeObjective = async (id) => {
  const o = await objectiveRepository.findById(id);
  if (!o) throw notFound('Objetivo');
  await objectiveRepository.destroyWithRelations(o);
  return { message: 'Objetivo eliminado' };
};
