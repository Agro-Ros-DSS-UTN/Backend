/**
 * @file objective.controller.js
 * @description Controlador HTTP para el módulo de objetivos comerciales.
 * Maneja las peticiones de creación, consulta, edición y eliminación de objetivos
 * asignados a vendedores, controlando permisos según el rol del usuario (administrador o vendedor)
 * y coordinando el cálculo de avance real de cada meta con la capa de servicio.
 */

import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as objectiveService from './objective.service.js';

// Re-exporta funciones auxiliares de serialización y normalización desde el servicio
// para su reutilización en otros módulos si es necesario.
export { normalizeObjectiveType, serializeObjective } from './objective.service.js';

/**
 * Lista los objetivos comerciales aplicando los filtros recibidos por query params.
 * Si el usuario no es administrador, la consulta se restringe automáticamente a sus propios objetivos.
 * Además, calcula el porcentaje y estado de cumplimiento actual de cada objetivo.
 */
export const list = asyncHandler(async (req, res) => {
  const data = await objectiveService.listObjectives(req.query, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Obtiene el detalle de un objetivo comercial específico mediante su ID de ruta.
 * Verifica los permisos de acceso (un vendedor solo puede ver sus propios objetivos)
 * y calcula el progreso actual respecto a la meta.
 */
export const get = asyncHandler(async (req, res) => {
  const data = await objectiveService.getObjective(idParam(req), {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Crea y asigna un nuevo objetivo comercial.
 * Asigna al usuario autenticado como creador del objetivo (`currentUserId`).
 * Retorna estado HTTP 201 Created con el objetivo creado.
 */
export const create = asyncHandler(async (req, res) => {
  const data = await objectiveService.createObjective(req.body, {
    currentUserId: req.user.idUser,
  });
  res.status(201).json({ message: 'Objetivo asignado', data });
});

/**
 * Actualiza los datos de un objetivo comercial existente (descripción, fechas, meta o relaciones).
 */
export const update = asyncHandler(async (req, res) => {
  const data = await objectiveService.updateObjective(idParam(req), req.body);
  res.json({ message: 'Objetivo actualizado', data });
});

/**
 * Elimina un objetivo comercial y limpia sus relaciones en cascada (empresas, ítems, promociones).
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await objectiveService.removeObjective(idParam(req));
  res.json(result);
});
