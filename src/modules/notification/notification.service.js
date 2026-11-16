/**
 * @file notification.service.js
 * @description Capa de lógica de negocio para el módulo de notificaciones.
 * Administra la creación en segundo plano de notificaciones, listado y conteo de no leídas,
 * marcado como leídas, purga de historial y cálculo del resumen general de alertas operativas.
 */

import { Op } from 'sequelize';
import * as notificationRepository from './notification.repository.js';
import { Task, Promotion, ServiceEvaluation } from '../../shared/models/index.js';
import { notFound } from '../../shared/utils/http.js';


// Alta interna (desde otros servicios). Nunca interrumpe la operación principal.
/**
 * Crea una notificación para un usuario de manera segura.
 * Envuelto en un bloque try/catch para que cualquier fallo en el registro de la notificación
 * no interrumpa el flujo principal de la operación que lo invocó.
 * 
 * @param {string} userId - ID del usuario destinatario.
 * @param {string} type - Tipo o categoría del evento.
 * @param {string} message - Mensaje de la notificación (se trunca a 255 caracteres).
 * @param {string|null} [entity=null] - Nombre de la entidad asociada (ej. 'Task').
 * @param {string|number|null} [entityId=null] - Identificador de la entidad asociada.
 * @returns {Promise<Notification|null>} Registro creado o null en caso de omisión o error.
 */
export const createNotification = async (userId, type, message, entity = null, entityId = null) => {
  try {
    // Si no se especifica destinatario, no se genera notificación
    if (!userId) return null;
    return await notificationRepository.create({
      userId,
      type,
      message: String(message).slice(0, 255),
      entity,
      entityId: entityId !== null ? String(entityId) : null,
    });
  } catch (e) {
    // Registra una advertencia sin propagar el error al flujo llamador
    console.warn('[notificaciones] No se pudo registrar:', e.message);
    return null;
  }
};

// Cada usuario ve solo sus notificaciones.
/**
 * Lista las notificaciones de un usuario y calcula el total de no leídas en paralelo.
 * 
 * @param {string} userId - ID del usuario autenticado.
 * @param {Object} [query={}] - Filtros de consulta (ej. { unread: '1' }).
 * @returns {Promise<{ data: Notification[], unread: number }>} Notificaciones y contador de no leídas.
 */
export const listNotifications = async (userId, query = {}) => {
  // Comprueba si se solicita filtrar exclusivamente las no leídas
  const unreadOnly = query.unread === '1';
  // Ejecuta la consulta de registros y el conteo de no leídas en paralelo
  const [notifications, unread] = await Promise.all([
    notificationRepository.findAllByUser({ userId, unreadOnly }),
    notificationRepository.countUnreadByUser(userId),
  ]);
  return { data: notifications, unread };
};

/**
 * Marca una notificación individual como leída.
 * Verifica primero que la notificación exista y pertenezca al usuario solicitante.
 * 
 * @param {number|string} id - ID de la notificación.
 * @param {string} userId - ID del usuario propietario.
 * @returns {Promise<Notification>} Instancia actualizada de la notificación.
 * @throws {Error} Error 404 (notFound) si la notificación no existe o no pertenece al usuario.
 */
export const markNotificationRead = async (id, userId) => {
  const n = await notificationRepository.findOneByIdAndUser(id, userId);
  if (!n) throw notFound('Notificación');
  await notificationRepository.update(n, { isRead: true });
  return n;
};

/**
 * Marca todas las notificaciones pendientes de un usuario como leídas.
 * 
 * @param {string} userId - ID del usuario autenticado.
 * @returns {Promise<{ message: string }>} Mensaje informativo con la cantidad actualizada.
 */
export const markAllNotificationsRead = async (userId) => {
  const count = await notificationRepository.markAllReadForUser(userId);
  return { message: `${count} notificaciones marcadas como leídas` };
};

/**
 * Elimina las notificaciones leídas con más de 7 días de antigüedad para mantener limpia la tabla.
 * 
 * @param {string} userId - ID del usuario autenticado.
 * @returns {Promise<{ message: string }>} Mensaje indicando cuántas notificaciones fueron borradas.
 */
export const clearReadNotifications = async (userId) => {
  // Calcula la fecha límite restando 7 días en milisegundos (7 * 24 * 60 * 60 * 1000)
  const cutoffDate = new Date(Date.now() - 7 * 86400000);
  const count = await notificationRepository.clearReadOlderThan(userId, cutoffDate);
  return { message: `${count} notificaciones antiguas eliminadas` };
};

/**
 * Obtiene un resumen consolidado de alertas y tareas pendientes para el usuario:
 * - Cantidad de notificaciones no leídas.
 * - Cantidad de tareas vencidas (para administradores todas, para vendedores solo las creadas por él).
 * - Promociones vigentes próximas a vencer en los siguientes 7 días.
 * - Cantidad de evaluaciones de servicio con alertas críticas (solo administradores).
 * 
 * @param {string} userId - ID del usuario solicitante.
 * @param {Object} [options={}] - Opciones de consulta.
 * @param {boolean} [options.admin=false] - Indica si el usuario posee rol administrador.
 * @returns {Promise<Object>} Resumen consolidado de indicadores y alertas.
 */
export const getNotificationSummary = async (userId, { admin = false } = {}) => {
  // Fechas de referencia en formato YYYY-MM-DD
  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  // Consulta en paralelo todas las métricas necesarias para optimizar el tiempo de respuesta
  const [unreadCount, overdueTasksCount, expiringPromotions, alertEvaluationsCount] = await Promise.all([
    // 1. Notificaciones pendientes de lectura del usuario
    notificationRepository.countUnreadByUser(userId),

    // 2. Tareas en estado 'Pendiente' cuya fecha límite ya expiró respecto a hoy
    Task.count({
      where: {
        status: 'Pendiente',
        dueDate: { [Op.lt]: today },
        // Si no es admin, filtra únicamente las tareas creadas por el usuario
        ...(admin ? {} : { createdById: userId }),
      },
    }),

    // 3. Promociones actualmente activas que vencen dentro de los próximos 7 días
    Promotion.findAll({
      where: {
        // Vigentes que vencen en los próximos 7 días (la tabla no tiene columna de estado).
        startDate: { [Op.lte]: today },
        endDate: { [Op.gte]: today, [Op.lte]: nextWeek },
      },
      attributes: ['id', 'name', 'endDate'],
      limit: 5,
    }),

    // 4. Evaluaciones de servicio con problemas o refumigación (solo consultadas para administradores)
    admin ? ServiceEvaluation.count({
      where: {
        result: { [Op.in]: ['Con insectos vivos', 'Refumigación'] },
      },
    }) : Promise.resolve(0),
  ]);

  // Transforma y retorna los resultados calculando los días restantes de cada promoción
  return {
    unread: unreadCount,
    overdueTasksCount,
    expiringPromotions: expiringPromotions.map((p) => {
      // Diferencia en días entre la fecha de fin de la promoción y el día de hoy
      const msDiff = new Date(p.endDate).getTime() - new Date(today).getTime();
      const days = Math.max(0, Math.ceil(msDiff / 86400000));
      return { id: p.id, name: p.name, endDate: p.endDate, daysLeft: days };
    }),
    alertEvaluationsCount,
  };
};
