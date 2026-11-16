/**
 * Módulo: Dashboard - Definición de Rutas
 * Descripción: Configura los endpoints del tablero administrativo de la plataforma,
 * aplicando controles de acceso basados en roles de usuario (administrador).
 */

// Rutas: Tablero general (administración).
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as dashboard from './dashboard.controller.js';

// Inicialización del router de Express para el dashboard
const router = Router();

// Middleware de autorización que restringe el acceso únicamente a administradores
const admin = requireAdmin;

/**
 * Ruta para obtener todas las estadísticas y métricas generales del tablero.
 * Protegida con autenticación global y permiso exclusivo para rol 'administrador'.
 * Invoca el método general del controlador de dashboard.
 */
router.get('/dashboard', admin, dashboard.general);

export default router;
