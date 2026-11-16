/**
 * @file company.repository.js
 * @description Capa de acceso a datos (repositorio) para el módulo de Empresas cliente.
 * Contiene consultas SQL/Sequelize para lectura, escritura, relaciones complejas (contactos,
 * localidades, cultivos), conteo de oportunidades abiertas mediante subconsultas,
 * navegación de árboles corporativos jerárquicos y métricas para tableros de control (dashboards).
 */

import { Op, literal } from 'sequelize';
import {
  sequelize, Company, Locality, Province, Contact, ContactPhone, User, Crop,
  ServiceOrder, ServiceEvaluation, CatalogItem,
} from '../../shared/models/index.js';
import { OPEN_STATUSES } from '../opportunity/opportunity.entity.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración base de relaciones para incluir en consultas:
 * - Localidad y su correspondiente Provincia
 * - Usuario creador (datos básicos)
 */
export const includeBase = [
  { model: Locality, as: 'locality', include: [{ model: Province, as: 'province' }] },
  { model: User, as: 'createdBy', attributes: ['idUser', 'fullName', 'role'] },
];

/**
 * Configuración extendida de relaciones:
 * Incluye la configuración base más los contactos asociados y sus teléfonos.
 */
export const includeWithContacts = [
  ...includeBase,
  { model: Contact, as: 'contacts', include: [{ model: ContactPhone, as: 'phones' }] },
];

/**
 * Consulta la lista de empresas aplicando filtros dinámicos, paginación y subconsulta de oportunidades abiertas.
 * 
 * @param {Object} params - Parámetros de filtrado y paginación
 * @param {string} [params.companyType] - Filtrar por rubro o tipo de empresa
 * @param {string} [params.localityId] - Filtrar por una localidad específica
 * @param {string[]} [params.localityIds] - Filtrar por conjunto de localidades
 * @param {string} [params.q] - Término de búsqueda para razón social, nombre de fantasía o CUIT
 * @param {boolean} [params.paranoid=true] - Si es false, incluye empresas eliminadas lógicamente
 * @param {number} [params.page] - Número de página para paginación
 * @param {number} [params.limit] - Cantidad de registros por página
 * @returns {Promise<Company[]|{count: number, rows: Company[]}>} Colección de empresas
 */
export const findAll = ({ companyType, localityId, localityIds, q, paranoid = true, page, limit }) => {
  const where = {};
  if (companyType) where.companyType = String(companyType);
  if (localityId) where.localityId = String(localityId);
  if (localityIds?.length) where.localityId = { [Op.in]: localityIds };
  // Búsqueda por coincidencia parcial en razón social, nombre comercial o CUIT
  if (q) {
    where[Op.or] = [
      { legalName: { [Op.like]: `%${q}%` } },
      { tradeName: { [Op.like]: `%${q}%` } },
      { cuit: { [Op.like]: `%${q}%` } },
    ];
  }
  // Aplica paginación y agrega la subconsulta para calcular oportunidades abiertas sin traer toda la tabla
  const queryOptions = applyPagination({
    where,
    paranoid,
    include: [
      ...includeBase,
      { model: Contact, as: 'contacts', required: false, include: [{ model: ContactPhone, as: 'phones' }] },
    ],
    attributes: {
      // Subconsulta correlacionada que cuenta oportunidades activas para la empresa
      include: [[literal(`(SELECT COUNT(*) FROM opportunities o WHERE o.company_id = Company.id AND o.deleted_at IS NULL AND o.status IN (${OPEN_STATUSES.map((e) => `'${e}'`).join(',')}))`), 'openOpportunities']],
    },
    order: [['legalName', 'ASC']],
  }, { page, limit });

  return Company.findAll(queryOptions);
};

/**
 * Busca una empresa por su clave primaria con opciones personalizadas.
 * 
 * @param {number|string} id - ID de la empresa
 * @param {Object} [options={}] - Opciones adicionales de Sequelize (include, paranoid, etc.)
 * @returns {Promise<Company|null>}
 */
export const findById = (id, options = {}) =>
  Company.findByPk(id, options);

/**
 * Obtiene el detalle exhaustivo de una empresa, incluyendo relaciones con contactos, teléfonos y cultivos.
 * 
 * @param {number|string} id - ID de la empresa
 * @param {Object} [options={}] - Opciones de carga
 * @param {boolean} [options.paranoid=true] - Si debe respetar el borrado lógico
 * @param {boolean} [options.withCrops=false] - Si debe incluir los cultivos sembrados
 * @param {boolean} [options.withPhoneDetails=true] - Si debe incluir los números de teléfono de los contactos
 * @returns {Promise<Company|null>}
 */
export const findByIdWithDetails = (id, { paranoid = true, withCrops = false, withPhoneDetails = true } = {}) => {
  const include = [
    ...includeBase,
    withPhoneDetails
      ? { model: Contact, as: 'contacts', include: [{ model: ContactPhone, as: 'phones' }] }
      : { model: Contact, as: 'contacts' },
    ...(withCrops ? [{ model: Crop, as: 'crops', through: { attributes: [] } }] : []),
  ];
  return Company.findByPk(id, { paranoid, include });
};

/**
 * Obtiene una empresa junto con los datos de su localidad (para heredar coordenadas o ubicación).
 * 
 * @param {number|string} id - ID de la empresa
 * @returns {Promise<Company|null>}
 */
export const findByIdWithLocality = (id) =>
  Company.findByPk(id, { include: [{ model: Locality, as: 'locality' }] });

/**
 * Busca una única empresa que cumpla con los criterios especificados en el objeto where.
 * 
 * @param {Object} where - Cláusula where de Sequelize
 * @param {Object} [options={}] - Opciones adicionales
 * @returns {Promise<Company|null>}
 */
export const findOne = (where, options = {}) =>
  Company.findOne({ where, ...options });

/**
 * Cuenta la cantidad de empresas existentes para un conjunto de IDs.
 * Utilizado para validar existencia masiva o comprobar jerarquías.
 * 
 * @param {number[]} ids - Lista de IDs a verificar
 * @param {Object} [transaction] - Objeto de transacción de Sequelize opcional
 * @returns {Promise<number>} Cantidad de registros encontrados
 */
export const countByIds = (ids, transaction) =>
  Company.count({ where: { id: ids }, transaction });

/**
 * Obtiene los IDs de las empresas subordinadas inmediatas a un conjunto de empresas padre.
 * 
 * @param {number[]} parentIds - Lista de IDs de empresas matrices
 * @returns {Promise<Company[]>} Lista de registros con únicamente el atributo 'id'
 */
export const findChildrenIds = (parentIds) =>
  Company.findAll({ where: { parentCompanyId: { [Op.in]: parentIds } }, attributes: ['id'] });

/**
 * Obtiene las empresas hijas o subordinadas junto con sus contactos completos.
 * 
 * @param {number|number[]} parentIds - Uno o más IDs de empresas padre
 * @returns {Promise<Company[]>}
 */
export const findChildrenWithContacts = (parentIds) =>
  Company.findAll({
    where: { parentCompanyId: Array.isArray(parentIds) ? { [Op.in]: parentIds } : parentIds },
    include: includeWithContacts,
    order: [['legalName', 'ASC']],
  });

/**
 * Busca todas las empresas que pertenecen a localidades de una provincia dada.
 * 
 * @param {number|string} provinceId - ID de la provincia
 * @returns {Promise<Company[]>} Lista de empresas con atributo 'id'
 */
export const findCompaniesInProvince = (provinceId) =>
  Company.findAll({
    include: [{ model: Locality, as: 'locality', where: { provinceId }, attributes: [] }],
    attributes: ['id'],
  });

/**
 * Inserta un nuevo registro de empresa en la base de datos.
 * 
 * @param {Object} data - Datos de la empresa
 * @param {Object} [options={}] - Opciones de Sequelize (ej: transaction)
 * @returns {Promise<Company>} Instancia creada
 */
export const create = (data, options = {}) =>
  Company.create(data, options);

/**
 * Actualiza los atributos de una instancia de empresa.
 * 
 * @param {Company} company - Instancia existente a modificar
 * @param {Object} data - Nuevos datos
 * @param {Object} [options={}] - Opciones de Sequelize
 * @returns {Promise<Company>} Instancia actualizada
 */
export const update = (company, data, options = {}) =>
  company.update(data, options);

/**
 * Ejecuta la baja lógica (soft delete) de una empresa estableciendo su campo deletedAt.
 * 
 * @param {Company} company - Instancia de la empresa
 * @returns {Promise<void>}
 */
export const destroy = (company) =>
  company.destroy();

/**
 * Restaura una empresa previamente dada de baja lógica (elimina el timestamp en deletedAt).
 * 
 * @param {Company} company - Instancia de la empresa dada de baja
 * @returns {Promise<void>}
 */
export const restore = (company) =>
  company.restore();

/**
 * Sincroniza la tabla intermedia de cultivos asociados a una empresa.
 * 
 * @param {Company} company - Instancia de la empresa
 * @param {number[]} cropIds - Array con los IDs de los cultivos seleccionados
 * @param {Object} [transaction] - Transacción Sequelize
 * @returns {Promise<void>}
 */
export const setCrops = (company, cropIds, transaction) =>
  company.setCrops(cropIds, { transaction });

/**
 * Consulta un usuario por su clave primaria.
 * 
 * @param {string|number} id - ID del usuario
 * @param {Object} [options={}] - Opciones adicionales
 * @returns {Promise<User|null>}
 */
export const findUserById = (id, options = {}) =>
  User.findByPk(String(id), options);

/**
 * Consulta un contacto por su ID primario.
 * 
 * @param {number|string} id - ID del contacto
 * @param {Object} [options={}] - Opciones adicionales
 * @returns {Promise<Contact|null>}
 */
export const findContactById = (id, options = {}) =>
  Contact.findByPk(id, options);

/**
 * Actualiza los datos de un contacto existente.
 * 
 * @param {Contact} contact - Instancia del contacto
 * @param {Object} data - Datos a actualizar
 * @param {Object} [options={}] - Opciones adicionales
 * @returns {Promise<Contact>}
 */
export const updateContact = (contact, data, options = {}) =>
  contact.update(data, options);

/**
 * Crea un nuevo contacto asociado a una empresa.
 * 
 * @param {Object} data - Datos del contacto
 * @param {Object} [options={}] - Opciones (ej: transaction)
 * @returns {Promise<Contact>}
 */
export const createContact = (data, options = {}) =>
  Contact.create(data, options);

/**
 * Registra un número telefónico vinculado a un contacto.
 * 
 * @param {Object} data - Datos del teléfono (número, tipo, contactId)
 * @param {Object} [options={}] - Opciones (ej: transaction)
 * @returns {Promise<ContactPhone>}
 */
export const createContactPhone = (data, options = {}) =>
  ContactPhone.create(data, options);

// Órdenes programadas o realizadas dentro del período (fromStr vacío = desde el principio).
/**
 * Genera una condición de rango de fechas para Sequelize.
 * 
 * @param {string} field - Nombre de la columna a evaluar
 * @param {string} fromStr - Fecha de inicio en formato ISO o YYYY-MM-DD
 * @param {string} toStr - Fecha de fin
 * @returns {Object} Expresión de operadores Sequelize
 */
const withinPeriod = (field, fromStr, toStr) => ({ [field]: { ...(fromStr ? { [Op.gte]: fromStr } : {}), [Op.lte]: toStr } });

/**
 * Obtiene las órdenes de servicio y evaluaciones de una o varias empresas en un rango temporal.
 * Utilizado para generar los gráficos y estadísticas del dashboard de clientes.
 * 
 * @param {Object} params - Parámetros de consulta
 * @param {number[]} [params.companyIds] - Lista de IDs de empresas (matriz y filiales)
 * @param {string} params.fromStr - Fecha de inicio del intervalo
 * @param {string} params.toStr - Fecha de fin del intervalo
 * @param {Object} [params.serviceWhere] - Filtros adicionales sobre el ítem de servicio
 * @returns {Promise<ServiceOrder[]>} Órdenes de servicio con sus evaluaciones y servicios incluidos
 */
export const findServiceOrdersForDashboard = ({ companyIds, fromStr, toStr, serviceWhere }) =>
  ServiceOrder.findAll({
    where: {
      ...(companyIds ? { companyId: { [Op.in]: companyIds } } : {}),
      [Op.or]: [withinPeriod('scheduledDate', fromStr, toStr), withinPeriod('completedDate', fromStr, toStr)],
    },
    include: [
      { model: ServiceEvaluation, as: 'evaluation', attributes: ['evaluationNumber', 'result', 'customerSatisfaction', 'evaluationDate'] },
      { model: CatalogItem, as: 'service', attributes: ['id', 'name', 'serviceType'], ...(serviceWhere ? { where: serviceWhere, required: true } : { required: false }) },
    ],
    attributes: ['id', 'orderNumber', 'scheduledDate', 'completedDate', 'status', 'workType', 'companyId'],
    order: [['scheduledDate', 'ASC']],
  });

/**
 * Ejecuta una función dentro de una transacción gestionada de Sequelize.
 * 
 * @param {Function} fn - Función asíncrona que recibe la transacción
 * @returns {Promise<any>} Resultado devuelto por la función ejecutada
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
