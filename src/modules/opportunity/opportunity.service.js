/**
 * Propósito general del módulo:
 * Capa de servicio y lógica de negocio para la gestión de Oportunidades Comerciales (deals).
 *
 * Responsabilidades principales:
 * - Normalización y validación de los datos de entrada (incluyendo compatibilidad con la v1 del sistema).
 * - Control de reglas de negocio y autorización de acceso/visibilidad (vendedor asignado vs. administrador).
 * - Verificación de integridad referencial contra empresas clientes, contactos y usuarios responsables.
 * - Gestión transaccional de productos/servicios cotizados asociados a la oportunidad (tabla intermedia).
 * - Operaciones del ciclo de vida comercial: listado con filtros avanzados, consulta detallada, creación directa
 *   o en línea (desde actividades), edición con auditoría de cambios, baja lógica (soft delete) con restricciones
 *   y restauración de registros eliminados.
 */

import { OPEN_STATUSES, OPPORTUNITY_STATUSES } from './opportunity.entity.js';
import * as opportunityRepository from './opportunity.repository.js';
import { badRequest, forbidden, notFound, pick, toInt } from '../../shared/utils/http.js';
import { number, parseDate, required, text, oneOf } from '../../shared/utils/validation.js';

// Re-exporta la configuración de inclusión de modelos para consultas con Sequelize
export { includeOpportunity } from './opportunity.repository.js';

// Estados v1 que todavía puede mandar alguna pantalla vieja (valores, no nombres).
// Diccionario de equivalencias para mantener retrocompatibilidad con interfaces anteriores
const V1_STATUS = {
  Lead: 'Prospecto', Prospecto: 'Prospecto', 'Negociación': 'Cotizado', Negociacion: 'Cotizado',
  Activo: 'Ganada', Inactivo: 'Perdida', Perdido: 'Perdida', Ganado: 'Ganada',
};

/**
 * Normaliza el estado recibido a los valores canónicos actuales.
 * Si el valor ya es oficial se mantiene; si proviene de la v1 se mapea según V1_STATUS.
 *
 * @param {string|null|undefined} e - Estado a normalizar.
 * @returns {string|null|undefined} Estado normalizado o el valor original si está vacío/desconocido.
 */
const normalizeStatus = (e) => (e === undefined || e === null || e === '' ? e : (OPPORTUNITY_STATUSES.includes(e) ? e : V1_STATUS[e] || e));

/**
 * Serializa una oportunidad comercial a un formato JSON limpio y estandarizado para la API.
 * Realiza conversiones numéricas, calcula indicadores calculados (ej. si está abierta),
 * formatea relaciones y expone alias de retrocompatibilidad con la versión 1.
 *
 * @param {object|null} o - Instancia de Sequelize o plano de la oportunidad.
 * @returns {object|null} Objeto serializado para la respuesta HTTP.
 */
export const serializeOpportunity = (o) => {
  if (!o) return null;
  // Convierte la instancia de Sequelize a un objeto JavaScript plano si corresponde
  const j = typeof o.toJSON === 'function' ? o.toJSON() : o;
  // Función auxiliar interna para convertir de forma segura valores a Number o null
  const num = (v) => (v !== null && v !== undefined ? Number(v) : null);
  return {
    id: j.id,
    title: j.title,
    status: j.status,
    open: OPEN_STATUSES.includes(j.status), // Determina si la oportunidad se encuentra en un estado activo/abierto
    potential: j.potential ?? null,
    potentialVolume: num(j.potentialVolume),
    billedVolume: num(j.billedVolume),
    startDate: j.startDate,
    expectedCloseDate: j.expectedCloseDate ?? null,
    lastActivityAt: j.lastActivityAt ?? null,
    daysWithoutContact: j.daysWithoutContact ?? null,
    lossReason: j.lossReason ?? null,
    companyId: j.companyId ?? null,
    company: j.company?.legalName ?? null,
    userId: j.userId ?? null,
    createdById: j.createdById ?? null,
    owner: j.owner ? { idUser: j.owner.idUser, fullName: j.owner.fullName } : null,
    contactId: j.contactId ?? null,
    contact: j.contact ? { id: j.contact.id, fullName: j.contact.fullName } : null,
    // Formatea los ítems del catálogo vinculados a la oportunidad con su respectiva cantidad
    items: Array.isArray(j.items) ? j.items.map((i) => ({ id: i.id, name: i.name, type: i.type, quantity: i.OpportunityItem?.quantity !== undefined ? num(i.OpportunityItem.quantity) : null })) : undefined,
    activities: j.activities,
    activityCount: j.activityCount !== undefined ? Number(j.activityCount) : undefined,
    deletedAt: j.deletedAt ?? null,
    // compatibilidad v1 (alias utilizados por clientes o reportes legados)
    dealName: j.title,
    customerPotential: j.potential ?? null,
    closeDate: j.expectedCloseDate ?? null,
    clientCompanyId: j.companyId ?? null,
    ClientCompany: j.company ? { id: j.company.id, companyName: j.company.legalName } : null,
    ownerId: j.userId ?? null,
    ownerName: j.owner?.fullName ?? null,
    contactName: j.contact?.fullName ?? null,
  };
};

/**
 * Sanitiza, filtra y valida los datos recibidos en el cuerpo (body) de la petición
 * para la creación o actualización de una oportunidad. Mapea campos antiguos de v1
 * y aplica restricciones de tipo, rango y longitud.
 *
 * @param {object} b - Cuerpo de la petición con datos de la oportunidad.
 * @returns {object} Objeto con las propiedades normalizadas y validadas.
 */
const opportunityData = (b) => {
  // Mapeo inicial extrayendo campos válidos y resolviendo alias de versiones anteriores
  const d = pick({
    ...b,
    title: b.title ?? b.dealName,
    potential: b.potential ?? b.customerPotential,
    expectedCloseDate: b.expectedCloseDate !== undefined ? b.expectedCloseDate : b.closeDate,
    companyId: b.companyId !== undefined ? b.companyId : b.clientCompanyId,
    userId: b.userId !== undefined ? b.userId : b.ownerId,
    status: normalizeStatus(b.status),
  }, ['title', 'status', 'potential', 'potentialVolume', 'billedVolume', 'expectedCloseDate', 'lossReason', 'companyId', 'userId', 'contactId']);

  // Validaciones y conversiones de tipo campo por campo
  if (d.title !== undefined) d.title = text(d.title, 'title', 200);
  if (d.status !== undefined) d.status = oneOf(d.status, OPPORTUNITY_STATUSES, 'status');
  if (d.potential !== undefined) d.potential = text(d.potential, 'potential', 50);
  if (d.potentialVolume !== undefined) d.potentialVolume = number(d.potentialVolume, 'potentialVolume', { min: 0 });
  if (d.billedVolume !== undefined) d.billedVolume = number(d.billedVolume, 'billedVolume', { min: 0 });
  if (d.expectedCloseDate !== undefined) d.expectedCloseDate = parseDate(d.expectedCloseDate, 'expectedCloseDate');
  if (d.lossReason !== undefined) d.lossReason = text(d.lossReason, 'lossReason', 255);
  if (d.companyId !== undefined) d.companyId = d.companyId ? toInt(d.companyId) : null;
  if (d.contactId !== undefined) d.contactId = d.contactId ? toInt(d.contactId) : null;
  if (d.userId !== undefined) d.userId = d.userId ? String(d.userId) : null;
  return d;
};

/**
 * Verifica de forma asíncrona la existencia y consistencia de las claves foráneas
 * asociadas a la oportunidad (empresa, contacto y usuario responsable).
 *
 * @param {object} d - Datos de la oportunidad a validar.
 * @param {object} transaction - Transacción activa de Sequelize.
 * @throws {badRequest} Si alguna entidad referenciada no existe o es inconsistente.
 */
const validateReferences = async (d, transaction) => {
  // Comprueba que la empresa indicada exista en la base de datos
  if (d.companyId && !(await opportunityRepository.findCompanyById(d.companyId, { transaction }))) {
    throw badRequest('La empresa indicada no existe', { companyId: 'missing' });
  }
  // Comprueba que el contacto exista y pertenezca efectivamente a la misma empresa
  if (d.contactId) {
    const c = await opportunityRepository.findContactById(d.contactId, { transaction });
    if (!c) throw badRequest('El contacto indicado no existe', { contactId: 'missing' });
    if (d.companyId && c.companyId && c.companyId !== d.companyId) {
      throw badRequest('El contacto pertenece a otra empresa', { contactId: 'otherCompany' });
    }
  }
  // Comprueba que el usuario asignado como responsable exista en el sistema
  if (d.userId && !(await opportunityRepository.findUserById(d.userId, { transaction }))) {
    throw badRequest('El responsable indicado no existe', { userId: 'missing' });
  }
};

// Un vendedor ve y edita sus oportunidades y las que no tienen responsable.
/**
 * Regla de visibilidad y acceso:
 * Determina si el usuario autenticado tiene permisos para ver o modificar una oportunidad dada.
 * Un administrador tiene acceso total; un vendedor solo a sus propias oportunidades o a las libres de asignación.
 *
 * @param {object} auth - Objeto con datos de autorización: { admin, currentUserId }.
 * @param {object} o - Oportunidad a evaluar.
 * @returns {boolean} True si tiene acceso, false en caso contrario.
 */
const canView = ({ admin, currentUserId }, o) => admin || !o.userId || o.userId === currentUserId;

/**
 * Persiste los ítems de catálogo asociados a una oportunidad dentro de la transacción activa.
 * Valida la existencia de todos los productos/servicios en el catálogo antes de reemplazar la lista.
 *
 * @param {object} opportunity - Instancia de la oportunidad comercial.
 * @param {Array} items - Arreglo de ítems con { itemId, quantity } o IDs simples.
 * @param {object} transaction - Transacción de Sequelize en ejecución.
 */
const saveItems = async (opportunity, items, transaction) => {
  if (!Array.isArray(items)) return;
  // Normaliza cada ítem garantizando formato numérico para ID y cantidad mínima 0
  const rows = items
    .map((i) => (typeof i === 'object' ? { itemId: toInt(i.itemId ?? i.id), quantity: number(i.quantity, 'quantity', { min: 0 }) } : { itemId: toInt(i), quantity: null }))
    .filter((i) => i.itemId && !Number.isNaN(i.itemId));
  // Identifica los IDs únicos para verificar que todos existan en el catálogo
  const uniqueIds = [...new Set(rows.map((f) => f.itemId))];
  if (rows.length && (await opportunityRepository.countCatalogItemsByIds(uniqueIds, transaction)) !== uniqueIds.length) {
    throw badRequest('Algún ítem del catálogo no existe', { items: 'missing' });
  }
  // Reemplaza de forma atómica los ítems vinculados a la oportunidad
  await opportunityRepository.replaceItems(opportunity, rows, transaction);
};

// Crea una oportunidad dentro de una transacción. Lo usa también el registro de actividad (alta en línea).
/**
 * Crea una oportunidad dentro de una transacción de base de datos activa.
 * Se reutiliza tanto en la creación estándar como en el alta en línea generada
 * al registrar una actividad comercial sobre una empresa sin oportunidad previa.
 *
 * @param {object} auth - Objeto de autenticación { admin, currentUserId }.
 * @param {object} body - Datos para crear la oportunidad.
 * @param {object} transaction - Transacción de base de datos.
 * @returns {Promise<object>} Registro de la oportunidad creada.
 */
export const createOpportunityInTransaction = async ({ admin, currentUserId }, body, transaction) => {
  const d = opportunityData(body);
  // Si no se proporcionó un título, se autogenera uno descriptivo con el nombre de la empresa
  if (!d.title) {
    const e = d.companyId ? await opportunityRepository.findCompanyById(d.companyId, { transaction }) : null;
    d.title = e ? `Seguimiento comercial — ${e.legalName}` : null;
  }
  // Valida que los campos esenciales estén presentes
  required(d, ['title', 'companyId']);
  // Regla de propiedad: un vendedor no puede crear oportunidades a nombre de otros usuarios
  if (!admin) d.userId = currentUserId; // el vendedor solo crea a su nombre
  else if (d.userId === undefined) d.userId = currentUserId;
  // Valida la integridad referencial de claves foráneas
  await validateReferences(d, transaction);
  // Persiste la oportunidad en la base de datos con estado inicial 'Prospecto' y marca de actividad actual
  const o = await opportunityRepository.create(
    { ...d, status: d.status || 'Prospecto', lastActivityAt: new Date(), createdById: currentUserId },
    { transaction }
  );
  // Guarda los ítems asociados a la oportunidad si fueron provistos
  await saveItems(o, body.items, transaction);
  return o;
};

// Compatibilidad con llamadas que reciben (req, body, transaction)
/**
 * Función wrapper que normaliza el contexto de autenticación (proveniente de un request de Express
 * o de un objeto directo) y delega la creación a createOpportunityInTransaction.
 *
 * @param {object} reqOrAuth - Objeto de petición Express (con req.user) o estructura { admin, currentUserId }.
 * @param {object} body - Datos de la oportunidad a crear.
 * @param {object} transaction - Transacción de Sequelize.
 * @returns {Promise<object>} Oportunidad creada.
 */
export const createOpportunity = async (reqOrAuth, body, transaction) => {
  const auth = reqOrAuth?.user
    ? { admin: reqOrAuth.user?.role === 'admin', currentUserId: reqOrAuth.user.idUser }
    : reqOrAuth;
  return createOpportunityInTransaction(auth, body, transaction);
};

/**
 * Obtiene la lista de oportunidades comerciales aplicando filtros opcionales de búsqueda,
 * paginación y reglas de visibilidad según el rol del usuario autenticado.
 *
 * @param {object} query - Parámetros de consulta (status, open, companyId, forActivity, limit, page, includeDeleted, userId).
 * @param {object} auth - Objeto { admin, currentUserId }.
 * @returns {Promise<Array>} Lista de oportunidades serializadas.
 */
export const listOpportunities = async (query = {}, { admin, currentUserId }) => {
  const status = query.status ? normalizeStatus(String(query.status)) : undefined;
  const open = query.open === '1';
  const companyId = query.companyId ? toInt(query.companyId) : undefined;
  const forActivity = query.forActivity === '1' && Boolean(companyId);
  const limit = query.limit ? Math.min(Number(query.limit) || 1000, 2000) : undefined;
  const page = query.page ? Number(query.page) : undefined;
  // Solo los administradores pueden consultar registros eliminados lógicamente
  const paranoid = !(admin && query.includeDeleted === '1');
  const opportunities = await opportunityRepository.findAll({
    status,
    open,
    companyId,
    forActivity,
    admin,
    currentUserId,
    userId: query.userId,
    limit,
    page,
    paranoid,
  });
  return opportunities.map(serializeOpportunity);
};

/**
 * Obtiene el detalle completo de una oportunidad comercial específica por su identificador.
 * Valida la existencia, verifica los permisos de acceso del usuario y adjunta las órdenes de servicio relacionadas.
 *
 * @param {number|string} id - Identificador de la oportunidad.
 * @param {object} auth - Objeto { admin, currentUserId }.
 * @returns {Promise<object>} Oportunidad serializada con sus órdenes de servicio.
 * @throws {notFound} Si la oportunidad no existe.
 * @throws {forbidden} Si el usuario no tiene permisos para ver la oportunidad.
 */
export const getOpportunity = async (id, { admin, currentUserId }) => {
  const o = await opportunityRepository.findByIdFull(id);
  if (!o) throw notFound('Oportunidad');
  if (!canView({ admin, currentUserId }, o)) throw forbidden('Esta oportunidad está asignada a otro vendedor');
  return { ...serializeOpportunity(o), serviceOrders: o.serviceOrders };
};

/**
 * Crea una nueva oportunidad comercial ejecutando todo el proceso de persistencia
 * dentro de una transacción manejada, retornando la entidad completa con resúmenes.
 *
 * @param {object} body - Cuerpo con datos de la oportunidad e ítems cotizados.
 * @param {object} auth - Objeto { admin, currentUserId }.
 * @returns {Promise<object>} Oportunidad serializada con resumen de relaciones.
 */
export const createNewOpportunity = async (body = {}, { admin, currentUserId }) => {
  const o = await opportunityRepository.runTransaction((transaction) =>
    createOpportunityInTransaction({ admin, currentUserId }, body, transaction)
  );
  const full = await opportunityRepository.findByIdWithSummary(o.id);
  return serializeOpportunity(full);
};

/**
 * Actualiza los datos y productos de una oportunidad comercial existente.
 * Valida permisos de edición, reglas de reasignación de responsable y actualiza
 * la fecha de última actividad comercial de forma atómica en una transacción.
 *
 * @param {number|string} id - Identificador de la oportunidad a actualizar.
 * @param {object} body - Nuevos datos para la oportunidad e ítems.
 * @param {object} auth - Objeto { admin, currentUserId }.
 * @returns {Promise<object>} Oportunidad actualizada y serializada.
 * @throws {notFound} Si la oportunidad no existe.
 * @throws {forbidden} Si el usuario no tiene permisos o intenta reasignar sin ser admin.
 * @throws {badRequest} Si el título queda vacío o alguna referencia es inválida.
 */
export const updateOpportunity = async (id, body = {}, { admin, currentUserId }) => {
  const o = await opportunityRepository.findById(id);
  if (!o) throw notFound('Oportunidad');
  if (!canView({ admin, currentUserId }, o)) throw forbidden('Esta oportunidad está asignada a otro vendedor');
  const d = opportunityData(body);
  if (d.title === null) throw badRequest('El título no puede quedar vacío');
  // Control de reasignación: solo el administrador puede cambiar el vendedor responsable
  if (!admin && d.userId !== undefined && d.userId !== currentUserId) {
    if (d.userId === o.userId) delete d.userId;
    else throw forbidden('Solo la administración puede reasignar oportunidades');
  }
  // Si el nuevo estado no es 'Perdida', se limpia el motivo de pérdida
  if (d.status && d.status !== 'Perdida') d.lossReason = d.lossReason ?? null;
  // Ejecuta la actualización de campos y sincronización de ítems dentro de una transacción
  await opportunityRepository.runTransaction(async (transaction) => {
    await validateReferences(d, transaction);
    await opportunityRepository.update(o, { ...d, lastActivityAt: new Date() }, { transaction });
    await saveItems(o, body?.items, transaction);
  });
  const full = await opportunityRepository.findByIdWithSummary(o.id);
  return serializeOpportunity(full);
};

/**
 * Da de baja lógica (soft delete) una oportunidad comercial.
 * Aplica reglas de negocio estrictas: si no es administrador, el usuario solo puede dar de baja
 * oportunidades creadas por él mismo y siempre que otros usuarios no hayan registrado actividades en ella.
 *
 * @param {number|string} id - Identificador de la oportunidad a eliminar.
 * @param {object} auth - Objeto { admin, currentUserId }.
 * @returns {Promise<object>} Mensaje confirmando la baja lógica.
 * @throws {notFound} Si la oportunidad no existe.
 * @throws {forbidden} Si no cumple con las condiciones de baja para vendedores.
 */
export const removeOpportunity = async (id, { admin, currentUserId }) => {
  const o = await opportunityRepository.findById(id);
  if (!o) throw notFound('Oportunidad');
  // P-3: el vendedor solo da de baja las oportunidades que cargó él, y siempre que no
  // tengan actividades de otros usuarios (la visibilidad es global, ver P-4).
  if (!admin) {
    if (o.createdById !== currentUserId) {
      throw forbidden('Solo podés dar de baja las oportunidades que cargaste vos. Pedíselo a la administración.');
    }
    const others = await opportunityRepository.countOtherUsersActivities(o.id, currentUserId);
    if (others) {
      throw forbidden(`La oportunidad tiene ${others} actividad(es) de otros usuarios. Pedile la baja a la administración.`);
    }
  }
  await opportunityRepository.destroy(o);
  return { message: 'Oportunidad dada de baja (sus actividades se conservan)' };
};

/**
 * Restaura una oportunidad comercial previamente dada de baja de forma lógica.
 * Busca el registro omitiendo el filtro de soft delete (`paranoid: false`) y ejecuta la restauración.
 *
 * @param {number|string} id - Identificador de la oportunidad a restaurar.
 * @returns {Promise<object>} Oportunidad restaurada y serializada.
 * @throws {notFound} Si la oportunidad no existe o no fue encontrada.
 */
export const restoreOpportunity = async (id) => {
  const o = await opportunityRepository.findById(id, { paranoid: false });
  if (!o) throw notFound('Oportunidad');
  await opportunityRepository.restore(o);
  return serializeOpportunity(o);
};
