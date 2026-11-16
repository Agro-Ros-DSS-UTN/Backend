/**
 * @file province.routes.js
 * @description Definición de rutas Express para el recurso de provincias.
 * Expone los endpoints HTTP para la consulta de información geográfica de provincias.
 */

// Rutas: Provincias.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { cacheFor } from '../../shared/middlewares/security.middleware.js';
import * as provinces from './province.controller.js';

// Instancia del enrutador de Express para el módulo de provincias
const router = Router();

/**
 * @route GET /provinces
 * @description Obtiene el catálogo completo de provincias disponibles.
 * Aplica una caché HTTP de 300 segundos (5 minutos) para optimizar consultas frecuentes.
 */
router.get('/provinces', cacheFor(300), provinces.list);

export default router;

