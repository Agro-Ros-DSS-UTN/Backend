/**
 * @file catalogItem.routes.js
 * @description Definición de rutas Express para la gestión de ítems del catálogo (productos y servicios).
 * Expone endpoints REST para listado, obtención de detalle, creación, actualización y eliminación.
 * Aplica políticas de almacenamiento en caché HTTP para lecturas y restricción de acceso solo para
 * administradores en operaciones de modificación.
 */

// Rutas: Ítems del catálogo (productos y servicios).
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import { cacheFor } from '../../shared/middlewares/security.middleware.js';
import * as catalogItems from './catalogItem.controller.js';

const router = Router();
// Alias para el middleware de autorización que exige rol de Administrador
const admin = requireAdmin;

// --- Rutas de consulta / lectura (con caché de 300 segundos / 5 minutos) ---

// Listado general del catálogo unificado
router.get('/catalog', cacheFor(300), catalogItems.list);

// Listado de productos (la pantalla de productos muestra ambos tipos o permite filtrarlos)
router.get('/products', cacheFor(300), catalogItems.list); // la pantalla de productos muestra ambos tipos

// Listado exclusivo de servicios
router.get('/services', cacheFor(300), catalogItems.listServices);

// Registro dinámico de operaciones sobre recursos individuales por ID.
// Soporta los prefijos /catalog, /products y /services para compatibilidad con distintas vistas del frontend.
for (const base of ['/catalog', '/products', '/services']) {
  // Obtener detalle de un ítem por ID (cacheado)
  router.get(`${base}/:id`, cacheFor(300), catalogItems.get);
  // Actualizar ítem existente por ID (solo Administrador)
  router.put(`${base}/:id`, admin, catalogItems.update);
  // Eliminar o desactivar ítem por ID (solo Administrador)
  router.delete(`${base}/:id`, admin, catalogItems.remove);
}

// --- Rutas de creación (solo Administrador) ---

// Creación genérica en el catálogo (determina tipo según payload)
router.post('/catalog', admin, catalogItems.create);

// Creación desde la sección de productos (por defecto asigna tipo 'producto')
router.post('/products', admin, catalogItems.create);

// Creación forzada de un ítem con tipo 'servicio'
router.post('/services', admin, catalogItems.createService);

export default router;
