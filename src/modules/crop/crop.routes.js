/**
 * Módulo: Cultivos (Crops) - Definición de Rutas
 * Descripción: Configura los endpoints de la API REST para la gestión de cultivos,
 * asociando middlewares de autorización por rol, control de caché y funciones del controlador.
 */

// Rutas: Cultivos.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import { cacheFor } from '../../shared/middlewares/security.middleware.js';
import * as crops from './crop.controller.js';

// Inicialización del router de Express
const router = Router();

// Alias para el middleware que restringe el acceso exclusivamente a usuarios con rol administrador
const admin = requireAdmin;

/**
 * Ruta para obtener el listado de todos los cultivos.
 * Accesible para cualquier usuario autenticado.
 * Aplica una caché HTTP de 300 segundos (5 minutos) para optimizar consultas repetitivas.
 */
router.get('/crops', cacheFor(300), crops.list);

/**
 * Ruta para dar de alta un nuevo cultivo en el sistema.
 * Protegida con el middleware de administrador (solo usuarios admin pueden crear cultivos).
 */
router.post('/crops', admin, crops.create);

export default router;
