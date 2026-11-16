/**
 * @file activity.routes.js
 * @description Definición de rutas Express para el módulo de actividades y sus adjuntos.
 * Conecta los verbos y endpoints HTTP con los métodos correspondientes del controlador de actividades.
 * La autenticación de sesión se exige globalmente en server.js mediante el middleware authenticateAll;
 * el control de acceso fino y las reglas de propiedad por rol o autor se resuelven en la capa de servicios.
 */

import { Router } from 'express';
import * as activities from './activity.controller.js';

const router = Router();

// Rutas: Actividades y sus adjuntos.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.

// Listar actividades con filtros de búsqueda y paginación
router.get('/activities', activities.list);

// Registrar una nueva actividad (con oportunidad en línea, adjuntos y tareas de seguimiento)
router.post('/activities', activities.create);

// Obtener el detalle de una actividad específica por su ID
router.get('/activities/:id', activities.get);

// Actualizar los datos o adjuntos de una actividad existente
router.put('/activities/:id', activities.update);

// Eliminar una actividad y gestionar sus dependencias (adjuntos y tareas)
router.delete('/activities/:id', activities.remove);

// Obtener el contenido (data URL en base64) y metadatos de un archivo adjunto
router.get('/attachments/:id', activities.getAttachment);

export default router;
