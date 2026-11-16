/**
 * @file company.routes.js
 * @description Definición de rutas Express para el módulo de Empresas cliente.
 * Establece los endpoints de la API REST para consultar, crear, modificar, restaurar
 * y dar de baja empresas, así como acceder a vistas especializadas de estructura jerárquica
 * y tableros de métricas.
 */

// Rutas: Empresas.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as companies from './company.controller.js';

const router = Router();
// Middleware que restringe la ejecución exclusivamente a usuarios con rol 'administrador'
const admin = requireAdmin;

// Listar empresas registradas (admite filtros por búsqueda, tipo, localidad y paginación)
router.get('/companies', companies.list);

// Registrar una nueva empresa cliente
router.post('/companies', companies.create);

// Obtener el árbol jerárquico de filiales y dependencias de una empresa
router.get('/companies/:id/tree', companies.tree);

// Consultar métricas operativas, órdenes y satisfacción del cliente (dashboard)
router.get('/companies/:id/dashboard', companies.dashboard);

// Restaurar una empresa previamente dada de baja lógica (exclusivo Administrador)
router.post('/companies/:id/restore', admin, companies.restore);

// Obtener la información detallada de una empresa particular por su ID
router.get('/companies/:id', companies.get);

// Actualizar los datos de una empresa
router.put('/companies/:id', companies.update);

// Dar de baja una empresa (baja lógica o física según dependencias; exclusivo Administrador)
router.delete('/companies/:id', admin, companies.remove);

export default router;
