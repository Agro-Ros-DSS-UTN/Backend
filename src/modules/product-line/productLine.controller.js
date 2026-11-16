/**
 * Propósito general del módulo:
 * Controlador HTTP para el módulo de Líneas de Producto (`ProductLine`).
 *
 * Responsabilidades:
 * - Recibir y gestionar las solicitudes entrantes (requests) y respuestas (responses) de la API REST.
 * - Extraer parámetros de ruta (ID) y datos del cuerpo (body) de las peticiones.
 * - Delegar la lógica de negocio y persistencia en la capa de servicio (`productLineService`).
 * - Enviar respuestas en formato JSON estandarizado con los códigos de estado HTTP pertinentes (200 OK, 201 Created).
 * - Utilizar el wrapper `asyncHandler` para atrapar excepciones y redirigirlas al middleware global de manejo de errores.
 */

import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as productLineService from './productLine.service.js';

/**
 * Obtiene la lista completa de líneas de producto disponibles en el sistema.
 * Ruta: GET /product-lines
 */
export const list = asyncHandler(async (req, res) => {
  const data = await productLineService.listProductLines();
  res.json({ data });
});

/**
 * Obtiene el detalle de una línea de producto específica mediante su ID.
 * Incluye los productos/servicios asociados pertenecientes a dicha línea.
 * Ruta: GET /product-lines/:id
 */
export const get = asyncHandler(async (req, res) => {
  const data = await productLineService.getProductLine(idParam(req));
  res.json({ data });
});

/**
 * Registra una nueva línea de producto en el sistema.
 * Responde con código de estado HTTP 201 (Created) y los datos de la línea generada.
 * Ruta: POST /product-lines
 */
export const create = asyncHandler(async (req, res) => {
  const data = await productLineService.createProductLine(req.body);
  res.status(201).json({ message: 'Línea creada', data });
});

/**
 * Actualiza los datos de una línea de producto existente identificada por su ID.
 * Responde con código HTTP 200 y la información actualizada.
 * Ruta: PUT /product-lines/:id
 */
export const update = asyncHandler(async (req, res) => {
  const data = await productLineService.updateProductLine(idParam(req), req.body);
  res.json({ message: 'Línea actualizada', data });
});

/**
 * Elimina una línea de producto identificada por su ID.
 * Valida previamente a nivel de servicio que no tenga productos asociados para evitar inconsistencias.
 * Ruta: DELETE /product-lines/:id
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await productLineService.removeProductLine(idParam(req));
  res.json(result);
});
