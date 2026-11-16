/**
 * Repositorio de Datos para el módulo de Contactos (Contact).
 *
 * Encapsula todas las operaciones de acceso a la base de datos (CRUD) relacionadas
 * con los contactos de empresas y sus teléfonos vinculados, utilizando el ORM Sequelize.
 * Maneja transacciones, paginación, filtros de búsqueda y asociaciones de entidades.
 */

import { Op } from 'sequelize';
import { sequelize, Contact, ContactPhone, Company, Locality } from '../../shared/models/index.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración de carga ansiosa (eager loading) para incluir las entidades relacionadas del contacto:
 * - Empresa asociada con su localidad.
 * - Lista de números telefónicos asociados.
 */
export const includeContact = [
  { model: Company, as: 'company', attributes: ['id', 'legalName', 'localityId'], include: [{ model: Locality, as: 'locality', attributes: ['id', 'name'] }] },
  { model: ContactPhone, as: 'phones' },
];

/**
 * Obtiene una lista de contactos filtrada por empresa, término de búsqueda y paginación.
 * Permite buscar por coincidencia parcial en nombre completo, documento (DNI) o correo electrónico.
 *
 * @param {Object} params - Parámetros de consulta.
 * @param {number} [params.companyId] - ID de la empresa para filtrar contactos.
 * @param {string} [params.q] - Término de búsqueda textual.
 * @param {boolean} [params.paranoid=true] - Si es false, incluye contactos dados de baja lógica.
 * @param {number} [params.page] - Número de página para la paginación.
 * @param {number} [params.limit] - Cantidad de registros por página.
 * @returns {Promise<Contact[]>} Arreglo de instancias de contactos encontradas.
 */
export const findAll = ({ companyId, q, paranoid = true, page, limit }) => {
  const where = {};
  // Filtro por empresa
  if (companyId) where.companyId = companyId;
  // Filtro por coincidencia en nombre, DNI o email
  if (q) {
    where[Op.or] = [
      { fullName: { [Op.like]: `%${q}%` } },
      { nationalId: { [Op.like]: `%${q}%` } },
      { email: { [Op.like]: `%${q}%` } },
    ];
  }
  // Aplica paginación y orden alfabético por nombre
  const queryOptions = applyPagination({
    where,
    include: includeContact,
    order: [['fullName', 'ASC']],
    paranoid,
  }, { page, limit });

  return Contact.findAll(queryOptions);
};

/**
 * Busca un contacto por su clave primaria (ID) sin incluir relaciones complejas.
 *
 * @param {number|string} id - ID del contacto.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize (transacción, paranoid, etc.).
 * @returns {Promise<Contact|null>} Instancia encontrada o null.
 */
export const findById = (id, options = {}) =>
  Contact.findByPk(id, options);

/**
 * Busca un contacto por su clave primaria (ID) incluyendo sus detalles completos (empresa, localidad y teléfonos).
 *
 * @param {number|string} id - ID del contacto.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize.
 * @returns {Promise<Contact|null>} Instancia del contacto con relaciones cargadas o null.
 */
export const findByIdFull = (id, options = {}) =>
  Contact.findByPk(id, { include: includeContact, ...options });

/**
 * Busca el primer contacto que cumpla con los criterios especificados en el objeto de condiciones `where`.
 *
 * @param {Object} where - Condiciones de búsqueda de Sequelize.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize.
 * @returns {Promise<Contact|null>} Instancia encontrada o null.
 */
export const findOne = (where, options = {}) =>
  Contact.findOne({ where, ...options });

/**
 * Inserta un nuevo registro de contacto en la base de datos.
 *
 * @param {Object} data - Datos del contacto a persistir.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Contact>} Contacto recién creado.
 */
export const create = (data, options = {}) =>
  Contact.create(data, options);

/**
 * Actualiza los campos de una instancia existente de Contacto.
 *
 * @param {Contact} contact - Instancia del contacto a actualizar.
 * @param {Object} data - Nuevos valores a asignar.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Contact>} Contacto actualizado.
 */
export const update = (contact, data, options = {}) =>
  contact.update(data, options);

/**
 * Realiza la baja lógica (soft delete) de un contacto.
 *
 * @param {Contact} contact - Instancia del contacto a dar de baja.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<void>}
 */
export const destroy = (contact, options = {}) =>
  contact.destroy(options);

/**
 * Restaura un contacto que fue dado de baja lógica previamente.
 *
 * @param {Contact} contact - Instancia del contacto a restaurar.
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<void>}
 */
export const restore = (contact, options = {}) =>
  contact.restore(options);

/**
 * Reemplaza en una transacción todos los números de teléfono asociados a un contacto.
 * Elimina los teléfonos anteriores e inserta la nueva lista en bloque (bulkCreate).
 *
 * @param {number} contactId - Identificador del contacto.
 * @param {string[]} numbers - Lista de números de teléfono a asociar.
 * @param {Object} transaction - Transacción de base de datos activa.
 * @returns {Promise<void>}
 */
export const replacePhones = async (contactId, numbers, transaction) => {
  // Elimina los teléfonos existentes del contacto
  await ContactPhone.destroy({ where: { contactId }, transaction });
  // Inserta los nuevos números si la lista no está vacía
  if (numbers.length) {
    await ContactPhone.bulkCreate(numbers.map((number) => ({ contactId, number })), { transaction });
  }
};

/**
 * Inserta un registro individual de teléfono para un contacto.
 *
 * @param {Object} data - Datos del teléfono ({ contactId, number }).
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<ContactPhone>} Teléfono creado.
 */
export const createPhone = (data, options = {}) =>
  ContactPhone.create(data, options);

/**
 * Busca una empresa por su ID (utilizado para validar la existencia de la empresa asociada).
 *
 * @param {number} companyId - ID de la empresa.
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<Company|null>} Empresa encontrada o null.
 */
export const findCompanyById = (companyId, options = {}) =>
  Company.findByPk(companyId, options);

/**
 * Ejecuta una función callback dentro de una transacción atómica administrada por Sequelize.
 *
 * @param {Function} fn - Función asíncrona que recibe la transacción.
 * @returns {Promise<*>} Resultado devuelto por la función callback.
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
