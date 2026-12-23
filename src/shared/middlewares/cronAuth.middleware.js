/**
 * @file cronAuth.middleware.js
 * @description Protege los endpoints que llama el cron de Hostinger. No usa sesión de usuario:
 * exige la clave CRON_SECRET en el encabezado X-Cron-Key.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError, notFound } from '../utils/http.js';

const digest = (s) => createHash('sha256').update(String(s)).digest();

export const requireCronKey = (req, res, next) => {
  // Sin clave configurada (o demasiado corta) el endpoint no existe.
  if (env.cronSecret.length < 32) return next(notFound('Recurso'));
  // Se comparan los hashes: mismo largo siempre y tiempo constante.
  if (!timingSafeEqual(digest(req.get('x-cron-key') || ''), digest(env.cronSecret))) {
    return next(new AppError(401, 'Clave de cron incorrecta', { code: 'UNAUTHORIZED' }));
  }
  next();
};
