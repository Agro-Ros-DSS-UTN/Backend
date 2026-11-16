/**
 * @file search.controller.js
 * @description Controlador para el módulo de búsqueda global del sistema.
 * Gestiona las peticiones HTTP para buscar de forma transversal en entidades clave
 * (empresas, contactos, oportunidades, tareas y órdenes de servicio), aplicando
 * restricciones según el rol del usuario autenticado.
 */

import { asyncHandler } from '../../shared/utils/http.js';
import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as searchService from './search.service.js';

/**
 * Controlador para la búsqueda global.
 * 
 * Lee el término de búsqueda y el límite opcional desde la query string (`req.query`),
 * determina si el usuario tiene rol de vendedor o administrador para filtrar datos sensibles,
 * invoca el servicio de búsqueda transversal y retorna los resultados consolidados.
 * 
 * @route GET /api/search?q=:termino&limit=:limite
 * @param {import('express').Request} req - Objeto de solicitud HTTP de Express.
 * @param {import('express').Response} res - Objeto de respuesta HTTP de Express.
 */
export const search = asyncHandler(async (req, res) => {
  // Determina si el usuario es vendedor (si no es admin, se asume perfil de vendedor/comercial)
  const isSeller = !isAdmin(req);

  // Ejecuta la búsqueda unificada a través del servicio, pasando los filtros y contexto de usuario
  const result = await searchService.globalSearch(req.query.q, {
    limit: req.query.limit,
    isSeller,
    currentUserId: req.user?.idUser || req.user?.id,
  });

  // Retorna los resultados formateados en un objeto con propiedad data
  res.json({ data: result });
});
