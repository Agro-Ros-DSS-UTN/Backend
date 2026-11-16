/**
 * @file promotion.controller.js
 * @description Controlador HTTP para el módulo de promociones.
 * Gestiona las solicitudes y respuestas de los endpoints relacionados con la consulta,
 * creación, actualización y eliminación de promociones y sus beneficios asociados.
 */

import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as promotionService from './promotion.service.js';

/**
 * Obtiene el listado de promociones disponibles.
 * Permite filtrar por parámetros de consulta (query params), tales como promociones activas y paginación.
 * 
 * @route GET /promotions
 */
export const list = asyncHandler(async (req, res) => {
  // Consulta las promociones aplicando los filtros recibidos en la query
  const data = await promotionService.listPromotions(req.query);
  res.json({ data });
});

/**
 * Obtiene los detalles completos de una promoción específica a partir de su ID.
 * 
 * @route GET /promotions/:id
 */
export const get = asyncHandler(async (req, res) => {
  // Extrae y valida el parámetro de ID de la solicitud y obtiene la promoción
  const data = await promotionService.getPromotion(idParam(req));
  res.json({ data });
});

/**
 * Registra una nueva promoción en el sistema.
 * Asocia automáticamente la promoción al usuario autenticado actual.
 * 
 * @route POST /promotions
 */
export const create = asyncHandler(async (req, res) => {
  // Invoca el servicio de creación pasando el cuerpo de la petición y el ID del usuario en sesión
  const data = await promotionService.createPromotion(req.body, {
    currentUserId: req.user.idUser,
  });
  // Retorna respuesta 201 Created con el mensaje de éxito y la entidad creada
  res.status(201).json({ message: 'Promoción creada', data });
});

/**
 * Actualiza los datos o asociaciones de una promoción existente identificada por su ID.
 * 
 * @route PUT /promotions/:id
 */
export const update = asyncHandler(async (req, res) => {
  // Ejecuta la actualización con los datos provistos en el body
  const data = await promotionService.updatePromotion(idParam(req), req.body);
  res.json({ message: 'Promoción actualizada', data });
});

/**
 * Elimina una promoción y sus relaciones asociadas según su ID.
 * 
 * @route DELETE /promotions/:id
 */
export const remove = asyncHandler(async (req, res) => {
  // Ejecuta la eliminación en cascada de la promoción
  const result = await promotionService.removePromotion(idParam(req));
  res.json(result);
});

