/**
 * Rutas: Notas internas (administración).
 * 
 * Este módulo define los endpoints HTTP para la gestión de notas internas
 * del sistema (utilizadas para coordinación de pedidos, despachos, etc.).
 * 
 * La sesión se exige para toda la API en server.js (authenticateAll); acá se
 * agregan los permisos por rol. Las reglas de propiedad están en el service.
 * Todas las rutas de este módulo están restringidas a usuarios con rol de administrador.
 */

import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as notes from './internalNote.controller.js';

// Inicialización del enrutador de Express
const router = Router();

// Alias para el middleware que restringe el acceso exclusivamente a administradores
const admin = requireAdmin;

/**
 * GET /internal-notes
 * Obtiene la lista de notas internas.
 * Permite filtrar por estado a través de query params (ej. ?status=pending).
 * Requiere rol de administrador.
 */
router.get('/internal-notes', admin, notes.list);

/**
 * POST /internal-notes
 * Registra una nueva nota interna asociada al usuario administrador autenticado.
 * Requiere rol de administrador.
 */
router.post('/internal-notes', admin, notes.create);

/**
 * PUT /internal-notes/:id
 * Actualiza los datos de una nota interna existente identificada por su ID (descripción, estado, categoría).
 * Requiere rol de administrador.
 */
router.put('/internal-notes/:id', admin, notes.update);

/**
 * DELETE /internal-notes/:id
 * Elimina de manera permanente una nota interna del sistema mediante su ID.
 * Requiere rol de administrador.
 */
router.delete('/internal-notes/:id', admin, notes.remove);

// Exportación del enrutador para ser montado en la aplicación principal
export default router;
