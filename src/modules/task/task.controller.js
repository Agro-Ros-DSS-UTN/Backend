/**
 * Controlador del módulo de Tareas (Tasks).
 * Capa de transporte HTTP que recibe las solicitudes de la API REST, extrae parámetros de consulta,
 * identificadores de ruta, datos del cuerpo de la petición y contexto de seguridad del usuario autenticado,
 * invocando los métodos del servicio de tareas y retornando las respuestas JSON correspondientes.
 */
import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as taskService from './task.service.js';

// Re-exporta la función para serializar tareas permitiendo su reutilización en otros módulos
export { serializeTask } from './task.service.js';

/**
 * Extrae y encapsula la información de identidad y privilegios del usuario autenticado en la petición actual.
 * 
 * @param {import('express').Request} req - Petición HTTP de Express con la sesión del usuario.
 * @returns {{ admin: boolean, currentUserId: string|number, currentUserFullName: string }} Objeto de contexto de autorización.
 */
const authOf = (req) => ({
  admin: isAdmin(req),
  currentUserId: req.user.idUser,
  currentUserFullName: req.user.fullName,
});

/**
 * GET /tasks
 * Obtiene el listado de tareas visibles para el usuario autenticado (con filtros de estado, empresa, o asignaciones).
 */
export const list = asyncHandler(async (req, res) => {
  const data = await taskService.listTasks(req.query, authOf(req));
  res.json({ data });
});

/**
 * GET /tasks/:id
 * Obtiene el detalle completo de una tarea identificada por su ID, validando permisos de acceso.
 */
export const get = asyncHandler(async (req, res) => {
  const data = await taskService.getTask(idParam(req), authOf(req));
  res.json({ data });
});

/**
 * POST /tasks
 * Registra una nueva tarea con sus usuarios asignados y relaciones asociadas (empresa, contacto, actividad).
 * Responde con código de estado HTTP 201 Created.
 */
export const create = asyncHandler(async (req, res) => {
  const { data, sync } = await taskService.createTask(req.body, authOf(req));
  res.status(201).json({ message: 'Tarea creada', data, sync });
});

/**
 * PUT /tasks/:id
 * Modifica los datos principales y la lista de asignados de una tarea existente.
 */
export const update = asyncHandler(async (req, res) => {
  const { data, sync } = await taskService.updateTask(idParam(req), req.body, authOf(req));
  res.json({ message: 'Tarea actualizada', data, sync });
});

/**
 * PATCH /tasks/:id/complete
 * Marca una tarea como finalizada registrando quién la completó y la fecha/hora actual.
 */
export const complete = asyncHandler(async (req, res) => {
  const data = await taskService.completeTask(idParam(req), authOf(req));
  res.json({ message: 'Tarea finalizada', data });
});

/**
 * PATCH /tasks/:id/status
 * Actualiza el estado de una tarea (ej. Pendiente, Finalizada, Cancelada), gestionando transiciones válidas.
 */
export const changeStatus = asyncHandler(async (req, res) => {
  const result = await taskService.changeTaskStatus(idParam(req), req.body, authOf(req));
  res.json(result);
});

/**
 * DELETE /tasks/:id
 * Elimina una tarea y sus registros de asignaciones dependientes en la base de datos.
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await taskService.removeTask(idParam(req), authOf(req));
  res.json(result);
});
