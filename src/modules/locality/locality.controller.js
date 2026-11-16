/**
 * Controlador de Localidades (Locality).
 * 
 * Este módulo contiene los manejadores de peticiones HTTP para el recurso Localidades.
 * Extrae los parámetros de la petición (query params, body, route params),
 * delega la lógica de negocio al servicio correspondiente y formatea las respuestas JSON.
 * Utiliza asyncHandler para capturar excepciones de manera automática y derivarlas al middleware de error.
 */

import { asyncHandler } from '../../shared/utils/http.js';
import * as localityService from './locality.service.js';

/**
 * Manejador para listar localidades según filtros de búsqueda (query parameters).
 * Retorna las localidades coincidentes en formato JSON.
 */
export const list = asyncHandler(async (req, res) => {
  const data = await localityService.listLocalities(req.query);
  res.json({ data });
});

/**
 * Manejador para obtener una localidad específica a través de su identificador (ID).
 * Responde con los datos de la localidad encontrada.
 */
export const get = asyncHandler(async (req, res) => {
  const data = await localityService.getLocality(req.params.id);
  res.json({ data });
});

/**
 * Manejador para dar de alta una nueva localidad.
 * Envía los datos del cuerpo de la petición al servicio y responde con status 201 (Created)
 * junto con el mensaje de confirmación y la localidad creada.
 */
export const create = asyncHandler(async (req, res) => {
  const data = await localityService.createLocality(req.body);
  res.status(201).json({ message: 'Localidad creada', data });
});

/**
 * Manejador para actualizar los datos de una localidad existente identificada por su ID.
 * Responde con mensaje de éxito y la información actualizada.
 */
export const update = asyncHandler(async (req, res) => {
  const data = await localityService.updateLocality(req.params.id, req.body);
  res.json({ message: 'Localidad actualizada', data });
});

/**
 * Manejador para eliminar una localidad del sistema mediante su ID.
 * Responde con el resultado emitido por el servicio (mensaje de confirmación).
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await localityService.removeLocality(req.params.id);
  res.json(result);
});
