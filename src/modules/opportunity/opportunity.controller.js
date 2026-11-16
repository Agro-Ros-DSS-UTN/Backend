/**
 * Controlador HTTP: Oportunidades Comerciales.
 *
 * Expone las acciones del ciclo de vida de una oportunidad comercial dentro del embudo de ventas
 * (prospección, contacto, cotización, cierre ganado o perdido):
 * - Listado con filtros y paginación según el rol del usuario.
 * - Obtención de detalles con historial de actividades, productos y órdenes asociadas.
 * - Creación, actualización, eliminación lógica y restauración de oportunidades.
 *
 * Utiliza `asyncHandler` para capturar errores asíncronos y delegarlos al middleware centralizado de errores.
 */
import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as opportunityService from './opportunity.service.js';

// Re-exportación de utilidades del servicio para compatibilidad con otros módulos (ej. actividades)
export { includeOpportunity, serializeOpportunity, createOpportunity } from './opportunity.service.js';

/**
 * Obtiene el listado de oportunidades según los filtros de búsqueda proporcionados en la query.
 * Los administradores pueden visualizar todas las oportunidades o filtrar por vendedor;
 * los vendedores acceden solo a las suyas o a las oportunidades abiertas relevantes.
 */
export const list = asyncHandler(async (req, res) => {
  const data = await opportunityService.listOpportunities(req.query, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Obtiene la información detallada de una oportunidad comercial por su ID.
 * Incluye datos de la empresa, contacto, responsable, ítems cotizados y actividades registradas.
 */
export const get = asyncHandler(async (req, res) => {
  const data = await opportunityService.getOpportunity(idParam(req), {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Registra una nueva oportunidad comercial en el sistema.
 * Asigna automáticamente el creador y, si no se especifica responsable, se asigna al usuario actual.
 */
export const create = asyncHandler(async (req, res) => {
  const data = await opportunityService.createNewOpportunity(req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.status(201).json({ message: 'Oportunidad creada', data });
});

/**
 * Actualiza los datos, estado (ej. de Prospecto a Cotizado), montos o productos de una oportunidad existente.
 */
export const update = asyncHandler(async (req, res) => {
  const data = await opportunityService.updateOpportunity(idParam(req), req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ message: 'Oportunidad actualizada', data });
});

/**
 * Realiza la baja lógica (soft delete) de una oportunidad comercial.
 * Valida que un vendedor solo pueda eliminar sus propias oportunidades si ningún otro usuario interactuó con ellas.
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await opportunityService.removeOpportunity(idParam(req), {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json(result);
});

/**
 * Restaura una oportunidad comercial previamente eliminada mediante borrado lógico.
 */
export const restore = asyncHandler(async (req, res) => {
  const data = await opportunityService.restoreOpportunity(idParam(req));
  res.json({ message: 'Oportunidad restaurada', data });
});
