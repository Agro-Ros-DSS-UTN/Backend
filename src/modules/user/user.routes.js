/**
 * @file user.routes.js
 * @description Enrutador de Express para las rutas de autenticación y gestión de usuarios.
 * Define los endpoints para el inicio de sesión, consulta de sesión actual, cambio de contraseña,
 * renovación de tokens, cierre global de sesiones, operaciones CRUD de usuarios, fotos de perfil
 * y configuración de zonas de venta por localidad.
 */

// Rutas: Autenticación y usuarios.
// La sesión se exige para toda la API en server.js (authenticateAll); acá se
// agregan los permisos por rol. Las reglas de propiedad están en el service.
import { Router } from 'express';
import { requireAdmin } from '../../shared/middlewares/auth.middleware.js';
import { verifyCaptcha } from '../../shared/middlewares/captcha.middleware.js';
import { captchaLimiter, loginLimiterByIp, loginLimiterByUser, loginLimiterByUserIp, noCache } from '../../shared/middlewares/security.middleware.js';
import * as users from './user.controller.js';

const router = Router();

// Alias para el middleware que restringe el acceso únicamente a usuarios administradores
const admin = requireAdmin;

// ── Rutas de Autenticación ──

// Generación de desafío CAPTCHA de un solo uso para el formulario de login
router.get('/auth/captcha', noCache, captchaLimiter, users.captcha);

// Inicio de sesión: protegido por límite de IP, verificación CAPTCHA y limitadores por usuario/IP
router.post('/auth/login', loginLimiterByIp, verifyCaptcha, loginLimiterByUserIp, loginLimiterByUser, users.login);

// Obtiene los datos del usuario autenticado en la sesión actual
router.get('/auth/me', users.me);

// Permite al usuario en sesión actualizar su propia contraseña
router.post('/auth/change-password', users.changePassword);

// Renueva el token de autenticación para prolongar la sesión activa
router.post('/auth/refresh', users.refresh);

// Invalida todos los tokens activos del usuario en todos los dispositivos
router.post('/auth/logout-all', users.logoutAll);

// ── Rutas de Gestión y ABM de Usuarios ──

// Lista todos los usuarios (información pública mínima para vendedores, completa para administradores)
router.get('/users', users.list);

// Crea un nuevo usuario en la plataforma (exclusivo para administradores)
router.post('/users', admin, users.create);

// Obtiene el detalle de un usuario por su identificador único (propio o por administrador)
router.get('/users/:idUser', users.get);

// Actualiza los datos de un usuario (propio o admin; las reglas de qué campos pueden editarse las aplica el servicio)
router.put('/users/:idUser', users.update); // propio o admin (lo decide el service)

// Elimina lógicamente/físicamente un usuario del sistema (exclusivo para administradores)
router.delete('/users/:idUser', admin, users.remove);

// Consulta la foto de perfil en Base64 de un usuario
router.get('/users/:idUser/image', users.getImage);

// Sube o modifica la imagen de perfil (propia o por administrador)
router.put('/users/:idUser/image', users.updateImage);

// Consulta la lista de localidades asignadas a la zona de un usuario
router.get('/users/:idUser/zone', users.getZone);

// Asigna o reemplaza las localidades que integran la zona de un vendedor (exclusivo para administradores)
router.put('/users/:idUser/zone', admin, users.updateZone);

export default router;
