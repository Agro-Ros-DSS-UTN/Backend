/**
 * @file auth.middleware.js
 * @description Módulo de autenticación y autorización mediante JSON Web Tokens (JWT) y control de acceso basado en roles (RBAC).
 * Incluye generación y verificación criptográfica de tokens, invalidación inmediata de sesiones mediante versiones de token (tokenVersion),
 * caché en memoria para minimizar accesos a la base de datos, filtros para rutas públicas y middlewares para protección por rol.
 */

import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import * as userRepository from '../../modules/user/user.repository.js';
import { AppError, forbidden } from '../utils/http.js';

// Rol canónico: la base guarda "administrador" | "vendedor"; en código se usa
// "admin" | "vendedor" para no repetir comparaciones con variantes.
/**
 * Normaliza las variantes de nombres de rol a las constantes canónicas del sistema ('admin' o 'vendedor').
 * @param {string} role - Rol en texto recibido de la base de datos o entrada externa.
 * @returns {'admin'|'vendedor'|'unknown'} Rol canónico unificado.
 */
export const normalizeRole = (role) => {
  const r = String(role || '').trim().toLowerCase();
  if (['admin', 'administrador', 'administracion', 'administración'].includes(r)) return 'admin';
  if (r === 'vendedor') return 'vendedor';
  return 'unknown';
};

/**
 * Emite y firma un token JWT para un usuario determinado.
 * @param {object} user - Entidad del usuario que inicia sesión.
 * @param {object} [options] - Opciones adicionales de generación.
 * @param {boolean} [options.long=false] - Indica si se trata de una sesión persistente o extendida.
 * @returns {string} Token JWT firmado criptográficamente con HS256.
 */
export const generateToken = (user, { long = false } = {}) =>
  jwt.sign(
    // lng: sesión larga ("mantener la sesión iniciada"), para renovarla con la misma duración.
    { sub: user.idUser, role: normalizeRole(user.role), tv: user.tokenVersion || 0, lng: long ? 1 : 0 },
    env.jwt.secret,
    { algorithm: 'HS256', expiresIn: long ? env.jwt.longExpiresIn : env.jwt.expiresIn, issuer: env.jwt.issuer, audience: env.jwt.audience }
  );

// Caché en memoria para no consultar la base en cada request:
// TTL de 5 minutos, con invalidación inmediata ante cualquier cambio de usuario/rol/contraseña.
/** Almacén en memoria de usuarios activos para agilizar la validación de peticiones */
const userCache = new Map();
/** Tiempo de vida de los registros en la caché (5 minutos) */
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Invalida de forma forzada un usuario de la caché en memoria.
 * Debe invocarse tras cualquier actualización en el perfil, cambio de rol, estado o contraseña.
 * @param {string|number} idUser - Identificador del usuario.
 */
export const invalidateUserCache = (idUser) => userCache.delete(String(idUser));

/**
 * Recupera un usuario de la caché en memoria si su tiempo de validez no ha expirado.
 * @param {string|number} idUser - Identificador del usuario.
 * @returns {object|null} Datos del usuario en caché o null si no existe o expiró.
 */
function getCachedUser(idUser) {
  const key = String(idUser);
  const hit = userCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.user;
  userCache.delete(key);
  return null;
}

/**
 * Almacena los datos del usuario en la caché en memoria y purga entradas vencidas si supera 500 elementos.
 * @param {string|number} idUser - Identificador del usuario.
 * @param {object} user - Objeto con datos mínimos de autorización del usuario.
 */
function setCachedUser(idUser, user) {
  const key = String(idUser);
  userCache.set(key, { user, expires: Date.now() + CACHE_TTL_MS });
  // Limpieza preventiva si el mapa crece por encima del umbral de seguridad
  if (userCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of userCache) {
      if (v.expires < now) userCache.delete(k);
    }
  }
}

/**
 * Carga los datos esenciales de autenticación de un usuario, primero desde la caché y luego desde la base de datos.
 * @param {string} idUser - Identificador del usuario.
 * @returns {Promise<object|null>} Información básica de usuario para control de acceso.
 */
const loadUser = async (idUser) => {
  // 1. Intenta obtener el usuario desde la memoria
  const cached = getCachedUser(idUser);
  if (cached) return cached;

  // 2. Consulta en base de datos los campos mínimos de seguridad
  const u = await userRepository.findAuthMinimalById(idUser);
  const user = u ? { idUser: u.idUser, fullName: u.fullName, role: normalizeRole(u.role), active: u.accountStatus === 'Activo', tokenVersion: u.tokenVersion } : null;

  // 3. Si se encontró, lo guarda en la caché
  if (user) setCachedUser(idUser, user);
  return user;
};

/**
 * Crea un error estándar 401 de falta de autorización.
 * @param {string} message - Motivo del rechazo de autenticación.
 * @returns {AppError} Instancia de AppError con código UNAUTHORIZED.
 */
const unauthorized = (message) => new AppError(401, message, { code: 'UNAUTHORIZED' });

// Exige "Authorization: Bearer <token>" válido, de un usuario existente y activo,
// y con la versión de token vigente (se invalida al cambiar contraseña, rol o estado).
/**
 * Middleware de Express que valida la presencia y autenticidad del token Bearer JWT.
 * Realiza verificaciones completas de caducidad, firma, existencia de la cuenta,
 * estado activo y coherencia de versión del token frente a cambios de credenciales.
 */
export const verifyToken = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    // Verifica que el encabezado comience con el prefijo 'Bearer '
    if (!header.startsWith('Bearer ')) throw unauthorized('No se proporcionó un token de autenticación');

    let payload;
    try {
      // Valida la firma del token con la clave secreta y los parámetros esperados de emisor y audiencia
      payload = jwt.verify(header.slice(7), env.jwt.secret, { algorithms: ['HS256'], issuer: env.jwt.issuer, audience: env.jwt.audience });
    } catch (err) {
      throw unauthorized(err.name === 'TokenExpiredError' ? 'La sesión expiró, iniciá sesión nuevamente' : 'Token inválido');
    }

    // Carga los datos actuales del usuario en el sistema
    const user = await loadUser(String(payload.sub));
    if (!user) throw unauthorized('El usuario ya no existe');
    if (!user.active) throw unauthorized('La cuenta está desactivada');

    // Comprueba que el tokenVersion del payload coincida con el almacenado en la base de datos
    // Permite invalidar todas las sesiones previas si se cambiaron la contraseña o los permisos
    if ((payload.tv || 0) !== (user.tokenVersion || 0)) throw unauthorized('La sesión fue cerrada por un cambio de credenciales');

    // Inyecta el usuario autenticado y el contenido del token en el request
    req.user = user;
    req.tokenPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
};

// Rutas que no requieren sesión. Todo lo demás pasa por verifyToken.
/** Lista de rutas públicas exentas de autenticación (método HTTP y patrón RegExp) */
const PUBLIC = [
  ['GET', /^\/auth\/captcha\/?$/],
  ['POST', /^\/auth\/login\/?$/],
  ['GET', /^\/api\/health\/?$/],
];

/**
 * Middleware general que aplica autenticación obligatoria a toda la API,
 * exceptuando solicitudes preflight CORS (OPTIONS) y las rutas públicas declaradas en `PUBLIC`.
 */
export const authenticateAll = (req, res, next) => {
  // Ignora preflight requests de CORS
  if (req.method === 'OPTIONS') return next();

  // Permite acceso libre a endpoints públicos
  if (PUBLIC.some(([m, re]) => m === req.method && re.test(req.path))) return next();

  // Exige autenticación para todas las demás rutas
  return verifyToken(req, res, next);
};

/**
 * Generador de middleware para restringir rutas a roles específicos (RBAC).
 * @param {...string} roles - Lista de roles permitidos para acceder al recurso.
 * @returns {Function} Middleware de Express que valida el rol del usuario actual.
 */
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};

/** Middleware que restringe el acceso exclusivamente a usuarios con rol 'admin' */
export const requireAdmin = requireRole('admin');

/**
 * Función auxiliar para verificar si el usuario asociado a la solicitud tiene rol de administrador.
 * @param {object} req - Objeto de solicitud de Express.
 * @returns {boolean} True si el usuario autenticado es administrador.
 */
export const isAdmin = (req) => req.user?.role === 'admin';
