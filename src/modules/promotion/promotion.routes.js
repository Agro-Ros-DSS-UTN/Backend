/**
 * @file promotion.routes.js
 * @description Definición de rutas Express para el recurso Promociones.
 * Mapea los endpoints de la API REST con sus respectivos controladores y middlewares de autorización.
 */

// Rutas: Promociones.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as promotions from './promotion.controller.js';

// Inicialización del router de Express
const router = Router();

// Alias para el middleware que restringe el acceso exclusivamente a usuarios administradores
const admin = requireAdmin;

// Ruta para listar promociones con filtros y paginación opcionales (acceso autenticado)
router.get('/promotions', promotions.list);

// Ruta para consultar los detalles de una promoción por ID (acceso autenticado)
router.get('/promotions/:id', promotions.get);

// Ruta para dar de alta una nueva promoción (requiere rol de administrador)
router.post('/promotions', admin, promotions.create);

// Ruta para modificar una promoción existente por ID (requiere rol de administrador)
router.put('/promotions/:id', admin, promotions.update);

// Ruta para dar de baja / eliminar una promoción por ID (requiere rol de administrador)
router.delete('/promotions/:id', admin, promotions.remove);

export default router;

