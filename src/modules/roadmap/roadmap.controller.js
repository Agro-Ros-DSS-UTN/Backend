/**
 * @file roadmap.controller.js
 * @description Controlador HTTP para el módulo de hojas de ruta (Roadmaps) y sus paradas asociadas.
 * Expone las acciones necesarias para gestionar el ciclo de vida completo de un recorrido o ruta:
 * creación, consulta, actualización, inicio, finalización, agregado de paradas ad-hoc y eliminación,
 * aplicando el contexto de autorización del usuario autenticado.
 */

import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as roadmapService from './roadmap.service.js';

// Re-exporta las funciones de serialización desde el servicio para facilitar su consumo externo
export { serializeStop, serializeRoadmap } from './roadmap.service.js';

/**
 * Extrae y empaqueta el contexto de autenticación y permisos del usuario desde la solicitud HTTP.
 * 
 * @param {import('express').Request} req - Objeto de solicitud HTTP de Express.
 * @returns {{ admin: boolean, currentUserId: string }} Objeto con bandera de administrador e ID del usuario autenticado.
 */
const authOf = (req) => ({
  admin: isAdmin(req),
  currentUserId: req.user.idUser,
});

/**
 * Obtiene la lista de hojas de ruta filtradas según los parámetros de consulta y permisos del usuario.
 * 
 * @route GET /roadmaps
 * @param {import('express').Request} req - Objeto de solicitud HTTP (admite query params: userId, status, page, limit).
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const list = asyncHandler(async (req, res) => {
  // Consulta las hojas de ruta pasando los filtros de query y los datos de autenticación del usuario
  const data = await roadmapService.listRoadmaps(req.query, authOf(req));
  res.json({ data });
});

/**
 * Obtiene el detalle completo de una hoja de ruta específica por su identificador.
 * 
 * @route GET /roadmaps/:id
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el parámetro de ruta 'id'.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const get = asyncHandler(async (req, res) => {
  // Obtiene la hoja de ruta solicitada verificando permisos de acceso
  const data = await roadmapService.getRoadmap(idParam(req), authOf(req));
  res.json({ data });
});

/**
 * Crea una nueva hoja de ruta junto con sus paradas planificadas opcionales.
 * 
 * @route POST /roadmaps
 * @param {import('express').Request} req - Objeto de solicitud HTTP con los datos de la hoja de ruta en el body.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const create = asyncHandler(async (req, res) => {
  // Crea la hoja de ruta a través del servicio y devuelve respuesta con código HTTP 201 (Created)
  const data = await roadmapService.createRoadmap(req.body, authOf(req));
  res.status(201).json({ message: 'Hoja de ruta creada', data });
});

/**
 * Actualiza los datos generales de una hoja de ruta existente y/o sus paradas planificadas.
 * 
 * @route PUT /roadmaps/:id
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el ID en params y datos a actualizar en body.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const update = asyncHandler(async (req, res) => {
  // Actualiza la hoja de ruta según las reglas de negocio correspondientes
  const data = await roadmapService.updateRoadmap(idParam(req), req.body, authOf(req));
  res.json({ message: 'Hoja de ruta actualizada', data });
});

/**
 * Actualiza el estado o las notas de una parada individual dentro de una hoja de ruta.
 * 
 * @route PATCH /stops/:id
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el ID de la parada en params y cambios en body.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const updateStop = asyncHandler(async (req, res) => {
  // Modifica los datos de la parada asegurando que pertenezca a la ruta del usuario o que sea admin
  const data = await roadmapService.updateRoadmapStop(idParam(req), req.body, authOf(req));
  res.json({ message: 'Parada actualizada', data });
});

/**
 * Marca el inicio de una hoja de ruta, cambiando su estado a 'en_curso' y registrando la fecha/hora real de inicio.
 * 
 * @route PUT /roadmaps/:id/start
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el ID de la hoja de ruta en params.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const start = asyncHandler(async (req, res) => {
  // Pone en marcha la hoja de ruta
  const data = await roadmapService.startRoadmap(idParam(req), authOf(req));
  res.json({ message: 'Hoja de ruta iniciada', data });
});

/**
 * Da por finalizada una hoja de ruta, cambiando su estado a 'finalizada' y registrando la fecha/hora real de fin.
 * 
 * @route PUT /roadmaps/:id/complete
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el ID de la hoja de ruta en params.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const complete = asyncHandler(async (req, res) => {
  // Concluye la hoja de ruta
  const data = await roadmapService.completeRoadmap(idParam(req), authOf(req));
  res.json({ message: 'Hoja de ruta finalizada', data });
});

/**
 * Agrega una parada no planificada (ad-hoc) sobre la marcha a una hoja de ruta existente.
 * 
 * @route POST /roadmaps/:id/stops
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el ID de la hoja de ruta en params y la parada en body.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const addStop = asyncHandler(async (req, res) => {
  // Registra la nueva parada en el recorrido y devuelve código HTTP 201 (Created)
  const data = await roadmapService.addRoadmapStop(idParam(req), req.body, authOf(req));
  res.status(201).json({ message: 'Parada agregada', data });
});

/**
 * Elimina una hoja de ruta del sistema junto con todas sus paradas asociadas.
 * 
 * @route DELETE /roadmaps/:id
 * @param {import('express').Request} req - Objeto de solicitud HTTP con el ID de la hoja de ruta en params.
 * @param {import('express').Response} res - Objeto de respuesta HTTP.
 */
export const remove = asyncHandler(async (req, res) => {
  // Procede a eliminar la hoja de ruta verificando que el usuario tenga privilegios suficientes
  const result = await roadmapService.removeRoadmap(idParam(req), authOf(req));
  res.json(result);
});

