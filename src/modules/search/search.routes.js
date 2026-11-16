/**
 * @file search.routes.js
 * @description Definición de rutas Express para el módulo de búsqueda global.
 * Expone los endpoints de la API dedicados a consultar información en múltiples entidades del sistema.
 */

import { Router } from 'express';
import * as searchController from './search.controller.js';

// Inicialización del enrutador modular de Express
const router = Router();

/**
 * @route GET /search
 * @description Realiza una búsqueda transversal en empresas, contactos, oportunidades, tareas y órdenes.
 * @access Autenticado (gestionado por middleware a nivel global o en router principal)
 */
router.get('/search', searchController.search);

export default router;
