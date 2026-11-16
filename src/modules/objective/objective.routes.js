/**
 * Módulo de Rutas: Objetivos comerciales.
 *
 * Define los endpoints HTTP de la API para la gestión de objetivos comerciales (metas de ventas,
 * visitas, cotizaciones, etc.).
 * La autenticación de sesión se exige globalmente para toda la API en server.js (authenticateAll).
 * En este enrutador se aplican los permisos basados en rol (middleware requireAdmin) para operaciones
 * de escritura y modificación. Las reglas de negocio y pertenencia se validan en el service.
 */
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as objectives from './objective.controller.js';

// Inicialización del router de Express
const router = Router();
// Alias para el middleware de autorización que restringe el acceso solo a administradores
const admin = requireAdmin;

// GET /objectives - Lista todos los objetivos (filtrados por permisos de vendedor o parámetros de búsqueda)
router.get('/objectives', objectives.list);

// GET /objectives/:id - Obtiene el detalle completo y progreso de un objetivo específico por su ID
router.get('/objectives/:id', objectives.get);

// POST /objectives - Crea y asigna un nuevo objetivo comercial a un vendedor (requiere rol administrador)
router.post('/objectives', admin, objectives.create);

// PUT /objectives/:id - Actualización completa de los datos de un objetivo existente (requiere rol administrador)
router.put('/objectives/:id', admin, objectives.update);

// PATCH /objectives/:id - Actualización parcial de los datos de un objetivo existente (requiere rol administrador)
router.patch('/objectives/:id', admin, objectives.update);

// DELETE /objectives/:id - Elimina un objetivo y sus relaciones asociadas (requiere rol administrador)
router.delete('/objectives/:id', admin, objectives.remove);

export default router;
