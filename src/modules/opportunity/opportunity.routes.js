/**
 * Propósito general del módulo:
 * Definición de rutas HTTP / endpoints de la API REST para la gestión de oportunidades
 * comerciales (deals o seguimientos de ventas).
 *
 * Configuración de seguridad:
 * - La sesión y autenticación básica se exigen de forma global para toda la API en server.js (authenticateAll).
 * - En este router se configuran los controles de acceso específicos por rol (middleware requireAdmin).
 * - Las reglas de negocio detalladas y permisos de propiedad (vendedor asignado / creador) se delegan al servicio.
 */
// Rutas: Oportunidades.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as opportunities from './opportunity.controller.js';

// Inicialización del router de Express para el módulo de oportunidades
const router = Router();

// Alias para el middleware que restringe el acceso exclusivamente a administradores
const admin = requireAdmin;

// Listar oportunidades comerciales con soporte de filtros (estado, empresa, vendedor, paginación, etc.)
router.get('/opportunities', opportunities.list);

// Crear una nueva oportunidad comercial
router.post('/opportunities', opportunities.create);

// Restaurar una oportunidad previamente eliminada de forma lógica (soft delete) - Exclusivo administradores
router.post('/opportunities/:id/restore', admin, opportunities.restore);

// Obtener el detalle completo de una oportunidad por ID (incluye ítems y órdenes de servicio asociadas)
router.get('/opportunities/:id', opportunities.get);

// Actualizar los datos de una oportunidad comercial existente
router.put('/opportunities/:id', opportunities.update);

// Eliminar de forma lógica (soft delete) una oportunidad comercial
router.delete('/opportunities/:id', opportunities.remove);

export default router;
