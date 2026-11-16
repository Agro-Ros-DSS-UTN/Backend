/**
 * Definición de rutas Express para el recurso de Empleados (Employee).
 * 
 * Expone los endpoints de la API REST para el mantenimiento de personal operativo.
 * Protege todas las rutas restringiendo el acceso exclusivamente a usuarios administradores
 * y añade almacenamiento en caché para optimizar las consultas repetitivas de lectura.
 */

// Rutas: Empleados (administración).
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
// Middleware de autorización para requerir rol de administrador
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
// Middleware para configurar cabeceras de caché HTTP en respuestas de lectura
import { cacheFor } from '../../shared/middlewares/security.middleware.js';
// Controladores con la lógica de respuesta para cada endpoint
import * as employees from './employee.controller.js';

// Instanciación del enrutador de Express
const router = Router();
// Alias simplificado para el middleware de verificación de administrador
const admin = requireAdmin;

// Listar empleados (con soporte de filtros ?role y ?active). Caché de 300 segundos (5 minutos)
router.get('/employees', admin, cacheFor(300), employees.list);

// Obtener detalle de un empleado específico por su ID. Caché de 300 segundos (5 minutos)
router.get('/employees/:id', admin, cacheFor(300), employees.get);

// Registrar un nuevo empleado operativo
router.post('/employees', admin, employees.create);

// Actualizar los datos de un empleado existente
router.put('/employees/:id', admin, employees.update);

// Eliminar o desactivar un empleado existente
router.delete('/employees/:id', admin, employees.remove);

// Exportación del enrutador para ser registrado en la aplicación principal
export default router;
