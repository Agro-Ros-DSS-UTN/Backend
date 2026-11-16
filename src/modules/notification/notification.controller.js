/**
 * @file notification.controller.js
 * @description Controlador HTTP para el módulo de notificaciones.
 * Gestiona las peticiones de los usuarios autenticados para listar notificaciones,
 * consultar el resumen de alertas y pendientes, marcar notificaciones como leídas
 * y depurar notificaciones antiguas.
 */

import { asyncHandler, idParam } from '../../shared/utils/http.js';
import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as notificationService from './notification.service.js';

// Re-exporta la función de creación de notificaciones para que otros módulos
// puedan crear notificaciones directamente a través del controlador/servicio si lo requieren.
export { createNotification } from './notification.service.js';

/**
 * Lista las notificaciones pertenecientes al usuario autenticado.
 * Soporta filtros a través de query params (ej. ?unread=1 para ver solo las pendientes).
 */
export const list = asyncHandler(async (req, res) => {
  const result = await notificationService.listNotifications(req.user.idUser, req.query);
  res.json(result);
});

/**
 * Obtiene un resumen consolidado de métricas y alertas relevantes para el usuario:
 * notificaciones no leídas, tareas vencidas, promociones próximas a vencer
 * y evaluaciones con alertas (en caso de ser administrador).
 */
export const summary = asyncHandler(async (req, res) => {
  const data = await notificationService.getNotificationSummary(req.user.idUser || req.user.id, {
    admin: isAdmin(req),
  });
  res.json({ data });
});

/**
 * Marca una notificación individual específica como leída,
 * asegurando que pertenezca al usuario autenticado.
 */
export const markRead = asyncHandler(async (req, res) => {
  const data = await notificationService.markNotificationRead(idParam(req), req.user.idUser);
  res.json({ message: 'Notificación leída', data });
});

/**
 * Marca todas las notificaciones pendientes del usuario autenticado como leídas.
 */
export const markAllRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsRead(req.user.idUser);
  res.json(result);
});

/**
 * Elimina las notificaciones leídas del usuario autenticado que tengan más de 7 días de antigüedad.
 */
export const clearRead = asyncHandler(async (req, res) => {
  const result = await notificationService.clearReadNotifications(req.user.idUser);
  res.json(result);
});
