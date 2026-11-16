/**
 * @file company.controller.js
 * @description Controlador HTTP para el módulo de Empresas cliente.
 * Recibe las solicitudes HTTP, extrae parámetros de ruta, query y cuerpo,
 * gestiona el contexto de autenticación y autorización del usuario actual,
 * e invoca a los métodos correspondientes de la capa de servicio.
 */

import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as companyService from './company.service.js';

// Re-exportación de la función de serialización para uso de otros módulos
export { serializeCompany } from './company.service.js';

/**
 * Endpoint para listar empresas con filtros y paginación opcional.
 * Considera el rol del usuario para restringir o habilitar la visibilidad de registros.
 * 
 * @route GET /companies
 */
export const list = asyncHandler(async (req, res) => {
  const data = await companyService.listCompanies(req.query, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Endpoint para obtener el detalle de una empresa específica por su ID.
 * 
 * @route GET /companies/:id
 */
export const get = asyncHandler(async (req, res) => {
  const data = await companyService.getCompany(idParam(req), { admin: isAdmin(req) });
  res.json({ data });
});

/**
 * Endpoint para consultar la jerarquía o árbol organizacional de una empresa.
 * Retorna la empresa matriz y sus dependencias (regiones, subsedes, etc.).
 * 
 * @route GET /companies/:id/tree
 */
export const tree = asyncHandler(async (req, res) => {
  const data = await companyService.getCompanyTree(idParam(req));
  res.json({ data });
});

/**
 * Endpoint para dar de alta una nueva empresa en el sistema.
 * Asocia automáticamente el usuario autenticado como creador si no se especifica otro.
 * 
 * @route POST /companies
 */
export const create = asyncHandler(async (req, res) => {
  const result = await companyService.createCompany(req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.status(201).json({ message: 'Empresa registrada', ...result });
});

/**
 * Endpoint para actualizar los datos de una empresa existente.
 * Valida permisos de modificación según rol o autoría.
 * 
 * @route PUT /companies/:id
 */
export const update = asyncHandler(async (req, res) => {
  const data = await companyService.updateCompany(idParam(req), req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ message: 'Empresa actualizada', data });
});

/**
 * Endpoint para dar de baja una empresa (baja lógica o física según dependencias).
 * 
 * @route DELETE /companies/:id
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await companyService.removeCompany(idParam(req));
  res.json(result);
});

/**
 * Endpoint para restaurar una empresa previamente dada de baja lógica.
 * 
 * @route POST /companies/:id/restore
 */
export const restore = asyncHandler(async (req, res) => {
  const data = await companyService.restoreCompany(idParam(req));
  res.json({ message: 'Empresa restaurada', data });
});

/**
 * Endpoint para obtener las métricas y datos de actividad (dashboard) de una empresa.
 * Incluye órdenes de servicio, evaluaciones y estadísticas de satisfacción.
 * 
 * @route GET /companies/:id/dashboard
 */
export const dashboard = asyncHandler(async (req, res) => {
  const data = await companyService.getCompanyDashboard(idParam(req), req.query);
  res.json({ data });
});
