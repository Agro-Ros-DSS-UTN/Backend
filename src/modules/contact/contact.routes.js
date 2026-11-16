/**
 * Definición de Rutas Express para el módulo de Contactos (Contact).
 *
 * Configura los endpoints de la API REST para operaciones CRUD sobre contactos.
 * La autenticación general de la sesión se aplica a nivel global en server.js (authenticateAll);
 * en este enrutador se especifican los middlewares de autorización por rol (administrador)
 * para operaciones restringidas como baja lógica y restauración.
 */

// Rutas: Contactos.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as contacts from './contact.controller.js';

const router = Router();
// Alias para el middleware que restringe el acceso únicamente a usuarios administradores
const admin = requireAdmin;

// Listar contactos con soporte de filtros y paginación
router.get('/contacts', contacts.list);

// Crear un nuevo contacto
router.post('/contacts', contacts.create);

// Restaurar un contacto dado de baja lógica (exclusivo para administradores)
router.post('/contacts/:id/restore', admin, contacts.restore);

// Obtener detalle de un contacto por su ID o número de documento
router.get('/contacts/:id', contacts.get);

// Actualizar información o teléfonos de un contacto existente
router.put('/contacts/:id', contacts.update);

// Dar de baja lógica a un contacto (exclusivo para administradores)
router.delete('/contacts/:id', admin, contacts.remove);

export default router;
