/**
 * @file user.controller.js
 * @description Controlador HTTP para el módulo de usuarios y autenticación.
 * Gestiona las peticiones entrantes de Express, interactúa con la capa de servicio
 * (`userService`) y envía las respuestas JSON estandarizadas. Contiene las operaciones
 * de autenticación (login, sesión actual, cambio de contraseña, renovación y logout global)
 * y el ABM de usuarios (listado, consulta, creación, modificación, baja, avatar y zonas).
 */

import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import { createCaptchaChallenge } from '../../shared/middlewares/captcha.middleware.js';
import { env } from '../../shared/config/env.js';
import { asyncHandler } from '../../shared/utils/http.js';
import * as userService from './user.service.js';

// Reexporta constantes y utilidades de validación/serialización para consumidores externos
export { PASSWORD_RULE, validatePassword, serializeUser } from './user.service.js';

// ── Autenticación ──

/**
 * Endpoint público para generar un desafío CAPTCHA antes del inicio de sesión.
 */
export const captcha = asyncHandler(async (req, res) => {
  if (!env.captcha.enabled) {
    return res.json({ enabled: false, captchaToken: null, captchaImage: null, expiresIn: 0 });
  }
  return res.json({ enabled: true, ...createCaptchaChallenge() });
});

/**
 * Endpoint de inicio de sesión (Login).
 * Valida las credenciales recibidas en `req.body` y responde con el token JWT y los datos del usuario.
 */
export const login = asyncHandler(async (req, res) => {
  const result = await userService.loginUser(req.body);
  return res.json(result);
});

/**
 * Endpoint para obtener el perfil del usuario autenticado actualmente (`/auth/me`).
 * Utiliza el identificador almacenado en el token de la solicitud (`req.user.idUser`).
 */
export const me = asyncHandler(async (req, res) => {
  const data = await userService.getCurrentUser(req.user.idUser);
  res.json({ data });
});

/**
 * Endpoint para cambiar la contraseña del usuario actualmente autenticado.
 * Requiere la contraseña actual y la nueva contraseña dentro de `req.body`.
 */
export const changePassword = asyncHandler(async (req, res) => {
  const result = await userService.changeUserPassword(req.user.idUser, req.body, { long: req.tokenPayload?.lng === 1 });
  res.json(result);
});

// Renueva la sesión mientras se usa: quien trabaja todos los días no vuelve a poner la contraseña.
/**
 * Genera un nuevo token JWT para la sesión activa sin requerir reingresar credenciales.
 */
export const refresh = asyncHandler(async (req, res) => {
  res.json(userService.refreshSession(req.user, { long: req.tokenPayload?.lng === 1 }));
});

// Cierra la sesión en todos los dispositivos (celular perdido, equipo compartido).
/**
 * Invalida todos los tokens JWT emitidos para el usuario incrementando su tokenVersion.
 */
export const logoutAll = asyncHandler(async (req, res) => {
  res.json(await userService.logoutEverywhere(req.user.idUser));
});

// ── ABM de usuarios ──

/**
 * Lista los usuarios del sistema.
 * Los administradores obtienen el detalle completo; los usuarios con rol vendedor reciben una vista mínima.
 */
export const list = asyncHandler(async (req, res) => {
  const data = await userService.listUsers({ admin: isAdmin(req) });
  res.json({ data });
});

/**
 * Obtiene los detalles de un usuario específico identificado por su `idUser`.
 * Valida que el solicitante sea administrador o el propio usuario consultado.
 */
export const get = asyncHandler(async (req, res) => {
  const data = await userService.getUser(req.params.idUser, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Da de alta un nuevo usuario en la base de datos (operación restringida a administradores).
 * Responde con código HTTP 201 Created y los datos del usuario generado.
 */
export const create = asyncHandler(async (req, res) => {
  const data = await userService.createUser(req.body);
  res.status(201).json({ message: 'Usuario creado', data });
});

/**
 * Actualiza la información de un usuario existente.
 * Permite la autoedición de campos de contacto o la edición total por parte de un administrador.
 */
export const update = asyncHandler(async (req, res) => {
  const result = await userService.updateUser(req.params.idUser, req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json(result);
});

/**
 * Elimina a un usuario del sistema (solo administradores).
 * Impide la eliminación del propio usuario autenticado y maneja restricciones de integridad referencial.
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await userService.removeUser(req.params.idUser, {
    currentUserId: req.user.idUser,
  });
  res.json(result);
});

/**
 * Obtiene la imagen de perfil en formato Base64/DataURL del usuario solicitado.
 */
export const getImage = asyncHandler(async (req, res) => {
  const data = await userService.getUserImage(req.params.idUser);
  res.json({ data });
});

/**
 * Actualiza o elimina la foto de perfil del usuario.
 * Solo puede ser realizada por el propio usuario o por un administrador.
 */
export const updateImage = asyncHandler(async (req, res) => {
  const data = await userService.updateUserImage(req.params.idUser, req.body, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ message: 'Imagen de perfil actualizada', data });
});

// Zona asignada (localidades) del vendedor.
/**
 * Obtiene el listado de localidades que conforman la zona de trabajo del usuario.
 */
export const getZone = asyncHandler(async (req, res) => {
  const data = await userService.getUserZone(req.params.idUser, {
    admin: isAdmin(req),
    currentUserId: req.user.idUser,
  });
  res.json({ data });
});

/**
 * Asigna o reemplaza las localidades que conforman la zona geográfica de un usuario (solo administrador).
 */
export const updateZone = asyncHandler(async (req, res) => {
  const data = await userService.updateUserZone(req.params.idUser, req.body);
  res.json({ message: 'Zona actualizada', data });
});
