/**
 * @file index.js (shared/routes)
 * @description Enrutador principal y agregador de rutas de la API del CRM.
 * 
 * Centraliza y monta todos los submódulos de rutas en un único enrutador de Express (`router`).
 * 
 * Capas de seguridad y autorización del sistema:
 *  1. Autenticación global: La verificación del token JWT y sesión del usuario se aplica
 *     de manera centralizada en `server.js` (mediante el middleware `authenticateAll`).
 *  2. Control de acceso basado en roles (RBAC): Los permisos específicos por rol (admin, vendedor, etc.)
 *     se declaran en cada archivo modular de rutas (usando middlewares como `requireRole`).
 *  3. Reglas de negocio y pertenencia: La segregación de visibilidad de datos (por ejemplo,
 *     que un vendedor solo acceda a sus clientes o zona asignada) se ejecuta a nivel de capa de servicio.
 */

// Rutas de la API: cada entidad define las suyas en src/modules/<entidad>/<entidad>.routes.js
// y acá solo se montan, en este orden. La autenticación se aplica globalmente
// (authenticateAll en server.js); los permisos por rol están en cada archivo de rutas y
// las reglas de propiedad (un vendedor solo ve lo suyo) en cada service.
import { Router } from 'express';

// Importación de rutas de cada módulo de la aplicación
import userRoutes from '../../modules/user/user.routes.js';
import provinceRoutes from '../../modules/province/province.routes.js';
import localityRoutes from '../../modules/locality/locality.routes.js';
import companyRoutes from '../../modules/company/company.routes.js';
import cropRoutes from '../../modules/crop/crop.routes.js';
import contactRoutes from '../../modules/contact/contact.routes.js';
import productLineRoutes from '../../modules/product-line/productLine.routes.js';
import catalogItemRoutes from '../../modules/catalog-item/catalogItem.routes.js';
import opportunityRoutes from '../../modules/opportunity/opportunity.routes.js';
import activityRoutes from '../../modules/activity/activity.routes.js';
import taskRoutes from '../../modules/task/task.routes.js';
import googleAccountRoutes from '../../modules/google-account/googleAccount.routes.js';
import roadmapRoutes from '../../modules/roadmap/roadmap.routes.js';
import objectiveRoutes from '../../modules/objective/objective.routes.js';
import promotionRoutes from '../../modules/promotion/promotion.routes.js';
import internalNoteRoutes from '../../modules/internal-note/internalNote.routes.js';
import notificationRoutes from '../../modules/notification/notification.routes.js';
import employeeRoutes from '../../modules/employee/employee.routes.js';
import serviceOrderRoutes from '../../modules/service-order/serviceOrder.routes.js';
import dashboardRoutes from '../../modules/dashboard/dashboard.routes.js';
import searchRoutes from '../../modules/search/search.routes.js';

/** Instancia principal del enrutador de Express */
const router = Router();

// ── Montaje de rutas por área funcional ──

// Gestión de usuarios y perfiles
router.use(userRoutes);

// Configuración geográfica y territorio
router.use(provinceRoutes);
router.use(localityRoutes);

// Gestión de clientes y relaciones comerciales
router.use(companyRoutes);
router.use(cropRoutes);
router.use(contactRoutes);

// Catálogo comercial de productos y servicios
router.use(productLineRoutes);
router.use(catalogItemRoutes);

// Flujo comercial y seguimiento de clientes
router.use(opportunityRoutes);
router.use(activityRoutes);
router.use(taskRoutes);
router.use(googleAccountRoutes);

// Planificación operativa y metas comerciales
router.use(roadmapRoutes);
router.use(objectiveRoutes);
router.use(promotionRoutes);

// Comunicación interna y notificaciones del sistema
router.use(internalNoteRoutes);
router.use(notificationRoutes);

// Operaciones técnicas y servicios de control de plagas
router.use(employeeRoutes);
router.use(serviceOrderRoutes);

// Métricas de negocio y búsqueda global
router.use(dashboardRoutes);
router.use(searchRoutes);

export default router;
