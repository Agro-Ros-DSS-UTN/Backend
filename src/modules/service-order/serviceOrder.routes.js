/**
 * Enrutador del módulo de Órdenes de Servicio.
 * Define los endpoints HTTP de la API REST para la administración y seguimiento de las órdenes de servicio,
 * incluyendo consulta, creación, modificación, baja lógica, restauración y evaluación técnica post-servicio.
 */
// Rutas: Órdenes de servicio (administración).
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as orders from './serviceOrder.controller.js';

const router = Router();

// Middleware de autorización: restringe el acceso exclusivamente a usuarios con rol administrador.
const admin = requireAdmin;

/**
 * GET /service-orders
 * Obtiene el listado de órdenes de servicio, permitiendo filtrar por estado, empresa, rango de fechas y paginación.
 */
router.get('/service-orders', admin, orders.list);

/**
 * GET /service-orders/:id
 * Obtiene el detalle completo de una orden de servicio específica (incluye productos aplicados, evaluación y visitas técnicas).
 */
router.get('/service-orders/:id', admin, orders.get);

/**
 * POST /service-orders
 * Crea una nueva orden de servicio vinculando empresa/cliente, servicio, técnicos asignados y productos aplicados.
 */
router.post('/service-orders', admin, orders.create);

/**
 * PUT /service-orders/:id
 * Actualiza los datos de una orden de servicio existente (fechas, estado, notas, técnicos y productos aplicados).
 */
router.put('/service-orders/:id', admin, orders.update);

/**
 * POST /service-orders/:id/evaluation
 * Guarda o actualiza la planilla de evaluación técnica post-tratamiento y la satisfacción del cliente.
 */
router.post('/service-orders/:id/evaluation', admin, orders.saveEvaluation);

/**
 * POST /service-orders/:id/restore
 * Restaura una orden de servicio que había sido dada de baja lógicamente (soft delete).
 */
router.post('/service-orders/:id/restore', admin, orders.restore);

/**
 * DELETE /service-orders/:id
 * Da de baja lógicamente una orden de servicio (soft delete), permitiendo su posterior restauración si fuera necesario.
 */
router.delete('/service-orders/:id', admin, orders.remove);

export default router;
