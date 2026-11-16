/**
 * @file catalogItem.controller.js
 * @description Controlador HTTP para el módulo de ítems del catálogo (productos y servicios).
 * Gestiona las operaciones de consulta, creación, actualización y baja de artículos del catálogo.
 *
 * Implementa una política de visibilidad basada en roles para datos sensibles:
 * - Los costos internos de compra (`unitCost`, `costPerUnit`) solo son visibles para administradores.
 * - Para vendedores y otros roles, estos campos se filtran de las respuestas, mostrando únicamente los precios de venta.
 * Soporta endpoints polimórficos tanto para el catálogo completo como para consultas especializadas en servicios.
 */

import { asyncHandler, idParam } from '../../shared/utils/http.js';
import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as catalogItemService from './catalogItem.service.js';

// Ítems del catálogo (productos y servicios). /catalog y /products listan ambos
// tipos; /services solo servicios.
// El costo (lo que paga la empresa) es solo para la administración: el vendedor ve el precio.

/**
 * Elimina las propiedades de costo de un ítem para proteger información financiera confidencial.
 * @param {Object} item - Objeto del ítem del catálogo.
 * @returns {Object} Ítem sin los campos unitCost ni costPerUnit.
 */
const withoutCost = ({ unitCost, costPerUnit, ...rest }) => rest;

/**
 * Filtra los datos devueltos en función del rol del usuario que realiza la petición.
 * Si el usuario es administrador, devuelve los datos íntegros; de lo contrario, suprime los costos.
 *
 * @param {Object} req - Objeto de solicitud HTTP de Express.
 * @param {Object|Array<Object>} data - Ítem o lista de ítems a filtrar.
 * @returns {Object|Array<Object>} Datos con o sin costos según el rol.
 */
const forRole = (req, data) => (isAdmin(req) ? data : Array.isArray(data) ? data.map(withoutCost) : withoutCost(data));

/**
 * Fábrica de controladores para listar ítems del catálogo, permitiendo fijar un tipo específico de ítem.
 * @param {string|null} type - Tipo de ítem a filtrar ('servicio' o null para listar todos).
 * @returns {Function} Middleware/handler asíncrono de Express.
 */
const listOf = (type) => asyncHandler(async (req, res) => {
  const data = await catalogItemService.listCatalogItems(req.query, type);
  res.json({ data: forRole(req, data) });
});

/**
 * Lista todos los ítems del catálogo (productos y servicios combinados) aplicando filtros de búsqueda.
 * @route GET /catalog o GET /products
 */
export const list = listOf(null);

/**
 * Lista exclusivamente los ítems de tipo 'servicio' del catálogo.
 * @route GET /services
 */
export const listServices = listOf('servicio');

/**
 * Obtiene los detalles de un ítem del catálogo por su ID, aplicando el filtro de costos según rol.
 * @route GET /catalog/:id o GET /products/:id
 */
export const get = asyncHandler(async (req, res) => {
  const data = await catalogItemService.getCatalogItem(idParam(req));
  res.json({ data: forRole(req, data) });
});

/**
 * Fábrica de controladores para crear ítems del catálogo, permitiendo forzar el tipo de ítem creado.
 * @param {string|null} forcedType - Tipo forzado ('servicio' o null si se define en el body).
 * @returns {Function} Middleware/handler asíncrono de Express.
 */
const createOf = (forcedType) => asyncHandler(async (req, res) => {
  const result = await catalogItemService.createCatalogItem(req.body, forcedType);
  res.status(201).json(result);
});

/**
 * Registra un nuevo ítem en el catálogo (producto o servicio según los datos enviados en el cuerpo).
 * @route POST /catalog o POST /products
 */
export const create = createOf(null);

/**
 * Registra un nuevo ítem forzando su clasificación como 'servicio'.
 * @route POST /services
 */
export const createService = createOf('servicio');

/**
 * Actualiza los datos de un ítem existente en el catálogo a partir de su ID.
 * @route PUT /catalog/:id o PUT /products/:id
 */
export const update = asyncHandler(async (req, res) => {
  const data = await catalogItemService.updateCatalogItem(idParam(req), req.body);
  res.json({ message: 'Ítem actualizado', data });
});

/**
 * Elimina un ítem del catálogo según su ID.
 * @route DELETE /catalog/:id o DELETE /products/:id
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await catalogItemService.removeCatalogItem(idParam(req));
  res.json(result);
});
