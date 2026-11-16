/**
 * @file notification.routes.js
 * @description Definición de rutas y endpoints Express para el módulo de notificaciones.
 * Mapea las URLs correspondientes a cada acción del controlador de notificaciones.
 */

// Rutas: Notificaciones.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import * as notifications from './notification.controller.js';

const router = Router();

// GET /notifications - Lista las notificaciones del usuario autenticado (soporta ?unread=1)
router.get('/notifications', notifications.list);

// GET /notifications/summary - Retorna el resumen de alertas y pendientes (tareas vencidas, promociones, etc.)
router.get('/notifications/summary', notifications.summary);

// PATCH /notifications/read - Marca todas las notificaciones pendientes del usuario como leídas
router.patch('/notifications/read', notifications.markAllRead);

// PATCH /notifications/:id/read - Marca una notificación específica como leída
router.patch('/notifications/:id/read', notifications.markRead);

// DELETE /notifications/read - Elimina las notificaciones leídas de más de 7 días de antigüedad
router.delete('/notifications/read', notifications.clearRead);

export default router;
