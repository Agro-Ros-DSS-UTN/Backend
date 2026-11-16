/**
 * Módulo: Cultivos (Crops) - Controlador
 * Descripción: Maneja las peticiones HTTP entrantes relacionadas con los cultivos,
 * coordinando las respuestas de la API con los servicios correspondientes de la capa de negocio.
 */

import { asyncHandler } from '../../shared/utils/http.js';
import * as cropService from './crop.service.js';

/**
 * Obtiene la lista completa de todos los cultivos registrados.
 * 
 * @route GET /crops
 * @param {import('express').Request} req - Objeto de solicitud de Express.
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @returns {Promise<void>} Responde con un objeto JSON conteniendo el array de cultivos en la propiedad 'data'.
 */
export const list = asyncHandler(async (req, res) => {
  // Llama al servicio para obtener todos los cultivos disponibles
  const data = await cropService.listCrops();
  // Devuelve la respuesta en formato JSON con código de estado 200 por defecto
  res.json({ data });
});

/**
 * Crea un nuevo registro de cultivo a partir de los datos recibidos en el cuerpo de la solicitud.
 * 
 * @route POST /crops
 * @param {import('express').Request} req - Objeto de solicitud de Express con los datos del cultivo en req.body.
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @returns {Promise<void>} Responde con estado 201 (Created), mensaje de éxito y el cultivo creado.
 */
export const create = asyncHandler(async (req, res) => {
  // Envía los datos del cuerpo de la petición al servicio para validación y persistencia
  const data = await cropService.createCrop(req.body);
  // Responde con estado HTTP 201 (Created), mensaje descriptivo y la entidad creada
  res.status(201).json({ message: 'Cultivo creado', data });
});
