/**
 * @file activity.controller.js
 * @description Controlador HTTP para el módulo de actividades (interacciones comerciales y visitas técnicas).
 * Gestiona las peticiones de creación, consulta, actualización, eliminación y descarga de adjuntos
 * de las actividades, abstrayendo la capa HTTP y delegando la lógica de negocio al servicio correspondiente.
 * Determina el contexto de autorización del usuario (rol de administrador y su identificador).
 */

import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as activityService from './activity.service.js';

// Reexporta la función de serialización para que otros módulos puedan transformar entidades de actividad
export { serializeActivity } from './activity.service.js';

/**
 * Obtiene la lista de actividades aplicando filtros de búsqueda y paginación.
 * Los usuarios no administradores solo ven sus propias actividades, mientras que los administradores
 * pueden consultar las de cualquier vendedor o aplicar filtros globales.
 * @route GET /activities
 */
export const list = asyncHandler(async (req, res) => {
  const data = await activityService.listActivities(req.query, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Obtiene los detalles de una actividad específica a partir de su ID.
 * Verifica permisos de acceso (dueño o administrador).
 * @route GET /activities/:id
 */
export const get = asyncHandler(async (req, res) => {
  const data = await activityService.getActivity(idParam(req), {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Registra una nueva actividad (CUU01).
 * Soporta deduplicación por UUID de cliente (soporte offline), creación de oportunidad en línea,
 * guardado de adjuntos (fotos, audios, documentos) y generación automática de tareas de seguimiento.
 * @route POST /activities
 */
export const create = asyncHandler(async (req, res) => {
  const { status, payload } = await activityService.createActivity(req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.status(status).json(payload);
});

/**
 * Actualiza los datos de una actividad existente y gestiona el agregado o remoción de adjuntos.
 * Valida que el usuario tenga permisos para modificar el registro.
 * @route PUT /activities/:id
 */
export const update = asyncHandler(async (req, res) => {
  const data = await activityService.updateActivity(idParam(req), req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ message: 'Actividad actualizada', data });
});

/**
 * Elimina una actividad y sus elementos dependientes (adjuntos eliminados y tareas desvinculadas).
 * Requiere permisos de propietario o administrador.
 * @route DELETE /activities/:id
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await activityService.removeActivity(idParam(req), {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json(result);
});

/**
 * Recupera el contenido en base64 (Data URL) de un archivo adjunto perteneciente a una actividad.
 * Configura encabezados de caché privada en el navegador por 1 hora para optimizar el rendimiento.
 * @route GET /attachments/:id
 */
export const getAttachment = asyncHandler(async (req, res) => {
  const data = await activityService.getActivityAttachment(idParam(req), {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.json({ data });
});
