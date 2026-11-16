/**
 * Repositorio / Capa de Acceso a Datos: Oportunidades Comerciales.
 *
 * Centraliza las consultas a la base de datos (utilizando Sequelize ORM) para la entidad `Opportunity`:
 * - Consultas con filtros dinámicos, paginación y subconsultas de conteo.
 * - Carga ansiosa (eager loading) de relaciones: empresas, usuarios, contactos, ítems del catálogo,
 *   actividades de seguimiento y órdenes de servicio.
 * - Operaciones de creación, actualización, eliminación lógica (soft delete) y restauración.
 * - Gestión de relaciones N:M con ítems cotizados y soporte de transacciones de base de datos.
 */
import { Op } from 'sequelize';
import {
  sequelize, Opportunity, Company, User, Contact, Activity, CatalogItem, ServiceOrder,
} from '../../shared/models/index.js';
import { OPEN_STATUSES } from './opportunity.entity.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración estándar de asociaciones para carga ansiosa básica de una oportunidad:
 * incluye la empresa cliente, el vendedor responsable (owner) y la persona de contacto.
 */
export const includeOpportunity = [
  { model: Company, as: 'company', attributes: ['id', 'legalName', 'localityId'], paranoid: false },
  { model: User, as: 'owner', attributes: ['idUser', 'fullName', 'role'] },
  { model: Contact, as: 'contact', attributes: ['id', 'fullName', 'nationalId'], paranoid: false },
];

/**
 * Consulta y lista oportunidades comerciales con filtros dinámicos, control de permisos y paginación.
 *
 * @param {object} params - Criterios de búsqueda y contexto de usuario.
 * @returns {Promise<Opportunity[]>} Listado de oportunidades que cumplen los filtros.
 */
export const findAll = ({ status, open, companyId, forActivity, admin, currentUserId, userId, limit, page, paranoid = true }) => {
  const where = {};
  if (status) where.status = status;
  if (open) where.status = { [Op.in]: OPEN_STATUSES };
  if (companyId) where.companyId = companyId;
  // Para registrar una actividad, el vendedor necesita ver las oportunidades
  // abiertas de la empresa aunque estén a nombre de otro vendedor.
  if (!admin && !forActivity) {
    where[Op.or] = [{ userId: currentUserId }, { userId: null }];
  } else if (admin && userId) {
    where.userId = String(userId);
  }
  // Se aplican opciones de paginación y atributos calculados (conteo de actividades asociadas)
  const queryOptions = applyPagination({
    where,
    include: includeOpportunity,
    attributes: {
      include: [[sequelize.literal('(SELECT COUNT(*) FROM activities a WHERE a.opportunity_id = Opportunity.id)'), 'activityCount']],
    },
    order: [['lastActivityAt', 'DESC'], ['id', 'DESC']],
    paranoid,
  }, { page, limit });

  return Opportunity.findAll(queryOptions);
};

/**
 * Busca una oportunidad por su clave primaria sin incluir relaciones adicionales.
 */
export const findById = (id, options = {}) =>
  Opportunity.findByPk(id, options);

/**
 * Busca una oportunidad por su clave primaria incluyendo relaciones básicas (empresa, dueño, contacto).
 */
export const findByIdWithSummary = (id) =>
  Opportunity.findByPk(id, { include: includeOpportunity });

/**
 * Busca una oportunidad por su ID con todas sus relaciones anidadas completas:
 * empresa, dueño, contacto, ítems cotizados con sus cantidades, actividades ordenadas por fecha y órdenes de servicio.
 */
export const findByIdFull = (id) =>
  Opportunity.findByPk(id, {
    include: [
      ...includeOpportunity,
      { model: CatalogItem, as: 'items', attributes: ['id', 'name', 'type'], through: { attributes: ['quantity'] } },
      { model: Activity, as: 'activities', include: [{ model: User, as: 'author', attributes: ['idUser', 'fullName'] }] },
      { model: ServiceOrder, as: 'serviceOrders', attributes: ['id', 'orderNumber', 'status', 'scheduledDate'] },
    ],
    order: [[{ model: Activity, as: 'activities' }, 'occurredAt', 'DESC']],
  });

/**
 * Obtiene la oportunidad abierta más reciente de una empresa determinada.
 */
export const findLatestOpenForCompany = ({ companyId, admin, currentUserId, transaction }) =>
  Opportunity.findOne({
    where: {
      companyId,
      status: { [Op.in]: OPEN_STATUSES },
      ...(admin ? {} : { [Op.or]: [{ userId: currentUserId }, { userId: null }] }),
    },
    order: [['lastActivityAt', 'DESC']],
    transaction,
  });

/**
 * Crea e inserta un nuevo registro de oportunidad comercial en la base de datos.
 */
export const create = (data, options = {}) =>
  Opportunity.create(data, options);

/**
 * Actualiza los campos de una instancia existente de oportunidad.
 */
export const update = (opportunity, data, options = {}) =>
  opportunity.update(data, options);

/**
 * Elimina lógicamente una oportunidad comercial (soft delete).
 */
export const destroy = (opportunity, options = {}) =>
  opportunity.destroy(options);

/**
 * Restaura una oportunidad previamente eliminada por soft delete.
 */
export const restore = (opportunity, options = {}) =>
  opportunity.restore(options);

/**
 * Reemplaza los ítems del catálogo asociados a una oportunidad, actualizando sus cantidades.
 * Elimina las relaciones previas y reasocia los nuevos ítems dentro de una transacción.
 */
export const replaceItems = async (opportunity, rows, transaction) => {
  await opportunity.setItems([], { transaction });
  for (const f of rows) {
    await opportunity.addItem(f.itemId, { through: { quantity: f.quantity }, transaction });
  }
};

/**
 * Cuenta la cantidad de ítems del catálogo existentes para una lista de identificadores.
 */
export const countCatalogItemsByIds = (ids, transaction) =>
  CatalogItem.count({ where: { id: { [Op.in]: ids } }, transaction });

/**
 * Busca una empresa por su clave primaria.
 */
export const findCompanyById = (companyId, options = {}) =>
  Company.findByPk(companyId, options);

/**
 * Busca un contacto por su clave primaria.
 */
export const findContactById = (contactId, options = {}) =>
  Contact.findByPk(contactId, options);

/**
 * Busca un usuario por su clave primaria (idUser).
 */
export const findUserById = (userId, options = {}) =>
  User.findByPk(userId, options);

/**
 * Cuenta cuántas actividades registradas en una oportunidad pertenecen a usuarios distintos al actual.
 * Se utiliza para validar si un vendedor tiene permitido eliminar la oportunidad.
 */
export const countOtherUsersActivities = (opportunityId, currentUserId) =>
  Activity.count({
    where: {
      opportunityId,
      userId: { [Op.ne]: currentUserId },
    },
  });

/**
 * Ejecuta una operación dentro de una transacción administrada de Sequelize.
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);
