/**
 * @file roadmap.routes.js
 * @description Definición de rutas y endpoints HTTP de Express para el módulo de hojas de ruta (Roadmaps) y paradas.
 * Mapea las solicitudes HTTP entrantes a las funciones controladoras correspondientes.
 */

// Rutas: Hojas de ruta y sus paradas.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import * as roadmaps from './roadmap.controller.js';

// Instancia del enrutador de Express para el módulo de hojas de ruta
const router = Router();

/**
 * @route GET /roadmaps
 * @description Consulta y lista las hojas de ruta con soporte para filtros y paginación.
 */
router.get('/roadmaps', roadmaps.list);

/**
 * @route POST /roadmaps
 * @description Crea una nueva hoja de ruta con sus paradas planificadas.
 */
router.post('/roadmaps', roadmaps.create);

/**
 * @route PATCH /stops/:id
 * @description Actualiza el estado (ej. completada, pendiente) o las notas de una parada individual.
 */
router.patch('/stops/:id', roadmaps.updateStop);

/**
 * @route GET /roadmaps/:id
 * @description Obtiene el detalle completo de una hoja de ruta con todas sus paradas.
 */
router.get('/roadmaps/:id', roadmaps.get);

/**
 * @route PUT /roadmaps/:id
 * @description Actualiza los datos de la hoja de ruta y reemplaza sus paradas (si está en estado planificada).
 */
router.put('/roadmaps/:id', roadmaps.update);

/**
 * @route PUT /roadmaps/:id/start
 * @description Marca la hoja de ruta como iniciada ('en_curso') y registra la fecha/hora de inicio.
 */
router.put('/roadmaps/:id/start', roadmaps.start);

/**
 * @route PUT /roadmaps/:id/complete
 * @description Marca la hoja de ruta como terminada ('finalizada') y registra la fecha/hora de cierre.
 */
router.put('/roadmaps/:id/complete', roadmaps.complete);

/**
 * @route POST /roadmaps/:id/stops
 * @description Agrega una parada adicional ad-hoc o no planificada durante el trayecto de la ruta.
 */
router.post('/roadmaps/:id/stops', roadmaps.addStop);

/**
 * @route DELETE /roadmaps/:id
 * @description Elimina la hoja de ruta y todas sus paradas asociadas.
 */
router.delete('/roadmaps/:id', roadmaps.remove);

export default router;

