/**
 * Módulo de Servicio para la gestión de Empresas (Company).
 *
 * Proporciona la lógica de negocio para:
 * - Creación, consulta, actualización y baja lógica (soft delete) / restauración de empresas.
 * - Resolución y validación de CUIT argentino (formato y dígito verificador).
 * - Manejo de jerarquías organizacionales (casas matrices, regionales y subsedes/sucursales).
 * - Restricción de permisos y visibilidad por zonas geográficas de vendedores y roles.
 * - Asociación con cultivos (crops) y creación/asociación inicial de contactos principales.
 * - Generación de tableros de control (dashboard) con métricas e indicadores de servicios agronómicos.
 * - Serialización con retrocompatibilidad para clientes que consumen versiones anteriores de la API.
 */

import { COMPANY_LEVELS } from './company.entity.js';
import { efficacyOf } from '../service-order/serviceOrder.service.js';
import * as companyRepository from './company.repository.js';
import { badRequest, forbidden, notFound, pick, toInt } from '../../shared/utils/http.js';
import { isValidCuit, formatCuit, number, required, text, oneOf, todayAR } from '../../shared/utils/validation.js';
import { resolveLocality, serializeLocality } from '../locality/locality.service.js';
import { serializeContact } from '../contact/contact.service.js';
import { isLocalityInZone, zoneLocalityIds } from '../user/user.service.js';

/**
 * Transforma una entidad o instancia Sequelize de Empresa a un objeto JSON estandarizado.
 * Normaliza campos numéricos, objetos anidados (localidad, provincia, cultivos, contactos)
 * y provee alias de compatibilidad con versiones anteriores del frontend.
 *
 * @param {Object} e - Instancia o registro de la empresa a serializar.
 * @returns {Object|null} Objeto serializado con los datos de la empresa o null si no se proveyó entidad.
 */
export const serializeCompany = (e) => {
  if (!e) return null;
  // Convierte la instancia de Sequelize a objeto plano si cuenta con el método toJSON
  const j = typeof e.toJSON === 'function' ? e.toJSON() : e;
  // Serializa los datos de la localidad y sus relaciones (provincia)
  const loc = j.locality ? serializeLocality(j.locality) : null;
  // Mapea la lista de contactos asociados si están presentes
  const contacts = Array.isArray(j.contacts) ? j.contacts.map(serializeContact) : undefined;
  return {
    id: j.id,
    legalName: j.legalName,
    tradeName: j.tradeName ?? null,
    description: j.description ?? null,
    cuit: j.cuit,
    address: j.address ?? null,
    companyType: j.companyType,
    areaHa: j.areaHa !== null && j.areaHa !== undefined ? Number(j.areaHa) : null,
    currentSupplier: j.currentSupplier ?? null,
    level: j.level,
    parentCompanyId: j.parentCompanyId ?? null,
    localityId: j.localityId ?? null,
    // "localidad" queda como texto (las pantallas lo muestran tal cual); el detalle aparte.
    locality: loc?.name ?? null,
    localityDetails: loc ? {
      id: loc.id, name: loc.name, postalCode: loc.postalCode, provinceId: loc.provinceId, province: loc.province?.name ?? null,
      latitude: loc.latitude != null ? Number(loc.latitude) : null, longitude: loc.longitude != null ? Number(loc.longitude) : null,
    } : null,
    province: loc?.province?.name ?? null,
    latitude: j.latitude !== null && j.latitude !== undefined ? Number(j.latitude) : null,
    longitude: j.longitude !== null && j.longitude !== undefined ? Number(j.longitude) : null,
    createdById: j.createdById ?? null,
    createdByName: j.createdBy?.fullName ?? null,
    createdByRole: j.createdBy?.role ?? null,
    createdAt: j.createdAt,
    deletedAt: j.deletedAt ?? null,
    crops: Array.isArray(j.crops) ? j.crops.map((c) => ({ id: c.id, name: c.name })) : undefined,
    contacts,
    openOpportunities: j.openOpportunities !== undefined ? Number(j.openOpportunities) : undefined,
    // compatibilidad con las pantallas que usan la forma v1
    companyName: j.legalName,
    companyDescription: j.description ?? null,
    companyAddress: j.address ?? null,
    companyLevel: j.level,
    Locality: loc ? { localityName: loc.name, postalCode: loc.postalCode, Province: loc.Province } : null,
    localityPostalCode: loc?.postalCode ?? null,
    Clients: contacts,
  };
};

/**
 * Normaliza, sanea y valida los datos recibidos en el payload de la empresa.
 * Soporta nombres de campos de versiones anteriores (v1) y valida formatos de CUIT,
 * longitudes máximas y rangos válidos de coordenadas geográficas.
 *
 * @param {Object} body - Datos enviados por el cliente.
 * @param {Object} [options] - Opciones adicionales de validación.
 * @param {string} [options.cuitActual] - CUIT actual o de la empresa matriz para evitar revalidación si no cambió.
 * @returns {Object} Objeto con los campos validados y formateados para su persistencia.
 */
const companyData = (body, { cuitActual } = {}) => {
  // Unifica nombres de campos provenientes de la versión anterior (v1) con los de la versión actual
  const b = {
    ...body,
    legalName: body.legalName ?? body.companyName,
    description: body.description ?? body.companyDescription,
    address: body.address ?? body.companyAddress,
    level: body.level ?? body.companyLevel,
  };
  // Filtra únicamente las propiedades permitidas para la entidad Empresa
  const d = pick(b, ['legalName', 'tradeName', 'description', 'cuit', 'address', 'companyType', 'areaHa', 'currentSupplier', 'level', 'parentCompanyId', 'latitude', 'longitude']);
  // Validaciones y saneamiento de tipos y longitudes
  if (d.legalName !== undefined) d.legalName = text(d.legalName, 'legalName', 150);
  if (d.tradeName !== undefined) d.tradeName = text(d.tradeName, 'tradeName', 150);
  if (d.description !== undefined) d.description = text(d.description, 'description', 5000);
  if (d.address !== undefined) d.address = text(d.address, 'address', 150);
  if (d.companyType !== undefined) d.companyType = text(d.companyType, 'companyType', 50);
  if (d.currentSupplier !== undefined) d.currentSupplier = text(d.currentSupplier, 'currentSupplier', 150);
  if (d.areaHa !== undefined) d.areaHa = number(d.areaHa, 'areaHa', { min: 0 });
  if (d.latitude !== undefined) d.latitude = number(d.latitude, 'latitude', { min: -90, max: 90 });
  if (d.longitude !== undefined) d.longitude = number(d.longitude, 'longitude', { min: -180, max: 180 });
  if (d.level !== undefined) d.level = oneOf(d.level, COMPANY_LEVELS, 'level');
  if (d.parentCompanyId !== undefined) d.parentCompanyId = d.parentCompanyId ? toInt(d.parentCompanyId) : null;
  // Función auxiliar para comparar únicamente los dígitos numéricos del CUIT
  const digitsOnly = (v) => String(v || '').replace(/\D/g, '');
  // Validación de CUIT: no se revalida si no hubo cambios con respecto al valor existente
  if (d.cuit !== undefined && cuitActual !== undefined && digitsOnly(d.cuit) === digitsOnly(cuitActual)) {
    delete d.cuit; // sin cambios: no se revalidan CUIT cargados antes de la v2
  } else if (d.cuit !== undefined) {
    if (!isValidCuit(d.cuit)) throw badRequest('El CUIT no es válido (revisá el dígito verificador)', { cuit: 'invalid' });
    d.cuit = formatCuit(d.cuit);
  }
  return d;
};

// Admin, quien la registró, o un vendedor que tiene la localidad en su zona.
/**
 * Verifica si el usuario actual posee autorización para modificar los datos de una empresa.
 * Se autoriza si es administrador, si fue el usuario creador del registro,
 * o si la localidad de la empresa pertenece a la zona asignada al vendedor.
 *
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @param {Object} company - Registro de la empresa a evaluar.
 * @returns {Promise<boolean>} True si tiene permisos de edición, false en caso contrario.
 */
const canEdit = async ({ admin, currentUserId }, company) => {
  if (admin || company.createdById === currentUserId) return true;
  if (!company.localityId) return false;
  return isLocalityInZone(currentUserId, company.localityId);
};

// La administración puede indicar quién es el responsable del registro.
/**
 * Resuelve y valida el usuario responsable indicado por un administrador al crear o editar una empresa.
 *
 * @param {Object} auth - Contexto de autorización ({ admin }).
 * @param {number|string} id - Identificador del usuario a asignar como responsable.
 * @param {Object} transaction - Transacción de Sequelize activa.
 * @returns {Promise<number|null>} ID del usuario si es válido, o null si no aplica.
 */
const chosenCreator = async ({ admin }, id, transaction) => {
  if (!admin || !id) return null;
  const u = await companyRepository.findUserById(id, { transaction });
  if (!u) throw badRequest('El usuario responsable indicado no existe', { createdById: 'missing' });
  return u.idUser;
};

/**
 * Obtiene de forma recursiva los identificadores de todas las empresas subordinadas (sucursales, subsedes)
 * que descienden de una empresa raíz dada, explorando hasta 4 niveles de profundidad jerárquica.
 *
 * @param {number} rootId - ID de la empresa raíz.
 * @returns {Promise<number[]>} Lista de IDs que incluye la raíz y todos sus descendientes.
 */
const branchIds = async (rootId) => {
  const ids = [rootId];
  let border = [rootId];
  for (let level = 0; level < 4 && border.length; level++) {
    const children = await companyRepository.findChildrenIds(border);
    border = children.map((h) => h.id).filter((id) => !ids.includes(id));
    ids.push(...border);
  }
  return ids;
};

/**
 * Lista las empresas del sistema aplicando filtros de búsqueda, zona geográfica y paginación.
 * Permite filtrar por las localidades asignadas a la zona del usuario en sesión (`myZone`).
 *
 * @param {Object} query - Parámetros de consulta (q, companyType, localityId, myZone, page, limit, includeDeleted).
 * @param {Object} auth - Contexto del usuario ({ admin, currentUserId }).
 * @returns {Promise<Object[]>} Lista de empresas serializadas.
 */
export const listCompanies = async (query = {}, { admin, currentUserId }) => {
  let localityIds;
  // Si se solicita filtrar por la zona del usuario autenticado, se obtienen las localidades de dicha zona
  if (query.myZone === '1' || query.myZone === 'true') {
    const zoneIds = await zoneLocalityIds(currentUserId);
    if (zoneIds.length) localityIds = zoneIds;
  }
  // Solo los administradores pueden incluir empresas eliminadas lógicamente
  const includeDeleted = admin && query.includeDeleted === '1';
  const companies = await companyRepository.findAll({
    companyType: query.companyType,
    localityId: query.localityId,
    localityIds,
    q: String(query.q || '').trim(),
    paranoid: !includeDeleted,
    page: query.page,
    limit: query.limit,
  });
  return companies.map(serializeCompany);
};

/**
 * Obtiene una empresa por su identificador único junto con sus detalles asociados (cultivos, contactos y teléfonos).
 *
 * @param {number|string} id - Identificador de la empresa.
 * @param {Object} auth - Contexto de autorización ({ admin }).
 * @returns {Promise<Object>} Empresa serializada.
 * @throws {NotFoundError} Si la empresa no existe o fue dada de baja (para usuarios no admin).
 */
export const getCompany = async (id, { admin }) => {
  const e = await companyRepository.findByIdWithDetails(id, {
    paranoid: !admin,
    withCrops: true,
    withPhoneDetails: true,
  });
  if (!e) throw notFound('Empresa');
  return serializeCompany(e);
};

// Jerarquía completa (madre → regiones → subsedes) a partir de cualquier nodo.
/**
 * Construye el árbol jerárquico completo de la organización a la que pertenece una empresa.
 * Localiza la empresa matriz (head office) escalando hacia arriba en la jerarquía,
 * y luego recopila todas sus regionales y subsedes con sus respectivos contactos.
 *
 * @param {number|string} id - ID de cualquier empresa perteneciente al árbol.
 * @returns {Promise<Object>} Estructura en árbol con la casa central, regionales y subsedes.
 * @throws {NotFoundError} Si la empresa inicial no existe.
 */
export const getCompanyTree = async (id) => {
  let actual = await companyRepository.findById(id);
  if (!actual) throw notFound('Empresa');
  // Escala hacia arriba hasta encontrar el nodo raíz (casa matriz sin empresa padre)
  for (let i = 0; i < 5 && actual.parentCompanyId; i++) {
    const parent = await companyRepository.findById(actual.parentCompanyId);
    if (!parent) break;
    actual = parent;
  }
  // Obtiene los datos completos de la casa central
  const headOffice = await companyRepository.findByIdWithDetails(actual.id, { withPhoneDetails: true });
  // Obtiene las empresas hijas de primer nivel (regionales)
  const regions = await companyRepository.findChildrenWithContacts(headOffice.id);
  // Obtiene las empresas hijas de segundo nivel (subsedes de las regionales)
  const branches = regions.length
    ? await companyRepository.findChildrenWithContacts(regions.map((r) => r.id))
    : [];
  return {
    ...serializeCompany(headOffice),
    regions: regions.map((r) => ({
      ...serializeCompany(r),
      branches: branches.filter((s) => s.parentCompanyId === r.id).map(serializeCompany),
    })),
  };
};

/**
 * Crea una nueva empresa en el sistema dentro de una transacción de base de datos.
 * Valida CUIT, resuelve la localidad, asocia cultivos y permite opcionalmente
 * crear un nuevo contacto principal o vincular uno existente.
 *
 * @param {Object} body - Datos de la empresa, localidad, cultivos y contacto opcional.
 * @param {Object} auth - Contexto del usuario creador ({ admin, currentUserId }).
 * @returns {Promise<{ data: Object, contact: Object|null }>} Empresa y contacto creados o vinculados.
 */
export const createCompany = async (body = {}, { admin, currentUserId }) => {
  // Una regional o subsede con el mismo CUIT que su empresa principal no se revalida.
  const parentId = toInt(body?.parentCompanyId);
  const parent = parentId ? await companyRepository.findById(parentId) : null;
  const d = companyData(body, { cuitActual: parent?.cuit });
  required(d, ['legalName', 'cuit']);
  // Ejecuta la creación dentro de una transacción atómica
  const result = await companyRepository.runTransaction(async (transaction) => {
    // Resuelve o crea la localidad asociada
    const localityId = await resolveLocality({
      localityId: body.localityId,
      locality: body.locality,
      postalCode: body.postalCode ?? body.localityPostalCode,
    }, { transaction });
    // Valida que la empresa padre exista si se indicó parentCompanyId
    if (d.parentCompanyId && !(await companyRepository.findById(d.parentCompanyId, { transaction }))) {
      throw badRequest('La empresa principal no existe');
    }
    // Determina el usuario creador/responsable
    const createdById = await chosenCreator({ admin }, body.createdById, transaction);
    const company = await companyRepository.create({
      ...d,
      companyType: d.companyType || 'Productor',
      level: d.level || (d.parentCompanyId ? 'subsede' : 'independiente'),
      localityId: localityId ?? null,
      createdById: createdById || currentUserId,
    }, { transaction });

    // Asocia los cultivos seleccionados
    if (Array.isArray(body.cropIds)) {
      await companyRepository.setCrops(company, body.cropIds.map(Number).filter(Boolean), transaction);
    }

    // Alta opcional de un contacto en el mismo paso (compatibilidad con el formulario actual).
    let contact = null;
    const newContactData = body.contact || body.newContact;
    const existingId = body.existingContactId;
    if (existingId) {
      // Vinculación de un contacto ya existente
      contact = await companyRepository.findContactById(Number(existingId), { transaction });
      if (!contact) throw badRequest('El contacto indicado no existe', { existingContactId: 'missing' });
      // Solo se asocian contactos que todavía no tienen empresa: uno de otra empresa no se "mueve" desde acá.
      if (contact.companyId) {
        throw badRequest('Ese contacto ya pertenece a otra empresa. Elegí un contacto sin empresa o cargá uno nuevo.', { existingContactId: 'hasCompany' });
      }
      await companyRepository.updateContact(contact, { companyId: company.id }, { transaction });
    } else if (newContactData && (newContactData.fullName || newContactData.name)) {
      // Creación de un nuevo contacto primario para la empresa
      const name = text(newContactData.fullName || `${newContactData.name || ''} ${newContactData.surname || ''}`, 'fullName', 150);
      contact = await companyRepository.createContact({
        fullName: name,
        nationalId: text(newContactData.nationalId ?? newContactData.docNumber, 'nationalId', 20),
        jobTitle: text(newContactData.jobTitle ?? newContactData.clientType, 'jobTitle', 50),
        email: text(newContactData.email, 'email', 150),
        notes: text(newContactData.notes ?? newContactData.note, 'notes', 5000),
        isPrimary: true,
        companyId: company.id,
      }, { transaction });
      const phone = text(newContactData.phone, 'phone', 30);
      if (phone) await companyRepository.createContactPhone({ contactId: contact.id, number: phone }, { transaction });
    }
    return { company, contact };
  });
  // Recupera los datos completos de la empresa recién creada para su serialización
  const full = await companyRepository.findByIdWithDetails(result.company.id, { withPhoneDetails: false });
  return {
    data: serializeCompany(full),
    contact: result.contact ? serializeContact(result.contact) : null,
  };
};

/**
 * Actualiza los datos de una empresa existente.
 * Valida permisos, previene ciclos de jerarquía inválidos, actualiza coordenadas geográficas
 * y sincroniza la lista de cultivos asociados.
 *
 * @param {number|string} id - ID de la empresa a actualizar.
 * @param {Object} body - Campos a modificar.
 * @param {Object} auth - Contexto del usuario ({ admin, currentUserId }).
 * @returns {Promise<Object>} Empresa serializada con los cambios aplicados.
 */
export const updateCompany = async (id, body = {}, { admin, currentUserId }) => {
  const company = await companyRepository.findById(id);
  if (!company) throw notFound('Empresa');
  // Verifica si el usuario cuenta con los permisos necesarios para editar la empresa
  if (!(await canEdit({ admin, currentUserId }, company))) {
    throw forbidden('Solo la administración, quien registró la empresa o el vendedor de la zona pueden editarla');
  }
  const d = companyData(body, { cuitActual: company.cuit });
  // Reglas de integridad jerárquica: previene referencias circulares
  if (d.parentCompanyId === id) throw badRequest('Una empresa no puede ser su propia empresa principal');
  if (d.parentCompanyId && (await branchIds(id)).includes(d.parentCompanyId)) {
    throw badRequest('La empresa principal no puede ser una de sus propias sucursales');
  }
  // Ejecuta la actualización dentro de una transacción atómica
  await companyRepository.runTransaction(async (transaction) => {
    const localityId = await resolveLocality({
      localityId: body.localityId,
      locality: body.locality,
      postalCode: body.postalCode ?? body.localityPostalCode,
    }, { transaction });
    if (localityId !== undefined) d.localityId = localityId;
    // Si cambia la dirección o la localidad y no llega un punto nuevo, el anterior ya no corresponde:
    // se borra para que el mapa no muestre la empresa en un lugar que no es el suyo.
    const moved = (d.address !== undefined && (d.address || null) !== (company.address || null))
      || (d.localityId !== undefined && d.localityId !== company.localityId);
    if (moved && body.latitude === undefined && body.longitude === undefined) {
      d.latitude = null;
      d.longitude = null;
    }
    // Validación de paridad geográfica: latitud y longitud deben enviarse juntas o anularse juntas
    if ((d.latitude == null) !== (d.longitude == null) && (d.latitude !== undefined || d.longitude !== undefined)) {
      throw badRequest('La ubicación necesita latitud y longitud juntas');
    }
    // Si es admin y se especificó un nuevo creador/responsable, se actualiza
    if (admin && body.createdById !== undefined) {
      d.createdById = (await chosenCreator({ admin }, body.createdById, transaction)) || null;
    }
    await companyRepository.update(company, d, { transaction });
    // Sincroniza la lista de cultivos asociados si se enviaron cropIds
    if (Array.isArray(body.cropIds)) {
      await companyRepository.setCrops(company, body.cropIds.map(Number).filter(Boolean), transaction);
    }
  });
  const full = await companyRepository.findByIdWithDetails(id, { withPhoneDetails: false });
  return serializeCompany(full);
};

// Baja lógica (solo administración). El historial queda intacto.
/**
 * Realiza la baja lógica (soft delete) de una empresa.
 * Mantiene intactos el historial y las relaciones de órdenes previas.
 *
 * @param {number|string} id - ID de la empresa a eliminar.
 * @returns {Promise<{ message: string }>} Mensaje informativo del resultado.
 */
export const removeCompany = async (id) => {
  const company = await companyRepository.findById(id);
  if (!company) throw notFound('Empresa');
  await companyRepository.destroy(company);
  return { message: 'Empresa dada de baja. Se puede restaurar desde Empresas → Ver bajas.' };
};

/**
 * Restaura una empresa previamente dada de baja lógica.
 *
 * @param {number|string} id - ID de la empresa a restaurar.
 * @returns {Promise<Object>} Empresa restaurada y serializada.
 */
export const restoreCompany = async (id) => {
  const company = await companyRepository.findById(id, { paranoid: false });
  if (!company) throw notFound('Empresa');
  await companyRepository.restore(company);
  return serializeCompany(company);
};

// Período del tablero de servicios:
//   - months=6|12|24 → últimos N meses (por defecto 12; lo usa la ficha de la empresa)
//   - period=all     → todo el historial
//   - from / to      → fechas elegidas (AAAA-MM-DD; "to" vacío = hoy)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayStr = todayAR;

/**
 * Resuelve y valida el rango temporal de análisis para el tablero de servicios.
 * Admite 'all' (historial completo), rango de fechas específicas ('from' / 'to')
 * o períodos estándar de meses (6, 12 o 24 meses hacia atrás).
 *
 * @param {Object} query - Parámetros de consulta (period, months, from, to).
 * @returns {{ type: string, from: string|null, to: string, months?: number }} Objeto con las fechas del período.
 */
const resolvePeriod = (query = {}) => {
  const to = todayStr();
  // Historial completo
  if (String(query.period) === 'all') return { type: 'all', from: null, to };
  // Rango de fechas personalizado
  if (query.from || query.to) {
    const from = query.from ? String(query.from) : null;
    const until = query.to ? String(query.to) : to;
    if ((from && !DATE_RE.test(from)) || !DATE_RE.test(until)) {
      throw badRequest('Las fechas del período tienen que tener el formato AAAA-MM-DD', { from: 'format', to: 'format' });
    }
    if (from && from > until) throw badRequest('La fecha "desde" no puede ser posterior a "hasta"', { from: 'range' });
    return { type: 'range', from, to: until };
  }
  // Período por cantidad de meses (por defecto 12 meses)
  const months = [6, 12, 24].includes(Number(query.months)) ? Number(query.months) : 12;
  const start = new Date(to + 'T12:00:00Z');
  start.setUTCMonth(start.getUTCMonth() - months + 1, 1);
  return { type: 'months', months, from: start.toISOString().slice(0, 10), to };
};

// Meses "AAAA-MM" desde/hasta (inclusive).
/**
 * Genera un arreglo correlativo de etiquetas de mes ('AAAA-MM') entre dos períodos dados.
 *
 * @param {string} fromKey - Mes inicial en formato 'AAAA-MM'.
 * @param {string} toKey - Mes final en formato 'AAAA-MM'.
 * @returns {string[]} Lista de meses correlativos.
 */
const monthsBetween = (fromKey, toKey) => {
  const out = [];
  let [y, m] = fromKey.split('-').map(Number);
  const [ty, tm] = toKey.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(y + '-' + String(m).padStart(2, '0'));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

// Fecha en que se hizo el servicio (la programada si no tiene fecha de realización).
/**
 * Determina la fecha efectiva de una orden de servicio (la de finalización o la programada).
 *
 * @param {Object} o - Orden de servicio.
 * @returns {string} Fecha en formato 'AAAA-MM-DD' o cadena vacía.
 */
const doneDate = (o) => String(o.completedDate || o.scheduledDate || '');

// CUU06: tablero de servicios de la empresa para mostrarle al cliente.
// Incluye las sucursales de la empresa. Si no tiene órdenes, devuelve los
// indicadores generales de la provincia sin datos que identifiquen a otros clientes.
/**
 * CUU06: Genera el tablero de métricas e indicadores de servicios para una empresa.
 * Agrega información de la empresa y todas sus sucursales en el período seleccionado:
 * órdenes completadas, tasa de cumplimiento a tiempo, satisfacción del cliente,
 * resultados de eficacia de tratamientos y desglose mensual.
 * Si la empresa no registra órdenes (prospecto), calcula métricas globales de su provincia.
 *
 * @param {number|string} id - ID de la empresa.
 * @param {Object} query - Filtros del período (period, months, from, to, serviceType).
 * @returns {Promise<Object>} Datos analíticos y métricas del tablero.
 */
export const getCompanyDashboard = async (id, query = {}) => {
  const company = await companyRepository.findByIdWithLocality(id);
  if (!company) throw notFound('Empresa');
  const period = resolvePeriod(query);
  // Filtro auxiliar para comprobar si una fecha se encuentra dentro del rango solicitado
  const inPeriod = (date) => Boolean(date) && (!period.from || date >= period.from) && date <= period.to;

  const serviceWhere = query.serviceType ? { serviceType: String(query.serviceType) } : undefined;
  // Función interna para calcular métricas para un conjunto de IDs de empresas
  const calculate = async (companyIds) => {
    const orders = await companyRepository.findServiceOrdersForDashboard({ companyIds, fromStr: period.from, toStr: period.to, serviceWhere });
    const completed = orders.filter((o) => o.status === 'Completada' && inPeriod(doneDate(o)));
    const onDate = completed.filter((o) => o.completedDate && o.completedDate <= o.scheduledDate);
    const sat = completed.map((o) => o.evaluation?.customerSatisfaction).filter((n) => n);
    // Con "todo el historial" la serie arranca en el mes del primer servicio realizado
    // (y muestra al menos los últimos 6 meses, para que el gráfico tenga forma).
    const sixMonthsAgo = (() => {
      const d = new Date(period.to + 'T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() - 5, 1);
      return d.toISOString().slice(0, 7);
    })();
    const firstDone = (completed.map(doneDate).sort()[0] || period.to).slice(0, 7);
    const firstKey = period.from
      ? period.from.slice(0, 7)
      : (firstDone < sixMonthsAgo ? firstDone : sixMonthsAgo);
    // Agrupación mensual de servicios realizados, efectivos y a tiempo
    const byMonth = monthsBetween(firstKey, period.to.slice(0, 7)).map((key) => {
      const ofMonth = completed.filter((o) => doneDate(o).startsWith(key));
      return {
        month: key,
        completed: ofMonth.length,
        // Servicios exitosos (evaluación "Sin insectos vivos") y realizados en la fecha programada:
        // los usa el gráfico "Servicios cumplidos por cliente" del tablero general.
        effective: ofMonth.filter((o) => efficacyOf(o.evaluation?.result) === 'effective').length,
        onTime: ofMonth.filter((o) => o.completedDate && o.completedDate <= o.scheduledDate).length,
      };
    });
    // Conteo por categoría de resultado de eficacia agronómica
    const results = { effective: 0, partial: 0, ineffective: 0, notEvaluated: 0 };
    for (const o of completed) {
      const ef = efficacyOf(o.evaluation?.result);
      results[ef || 'notEvaluated']++;
    }
    // Conteo por tipo de servicio realizado
    const byService = {};
    for (const o of completed) {
      const name = o.service?.name || o.workType || 'Otro';
      byService[name] = (byService[name] || 0) + 1;
    }
    return {
      completedOrders: completed.length,
      scheduledOrders: orders.filter((o) => (o.status === 'Programada' || o.status === 'En Ejecución') && inPeriod(String(o.scheduledDate || ''))).length,
      onTimeRate: completed.length ? Math.round((onDate.length / completed.length) * 1000) / 10 : null,
      averageSatisfaction: sat.length ? Math.round((sat.reduce((a, b) => a + b, 0) / sat.length) * 10) / 10 : null,
      evaluations: sat.length,
      results,
      byMonth,
      topServices: Object.entries(byService).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, quantity]) => ({ name, quantity })),
      completed,
    };
  };

  // Obtiene los IDs de la empresa y toda su red de sucursales subordinadas
  const ids = await branchIds(id);
  const own = await calculate(ids);
  let scope = 'company';
  let data = own;
  // Si la empresa no registra servicios previos (prospecto), se muestran datos agregados de la provincia
  if (own.completedOrders === 0) {
    // Prospecto: indicadores generales de la provincia (o de toda la empresa si no hay localidad).
    const provinceId = company.locality?.provinceId;
    let zoneIds = null;
    if (provinceId) {
      const inProvince = await companyRepository.findCompaniesInProvince(provinceId);
      zoneIds = inProvince.map((e) => e.id);
    }
    data = await calculate(zoneIds);
    scope = provinceId ? 'province' : 'general';
  }
  const { completed, ...indicators } = data;
  const newestFirst = (a, b) => doneDate(b).localeCompare(doneDate(a));
  const firstMonth = indicators.byMonth[0]?.month;
  return {
    company: { id: company.id, legalName: company.legalName },
    scope,
    months: indicators.byMonth.length,
    period: { type: period.type, from: period.from ?? (firstMonth ? firstMonth + '-01' : null), to: period.to },
    updatedAt: new Date().toISOString(),
    ...indicators,
    // El detalle de órdenes solo se muestra cuando son de la propia empresa.
    latestOrders: scope === 'company'
      ? [...completed].sort(newestFirst).slice(0, 5).map((o) => ({
          orderNumber: o.orderNumber, date: doneDate(o), service: o.service?.name || o.workType,
          result: o.evaluation?.result || null, satisfaction: o.evaluation?.customerSatisfaction || null,
        }))
      : [],
    // Todas las órdenes exitosas del período (solo de la propia empresa): respaldo para negociar.
    successfulOrders: scope === 'company'
      ? completed
        .filter((o) => efficacyOf(o.evaluation?.result) === 'effective')
        .sort(newestFirst)
        .map((o) => ({
          orderNumber: o.orderNumber,
          evaluationNumber: o.evaluation?.evaluationNumber || null,
          date: doneDate(o),
          service: o.service?.name || o.workType,
          onTime: Boolean(o.completedDate && o.completedDate <= o.scheduledDate),
          satisfaction: o.evaluation?.customerSatisfaction || null,
        }))
      : [],
  };
};
