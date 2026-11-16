/**
 * Rutas: Localidades.
 * 
 * Este módulo define los endpoints HTTP para la administración y consulta de localidades.
 * 
 * La sesión se exige para toda la API en server.js (authenticateAll); acá se
 * agregan los permisos por rol. Las reglas de propiedad están en el service.
 * Las consultas públicas/lectura disponen de caché HTTP (300 segundos / 5 minutos),
 * mientras que las mutaciones (crear, editar, eliminar) exigen rol de administrador.
 */

import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import { cacheFor } from '../../shared/middlewares/security.middleware.js';
import * as localities from './locality.controller.js';

// Inicialización del enrutador de Express
const router = Router();

// Middleware que restringe el acceso a usuarios con rol administrador
const admin = requireAdmin;

/**
 * GET /localities
 * Retorna el listado de localidades según filtros de búsqueda opcionales (?q=..., ?provinceId=...).
 * La respuesta se almacena en caché en el cliente/proxy durante 300 segundos para optimizar el rendimiento.
 */
router.get('/localities', cacheFor(300), localities.list);

/**
 * GET /localities/:id
 * Retorna los detalles de una localidad específica por su ID junto con su provincia.
 * Cuenta con caché de 300 segundos para reducir la carga sobre la base de datos.
 */
router.get('/localities/:id', cacheFor(300), localities.get);

/**
 * POST /localities
 * Crea una nueva localidad en el sistema.
 * Requiere rol de administrador.
 */
router.post('/localities', admin, localities.create);

/**
 * PUT /localities/:id
 * Actualiza los datos de una localidad existente identificada por su ID.
 * Requiere rol de administrador.
 */
router.put('/localities/:id', admin, localities.update);

/**
 * DELETE /localities/:id
 * Elimina una localidad del sistema, verificando previamente que no tenga empresas asociadas.
 * Requiere rol de administrador.
 */
router.delete('/localities/:id', admin, localities.remove);

// Exportación del enrutador para ser registrado en la aplicación
export default router;
