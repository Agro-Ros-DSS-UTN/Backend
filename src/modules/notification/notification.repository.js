/**
 * @file notification.repository.js
 * @description Capa de acceso a datos (repositorio) para el modelo Notification.
 * Encapsula las operaciones y consultas directas contra la base de datos a través de Sequelize.
 */

import { Op } from 'sequelize';
import { Notification } from '../../shared/models/index.js';

/**
 * Inserta un nuevo registro de notificación en la base de datos.
 * @param {Object} data - Datos de la notificación a crear.
 * @returns {Promise<Notification>} Notificación persistida.
 */
export const create = (data) =>
  Notification.create(data);

/**
 * Obtiene las notificaciones pertenecientes a un usuario específico.
 * @param {Object} params - Parámetros de búsqueda.
 * @param {string} params.userId - Identificador del usuario.
 * @param {boolean} [params.unreadOnly] - Si es true, filtra únicamente las notificaciones no leídas.
 * @returns {Promise<Notification[]>} Listado de notificaciones ordenadas por fecha descendente (máx. 100).
 */
export const findAllByUser = ({ userId, unreadOnly }) => {
  const where = { userId };
  // Si se solicita únicamente no leídas, agrega la condición isRead: false
  if (unreadOnly) where.isRead = false;
  return Notification.findAll({
    where,
    order: [['occurredAt', 'DESC']],
    limit: 100,
  });
};

/**
 * Cuenta la cantidad total de notificaciones no leídas que tiene un usuario.
 * @param {string} userId - Identificador del usuario.
 * @returns {Promise<number>} Cantidad de notificaciones no leídas.
 */
export const countUnreadByUser = (userId) =>
  Notification.count({ where: { userId, isRead: false } });

/**
 * Busca una notificación por su ID garantizando que pertenezca al usuario indicado.
 * @param {number|string} id - Identificador de la notificación.
 * @param {string} userId - Identificador del usuario propietario.
 * @returns {Promise<Notification|null>} Notificación encontrada o null.
 */
export const findOneByIdAndUser = (id, userId) =>
  Notification.findOne({ where: { id, userId } });

/**
 * Actualiza los campos de una instancia existente de notificación.
 * @param {Notification} notification - Instancia del modelo a actualizar.
 * @param {Object} data - Campos y valores a actualizar.
 * @returns {Promise<Notification>} Notificación actualizada.
 */
export const update = (notification, data) =>
  notification.update(data);

/**
 * Marca masivamente como leídas todas las notificaciones pendientes de un usuario.
 * @param {string} userId - Identificador del usuario.
 * @returns {Promise<number>} Cantidad de notificaciones modificadas.
 */
export const markAllReadForUser = async (userId) => {
  const [n] = await Notification.update(
    { isRead: true },
    { where: { userId, isRead: false } }
  );
  return n;
};

/**
 * Elimina de forma permanente las notificaciones de un usuario que ya fueron leídas
 * y cuya fecha de ocurrencia sea anterior a la fecha de corte especificada.
 * @param {string} userId - Identificador del usuario.
 * @param {Date} cutoffDate - Fecha límite antes de la cual se eliminarán los registros leídos.
 * @returns {Promise<number>} Cantidad de notificaciones eliminadas.
 */
export const clearReadOlderThan = (userId, cutoffDate) =>
  Notification.destroy({
    where: {
      userId,
      isRead: true,
      occurredAt: { [Op.lt]: cutoffDate },
    },
  });
