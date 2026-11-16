/**
 * @file province.controller.js
 * @description Controlador HTTP para el módulo de provincias.
 * Expone los endpoints de la API REST para consultar la lista de provincias
 * argentinas registradas en el sistema, utilizadas comúnmente en la gestión
 * de domicilios, sucursales y clientes.
 */

import { asyncHandler } from '../../shared/utils/http.js';
import * as provinceService from './province.service.js';

/**
 * Atiende las solicitudes para obtener el catálogo completo de provincias.
 * 
 * @route GET /provinces
 * @param {import('express').Request} req - Objeto de solicitud HTTP de Express
 * @param {import('express').Response} res - Objeto de respuesta HTTP de Express
 */
export const list = asyncHandler(async (req, res) => {
  // Consulta la lista de provincias a través del servicio correspondiente
  const data = await provinceService.listProvinces();
  // Retorna la respuesta en formato JSON con la propiedad 'data'
  res.json({ data });
});

