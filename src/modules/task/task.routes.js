/**
 * Enrutador del módulo de Tareas (Tasks).
 * Define los endpoints REST para la gestión y seguimiento de tareas en el sistema CRM:
 * consulta con filtros y permisos de visibilidad, creación, edición, finalización, cambios de estado y baja.
 */
// Rutas: Tareas.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import * as tasks from './task.controller.js';

const router = Router();

/**
 * GET /tasks
 * Obtiene el listado de tareas visibles para el usuario autenticado (con filtros de estado, empresa o asignado).
 */
router.get('/tasks', tasks.list);

/**
 * POST /tasks
 * Registra una nueva tarea con sus usuarios responsables y asociaciones correspondientes.
 */
router.post('/tasks', tasks.create);

/**
 * GET /tasks/:id
 * Obtiene el detalle completo de una tarea específica por su ID.
 */
router.get('/tasks/:id', tasks.get);

/**
 * PUT /tasks/:id
 * Actualiza los campos y los usuarios asignados a una tarea existente.
 */
router.put('/tasks/:id', tasks.update);

/**
 * PATCH /tasks/:id/complete
 * Marca directamente una tarea como completada/finalizada.
 */
router.patch('/tasks/:id/complete', tasks.complete);

/**
 * PATCH /tasks/:id/status
 * Actualiza el estado de una tarea (ej. Pendiente, Finalizada, Cancelada).
 */
router.patch('/tasks/:id/status', tasks.changeStatus);

/**
 * DELETE /tasks/:id
 * Elimina una tarea y sus asignaciones correspondientes de la base de datos.
 */
router.delete('/tasks/:id', tasks.remove);

export default router;
