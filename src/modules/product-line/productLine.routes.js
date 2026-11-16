/**
 * Propósito general del módulo:
 * Definición de rutas HTTP / endpoints de la API REST para el módulo de Líneas de Producto (`ProductLine`).
 *
 * Configuración de acceso y rendimiento:
 * - La autenticación de sesión se exige para toda la API de forma centralizada en server.js (authenticateAll).
 * - En las rutas de lectura (GET) se aplica el middleware `cacheFor(300)` que almacena en caché las respuestas
 *   durante 5 minutos (300 segundos) para mejorar la velocidad y reducir carga sobre la base de datos.
 * - En las rutas de mutación (POST, PUT, DELETE) se restringe el acceso exclusivamente a usuarios con rol administrador
 *   mediante el middleware `requireAdmin`.
 */

// Rutas: Líneas de producto.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import { cacheFor } from '../../shared/middlewares/security.middleware.js';
import * as productLines from './productLine.controller.js';

// Inicialización del router de Express para líneas de producto
const router = Router();

// Alias para el middleware de autorización de administradores
const admin = requireAdmin;

// Listar todas las líneas de producto (respuesta cacheada por 300 segundos)
router.get('/product-lines', cacheFor(300), productLines.list);

// Obtener detalle de una línea de producto por ID incluyendo sus productos (respuesta cacheada por 300 segundos)
router.get('/product-lines/:id', cacheFor(300), productLines.get);

// Crear una nueva línea de producto (restringido a administradores)
router.post('/product-lines', admin, productLines.create);

// Actualizar una línea de producto existente por su ID (restringido a administradores)
router.put('/product-lines/:id', admin, productLines.update);

// Eliminar una línea de producto por su ID (restringido a administradores)
router.delete('/product-lines/:id', admin, productLines.remove);

export default router;
