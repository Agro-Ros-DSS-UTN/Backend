/**
 * @file security.middleware.js
 * @description Middlewares de seguridad para la API Express.
 * 
 * Proporciona:
 *  - Cabeceras HTTP de seguridad (headers equivalentes a un subconjunto estricto de Helmet)
 *    para mitigar vulnerabilidades como MIME-sniffing, Clickjacking, filtración de referrer, etc.
 *  - Control de directivas de caché (habilitación controlada o anulación estricta).
 *  - Limitación de tasa de solicitudes (Rate Limiting) en memoria mediante ventana deslizante,
 *    diseñado para proteger endpoints críticos (ej. autenticación y fuerza bruta) y tráfico general.
 */

import { env } from '../config/env.js';

/**
 * Middleware que inyecta cabeceras HTTP de seguridad recomendadas para una API REST JSON.
 * Actúa como una capa liviana equivalente a Helmet sin dependencias externas.
 * 
 * @param {import('express').Request} req - Objeto de solicitud de Express.
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @param {import('express').NextFunction} next - Función para continuar al siguiente middleware.
 */
// Cabeceras de seguridad para una API JSON (equivalente mínimo a helmet).
export const securityHeaders = (req, res, next) => {
  // Evita que el navegador intente adivinar el tipo MIME (MIME sniffing)
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Evita ataques de clickjacking bloqueando la renderización en iframes/frames
  res.setHeader('X-Frame-Options', 'DENY');
  // No envía la cabecera Referer en solicitudes salientes para proteger privacidad
  res.setHeader('Referrer-Policy', 'no-referrer');
  // Restringe la carga de recursos solo al mismo origen o sitio
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  // Política de seguridad de contenido estricta para APIs: sin recursos externos ni frames
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  // Deshabilita el acceso a APIs del navegador no requeridas por la API
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // Fuerza HTTPS en producción mediante Strict-Transport-Security (1 año y subdominios)
  if (env.isProd) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
};

/**
 * Genera un middleware para habilitar caché en el cliente durante un período específico.
 * 
 * @param {number} seconds - Tiempo en segundos durante el cual la respuesta puede ser cacheada.
 * @returns {import('express').RequestHandler} Middleware de Express configurador de Cache-Control.
 */
// Middleware helper para respuestas que pueden cachearse en el navegador/cliente
export const cacheFor = (seconds) => (req, res, next) => {
  res.setHeader('Cache-Control', `private, max-age=${seconds}`);
  next();
};

/**
 * Middleware que fuerza a los navegadores y proxies intermedios a NO almacenar en caché la respuesta.
 * Se utiliza en endpoints con datos dinámicos, confidenciales o estados mutables.
 * 
 * @param {import('express').Request} req - Objeto de solicitud de Express.
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @param {import('express').NextFunction} next - Función para continuar al siguiente middleware.
 */
// Middleware para rutas que NO deben cachearse bajo ninguna circunstancia
export const noCache = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  next();
};

/**
 * Fábrica de middleware para limitación de tasa de solicitudes (Rate Limiting) en memoria.
 * Implementa una ventana deslizante basada en marcas de tiempo por cada clave identificadora.
 * 
 * @param {Object} options - Parámetros de configuración del limitador.
 * @param {number} options.windowMs - Tamaño de la ventana de tiempo en milisegundos.
 * @param {number} options.max - Cantidad máxima de solicitudes permitidas dentro de la ventana.
 * @param {Function} [options.key] - Función que recibe req y retorna la clave de agrupación (por defecto IP).
 * @param {string} [options.message] - Mensaje de error personalizado en caso de sobrepasar el límite.
 * @param {boolean} [options.skipSuccessful=false] - Si es true, descuenta las solicitudes que terminan con status < 400.
 * @returns {import('express').RequestHandler} Middleware limitador de peticiones.
 */
// Limitador de pedidos en memoria (ventana deslizante por clave).
// Suficiente para una sola instancia del backend; si se escalara a varias,
// habría que moverlo a un almacenamiento compartido.
export const rateLimit = ({ windowMs, max, key = (req) => req.ip, message, skipSuccessful = false }) => {
  // Mapa en memoria para registrar marcas de tiempo de solicitudes por clave: Map<string, number[]>
  const hits = new Map();

  // Limpieza periódica en segundo plano para purgar marcas de tiempo expiradas y liberar memoria.
  // unref() asegura que este temporizador no mantenga activo el proceso de Node si este desea finalizar.
  setInterval(() => {
    const now = Date.now();
    for (const [k, arr] of hits) {
      const fresh = arr.filter((t) => now - t < windowMs);
      if (fresh.length) hits.set(k, fresh);
      else hits.delete(k);
    }
  }, Math.min(windowMs, 60000)).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    // Obtiene las solicitudes activas dentro de la ventana temporal
    const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);

    // Si supera el límite permitido, responde con HTTP 429 Too Many Requests
    if (arr.length >= max) {
      const retry = Math.ceil((windowMs - (now - arr[0])) / 1000);
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({ message: message || 'Demasiados intentos. Esperá un momento y volvé a probar.', code: 'RATE_LIMIT', retryAfter: retry });
    }

    // Registra la nueva solicitud
    arr.push(now);
    hits.set(k, arr);

    // Si solo se quieren contabilizar intentos fallidos (ej. login incorrecto),
    // al finalizar la respuesta con éxito (< 400) se revierte el incremento.
    if (skipSuccessful) {
      res.on('finish', () => {
        if (res.statusCode < 400) {
          const cur = hits.get(k);
          if (cur) cur.pop();
        }
      });
    }
    next();
  };
};

// Login (cada 15 min, solo cuentan los intentos fallidos):
//  - 5 por usuario desde una misma IP: frena a quien adivina, sin bloquear al dueño
//    de la cuenta que entra desde otro lugar (antes cualquiera podía dejar a un
//    vendedor afuera 15 minutos con 5 intentos).
//  - 20 por usuario en total: frena un ataque repartido entre muchas IP.
//  - 30 por IP: frena a quien prueba muchos usuarios.
// Misma normalización del usuario que el login (recorta espacios y mayúsculas).

/**
 * Extrae y normaliza el identificador de usuario desde el cuerpo de la solicitud para el rate limiter de login.
 * 
 * @param {import('express').Request} req - Objeto de solicitud.
 * @returns {string} Identificador de usuario en minúsculas y sin espacios.
 */
const loginUserKey = (req) => String(req.body?.idUser || req.body?.id || '').trim().toLowerCase();

/**
 * Limitador de login: Máximo 5 intentos fallidos por par (usuario + IP) en 15 minutos.
 * Mitiga ataques de adivinación de contraseña contra una cuenta puntual desde una IP concreta.
 */
export const loginLimiterByUserIp = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  key: (req) => `ui:${loginUserKey(req)}|${req.ip}`,
  message: 'Demasiados intentos fallidos para este usuario. Probá de nuevo en 15 minutos.',
  skipSuccessful: true,
});

/**
 * Limitador de login: Máximo 20 intentos fallidos por usuario en 15 minutos (acumulado global de cualquier IP).
 * Mitiga ataques distribuidos de fuerza bruta dirigidos contra una cuenta específica.
 */
export const loginLimiterByUser = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  key: (req) => `u:${loginUserKey(req)}`,
  message: 'Hubo demasiados intentos fallidos con este usuario. Probá de nuevo en 15 minutos o avisá a la administración.',
  skipSuccessful: true,
});

/**
 * Limitador de login: Máximo 30 intentos fallidos por dirección IP en 15 minutos.
 * Mitiga ataques de credential stuffing o escaneo masivo de múltiples usuarios desde la misma IP.
 */
export const loginLimiterByIp = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, skipSuccessful: true });

/**
 * Limitador para generación de desafíos CAPTCHA:
 * Máximo 30 desafíos por minuto por dirección IP para impedir recolección masiva.
 */
export const captchaLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Pediste demasiados códigos de verificación. Esperá un momento y volvé a probar.',
});

/**
 * Limitador general de peticiones a la API:
 * Máximo 300 peticiones por minuto por cada dirección IP, para evitar saturación y abusos de tráfico.
 */
// Límite general de la API por IP.
export const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 300 });
