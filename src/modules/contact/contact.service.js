/**
 * Módulo de Servicio para la gestión de Contactos (Contact).
 *
 * Contiene la lógica de negocio para:
 * - Altas, consultas, modificaciones, bajas lógicas y restauraciones de contactos.
 * - Validación de permisos basada en roles (admin) y zonas geográficas asignadas a vendedores.
 * - Búsqueda transparente por clave numérica primaria (ID) o documento nacional de identidad (DNI).
 * - Sincronización transaccional de teléfonos asociados (múltiples teléfonos por contacto).
 * - Mapeo y serialización con compatibilidad para versiones anteriores del frontend (v1).
 */

import * as contactRepository from './contact.repository.js';
import { badRequest, forbidden, notFound, pick, toInt } from '../../shared/utils/http.js';
import { required, text } from '../../shared/utils/validation.js';
import { isLocalityInZone } from '../user/user.service.js';

/**
 * Evalúa si el usuario autenticado tiene permisos para editar un contacto específico.
 * Se autoriza si:
 * 1. El usuario es administrador.
 * 2. El contacto no está asociado a ninguna empresa.
 * 3. El usuario es quien creó la empresa a la que pertenece el contacto.
 * 4. La localidad de la empresa pertenece a la zona comercial asignada al vendedor.
 *
 * @param {Object} auth - Contexto de autenticación ({ admin, currentUserId }).
 * @param {Object} contact - Instancia o datos del contacto a evaluar.
 * @returns {Promise<boolean>} True si tiene autorización, false en caso contrario.
 */
const canEditContact = async ({ admin, currentUserId } = {}, contact) => {
  if (admin) return true;
  if (!contact.companyId) return true;
  const company = await contactRepository.findCompanyById(contact.companyId);
  if (!company) return true;
  if (company.createdById === currentUserId) return true;
  if (company.localityId && (await isLocalityInZone(currentUserId, company.localityId))) return true;
  return false;
};

/**
 * Transforma una entidad o instancia Sequelize de Contacto a un objeto JSON estandarizado.
 * Extrae y normaliza los números de teléfono, datos de la empresa asociada y provee
 * alias retrocompatibles con la versión anterior de la API (pantallas v1).
 *
 * @param {Object} c - Instancia o registro del contacto a serializar.
 * @returns {Object|null} Objeto serializado con los datos del contacto o null si no se proveyó contacto.
 */
export const serializeContact = (c) => {
  if (!c) return null;
  // Convierte la instancia Sequelize a objeto plano si es aplicable
  const j = typeof c.toJSON === 'function' ? c.toJSON() : c;
  // Normaliza el arreglo de teléfonos a un array simple de strings
  const phones = Array.isArray(j.phones) ? j.phones.map((t) => (typeof t === 'string' ? t : t.number)) : [];
  // Mapea la información básica de la empresa asociada
  const company = j.company ? { id: j.company.id, legalName: j.company.legalName, companyName: j.company.legalName } : null;
  return {
    id: j.id,
    fullName: j.fullName,
    nationalId: j.nationalId ?? null,
    jobTitle: j.jobTitle ?? null,
    email: j.email ?? null,
    isPrimary: Boolean(j.isPrimary),
    notes: j.notes ?? null,
    companyId: j.companyId ?? null,
    company: company?.legalName ?? null,
    phones,
    phone: phones[0] ?? null,
    createdAt: j.createdAt ?? null,
    deletedAt: j.deletedAt ?? null,
    locality: j.company?.locality?.name ?? null, // la ubicación es la de su empresa
    addedAt: j.createdAt ?? null,
    // compatibilidad con las pantallas que usan la forma v1
    docNumber: j.nationalId ?? null,
    clientType: j.jobTitle ?? null,
    note: j.notes ?? null,
    clientCompanyId: j.companyId ?? null,
    ClientCompany: company,
    ClientPhones: phones.map((number) => ({ phoneNumber: number })),
  };
};

/**
 * Limpia, mapea alias y valida los atributos del contacto enviados en la petición.
 * Da soporte a nombres de campos de versiones previas (docNumber, clientType, note, clientCompanyId).
 *
 * @param {Object} body - Objeto con datos recibidos en el request.
 * @returns {Object} Objeto con los atributos filtrados, saneados y validados.
 */
const contactData = (body) => {
  // Homogeneiza nombres de propiedades para compatibilidad v1 / v2
  const b = {
    ...body,
    nationalId: body.nationalId !== undefined ? body.nationalId : body.docNumber,
    jobTitle: body.jobTitle !== undefined ? body.jobTitle : body.clientType,
    notes: body.notes !== undefined ? body.notes : body.note,
    companyId: body.companyId !== undefined ? body.companyId : body.clientCompanyId,
  };
  // Filtra exclusivamente las propiedades admitidas por el modelo
  const d = pick(b, ['fullName', 'nationalId', 'jobTitle', 'email', 'isPrimary', 'notes', 'companyId']);
  // Validaciones y normalizaciones de texto y tipos
  if (d.fullName !== undefined) d.fullName = text(d.fullName, 'fullName', 150);
  if (d.nationalId !== undefined) d.nationalId = text(d.nationalId, 'nationalId', 20);
  if (d.jobTitle !== undefined) d.jobTitle = text(d.jobTitle, 'jobTitle', 50);
  if (d.email !== undefined) d.email = text(d.email, 'email', 150);
  if (d.notes !== undefined) d.notes = text(d.notes, 'notes', 5000);
  if (d.isPrimary !== undefined) d.isPrimary = Boolean(d.isPrimary);
  if (d.companyId !== undefined) {
    d.companyId = d.companyId ? toInt(d.companyId) : null;
    if (Number.isNaN(d.companyId)) throw badRequest('companyId no es válido');
  }
  return d;
};

/**
 * Extrae y normaliza los números de teléfono presentes en el payload.
 * Soporta tanto arrays de números/objetos (`phones`) como un único teléfono (`phone`).
 *
 * @param {Object} body - Cuerpo de la petición.
 * @returns {Array|undefined} Arreglo con los números extraídos o undefined si no se enviaron.
 */
const phonesOf = (body) => {
  if (Array.isArray(body.phones)) return body.phones.map((t) => (typeof t === 'object' ? t?.number : t));
  if (body.phone !== undefined) return [body.phone];
  return undefined;
};

/**
 * Persiste los números de teléfono del contacto reemplazando los existentes.
 * Elimina duplicados, filtra valores vacíos y valida la longitud máxima de cada teléfono.
 *
 * @param {number} contactId - ID del contacto al que pertenecen los teléfonos.
 * @param {Array|undefined} listing - Lista de números de teléfono a almacenar.
 * @param {Object} transaction - Transacción de Sequelize activa.
 * @returns {Promise<void>}
 */
const savePhones = async (contactId, listing, transaction) => {
  if (listing === undefined) return;
  // Sanea cada número y descarta duplicados mediante un Set
  const clean = [...new Set(listing.map((t) => text(t, 'phone', 30)).filter(Boolean))];
  await contactRepository.replacePhones(contactId, clean, transaction);
};

// /contacts/:id es numérico; por compatibilidad también acepta el DNI.
/**
 * Busca un contacto admitiendo de forma indistinta su ID numérico primario
 * o su número de documento nacional de identidad (nationalId / DNI).
 *
 * @param {string|number} param - ID o número de documento a buscar.
 * @param {Object} [opts={}] - Opciones de búsqueda para Sequelize.
 * @returns {Promise<Contact|null>} Instancia encontrada o null.
 */
const search = async (param, opts = {}) => {
  const n = toInt(param);
  // Si es un número entero válido en un rango razonable de ID, busca por clave primaria
  if (n && !Number.isNaN(n) && n > 0 && n < 100000000) {
    const c = await contactRepository.findById(n, opts);
    if (c) return c;
  }
  if (!param) return null;
  // Si no se encontró por ID o el parámetro es alfanumérico, busca por nationalId (DNI)
  return contactRepository.findOne({ nationalId: String(param) }, opts);
};

/**
 * Lista los contactos registrados en el sistema aplicando filtros de búsqueda y paginación.
 *
 * @param {Object} query - Parámetros de consulta (companyId, q, page, limit, includeDeleted).
 * @param {Object} [auth={}] - Contexto de autenticación ({ admin }).
 * @returns {Promise<Object[]>} Lista de contactos serializados.
 */
export const listContacts = async (query = {}, { admin } = {}) => {
  const companyId = query.companyId ? toInt(query.companyId) : undefined;
  const q = String(query.q || '').trim();
  // Solo los administradores pueden visualizar contactos dados de baja lógica
  const paranoid = !(admin && query.includeDeleted === '1');
  const contacts = await contactRepository.findAll({
    companyId,
    q,
    paranoid,
    page: query.page,
    limit: query.limit,
  });
  return contacts.map(serializeContact);
};

/**
 * Obtiene la información completa de un contacto a partir de su ID o DNI.
 *
 * @param {string|number} idOrNationalId - ID o DNI del contacto.
 * @returns {Promise<Object>} Contacto serializado con detalles de empresa y teléfonos.
 * @throws {NotFoundError} Si el contacto no existe.
 */
export const getContact = async (idOrNationalId) => {
  const c = await search(idOrNationalId, { include: contactRepository.includeContact });
  if (!c) throw notFound('Contacto');
  return serializeContact(c);
};

/**
 * Crea un nuevo contacto en el sistema dentro de una transacción.
 * Valida la existencia de la empresa asociada, comprueba permisos por zona geográfica
 * y persiste sus teléfonos asociados.
 *
 * @param {Object} body - Datos del contacto a registrar.
 * @param {Object|null} [auth=null] - Contexto de usuario ({ admin, currentUserId }).
 * @returns {Promise<Object>} Contacto creado con todos sus datos y teléfonos serializados.
 */
export const createContact = async (body = {}, auth = null) => {
  const d = contactData(body);
  // Compatibilidad: si no viene fullName pero sí name o surname, los concatena
  if (!d.fullName && (body.name || body.surname)) d.fullName = text(`${body.name || ''} ${body.surname || ''}`, 'fullName', 150);
  required(d, ['fullName']);
  // Verifica la existencia de la empresa asociada si fue proporcionada
  if (d.companyId && !(await contactRepository.findCompanyById(d.companyId))) {
    throw badRequest('La empresa indicada no existe', { companyId: 'missing' });
  }
  // Misma regla que al editar: el vendedor carga contactos en empresas suyas o de su zona.
  if (auth && d.companyId && !(await canEditContact(auth, { companyId: d.companyId }))) {
    throw forbidden('No tenés permiso para agregar contactos a esta empresa');
  }
  // Ejecuta la creación del contacto y guardado de teléfonos en una transacción atómica
  const id = await contactRepository.runTransaction(async (transaction) => {
    const c = await contactRepository.create(d, { transaction });
    await savePhones(c.id, phonesOf(body), transaction);
    return c.id;
  });
  // Recupera el contacto completo con sus relaciones para la respuesta
  const full = await contactRepository.findByIdFull(id);
  return serializeContact(full);
};

/**
 * Actualiza los datos de un contacto existente y actualiza sus teléfonos asociados.
 * Valida permisos de edición sobre la empresa actual y sobre la nueva empresa en caso de traslado.
 *
 * @param {string|number} idOrNationalId - ID o DNI del contacto a modificar.
 * @param {Object} body - Campos y teléfonos a actualizar.
 * @param {Object} [auth={}] - Contexto de autenticación del usuario en sesión.
 * @returns {Promise<Object>} Contacto actualizado y serializado.
 */
export const updateContact = async (idOrNationalId, body = {}, auth = {}) => {
  const c = await search(idOrNationalId);
  if (!c) throw notFound('Contacto');
  // Verifica si el usuario tiene permiso para modificar contactos de esta empresa
  if (auth && !(await canEditContact(auth, c))) {
    throw forbidden('No tenés permiso para modificar los contactos de esta empresa');
  }
  const d = contactData(body);
  if (d.fullName === null) throw badRequest('El nombre no puede quedar vacío');
  // Si se está cambiando de empresa o asignando una empresa, se valida su existencia y permisos
  if (d.companyId) {
    const targetCompany = await contactRepository.findCompanyById(d.companyId);
    if (!targetCompany) {
      throw badRequest('La empresa indicada no existe', { companyId: 'missing' });
    }
    // Si cambia de empresa y el usuario no es admin, debe ser su creador o tener asignada la zona de la nueva empresa
    if (d.companyId !== c.companyId && auth && !auth.admin) {
      const allowed = targetCompany.createdById === auth.currentUserId ||
        (targetCompany.localityId && (await isLocalityInZone(auth.currentUserId, targetCompany.localityId)));
      if (!allowed) {
        throw forbidden('No tenés permiso para asociar contactos a esa empresa');
      }
    }
  }
  // Actualiza los datos y la lista de teléfonos en una transacción atómica
  await contactRepository.runTransaction(async (transaction) => {
    await contactRepository.update(c, d, { transaction });
    await savePhones(c.id, phonesOf(body), transaction);
  });
  const full = await contactRepository.findByIdFull(c.id);
  return serializeContact(full);
};

// Baja lógica: el contacto deja de aparecer pero sus oportunidades conservan la referencia.
/**
 * Realiza la baja lógica (soft delete) de un contacto.
 * El contacto queda oculto en listas normales pero se mantiene la integridad referencial
 * histórica en órdenes de servicio u oportunidades previas.
 *
 * @param {string|number} idOrNationalId - ID o DNI del contacto.
 * @returns {Promise<{ message: string }>} Mensaje de confirmación.
 */
export const removeContact = async (idOrNationalId) => {
  const c = await search(idOrNationalId);
  if (!c) throw notFound('Contacto');
  await contactRepository.destroy(c);
  return { message: 'Contacto dado de baja' };
};

/**
 * Restaura un contacto previamente dado de baja lógica.
 *
 * @param {string|number} id - ID del contacto a restaurar.
 * @returns {Promise<Object>} Contacto restaurado y serializado.
 */
export const restoreContact = async (id) => {
  const c = await contactRepository.findById(toInt(id), { paranoid: false });
  if (!c) throw notFound('Contacto');
  await contactRepository.restore(c);
  return serializeContact(c);
};
