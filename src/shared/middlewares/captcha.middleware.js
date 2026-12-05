/**
 * @file captcha.middleware.js
 * @description Generación y verificación criptográfica de desafíos CAPTCHA SVG autoalojados.
 *
 * Seguridad aplicada:
 *  - Generación de caracteres mediante CSPRNG (`crypto.randomInt`) excluyendo caracteres ambiguos.
 *  - Firma HMAC-SHA256 con clave dedicada (o derivada de `JWT_SECRET` por separación de dominio).
 *  - El código en texto plano nunca viaja en el token: solo su HMAC asociado al `jti` único.
 *  - Uso único estricto (`pendingChallenges`): cada `jti` se consume atómicamente en el primer intento,
 *    impidiendo ataques de repetición (replay) y fuerza bruta sobre un mismo desafío.
 *  - Comparación en tiempo constante (`crypto.timingSafeEqual`) para firmas y hashes.
 */

import crypto from 'node:crypto';
import { env } from '../config/env.js';

const CAPTCHA_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAPTCHA_ACTION = 'login';
const MAX_PENDING_CHALLENGES = 10_000;

const STROKE_COLORS = ['#1a7d6b', '#1c3a5e', '#64748b', '#94a3b8'];
const TEXT_COLORS = ['#0f172a', '#142a45', '#0f5246', '#1e293b'];

/** Registro en memoria de desafíos emitidos y aún no consumidos: Map<jti, expiresAtMs> */
const pendingChallenges = new Map();

// Purga periódica de desafíos vencidos para evitar crecimiento indefinido de memoria.
setInterval(() => {
  const now = Date.now();
  for (const [jti, exp] of pendingChallenges) {
    if (exp <= now) pendingChallenges.delete(jti);
  }
}, 60_000).unref();

/**
 * Obtiene la clave de firma HMAC exclusiva para desafíos CAPTCHA.
 * Si no existe `CAPTCHA_SECRET`, la deriva de `JWT_SECRET` mediante separación de dominio.
 *
 * @returns {Buffer} Clave criptográfica de 32 bytes.
 */
const getSigningKey = () => {
  if (env.captcha.secret) {
    return crypto.createHash('sha256').update(env.captcha.secret).digest();
  }
  if (!env.jwt.secret) {
    throw new Error('Falta configuración secreta para firmar desafíos CAPTCHA.');
  }
  return crypto.createHmac('sha256', env.jwt.secret).update('crm-agroros:captcha-signing:v1').digest();
};

const signText = (key, data) => crypto.createHmac('sha256', key).update(data).digest('base64url');
const hashAnswer = (key, jti, normalizedCode) =>
  crypto.createHmac('sha256', key).update(`${jti}:${normalizedCode}`).digest('hex');

const safeEqualUtf8 = (a, b) => {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const safeEqualHex = (a, b) => {
  if (!/^[0-9a-f]+$/i.test(String(a)) || !/^[0-9a-f]+$/i.test(String(b))) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const storeChallenge = (jti, expiresAt) => {
  if (pendingChallenges.size >= MAX_PENDING_CHALLENGES) {
    const now = Date.now();
    for (const [k, exp] of pendingChallenges) {
      if (exp <= now) pendingChallenges.delete(k);
    }
    if (pendingChallenges.size >= MAX_PENDING_CHALLENGES) {
      const oldest = pendingChallenges.keys().next().value;
      if (oldest) pendingChallenges.delete(oldest);
    }
  }
  pendingChallenges.set(jti, expiresAt);
};

/**
 * Genera una imagen SVG distorsionada con ruido visual para el código CAPTCHA.
 *
 * @param {string} code - Código alfanumérico a dibujar.
 * @returns {string} Documento SVG listo para codificar como data URL.
 */
const renderCaptchaSvg = (code) => {
  const width = 188;
  const height = 56;
  const chars = [...code];
  const step = 148 / Math.max(chars.length, 1);

  const curves = Array.from({ length: 4 }, () => {
    const x1 = crypto.randomInt(0, 35);
    const y1 = crypto.randomInt(8, height - 8);
    const cx = crypto.randomInt(45, width - 45);
    const cy = crypto.randomInt(4, height - 4);
    const x2 = crypto.randomInt(width - 35, width);
    const y2 = crypto.randomInt(8, height - 8);
    const color = STROKE_COLORS[crypto.randomInt(0, STROKE_COLORS.length)];
    const sw = (1.2 + crypto.randomInt(0, 8) / 10).toFixed(1);
    return `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-opacity="0.42"/>`;
  }).join('');

  const dots = Array.from({ length: 28 }, () => {
    const cx = crypto.randomInt(6, width - 6);
    const cy = crypto.randomInt(6, height - 6);
    const r = (1 + crypto.randomInt(0, 12) / 10).toFixed(1);
    const color = STROKE_COLORS[crypto.randomInt(0, STROKE_COLORS.length)];
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.35"/>`;
  }).join('');

  const glyphs = chars.map((ch, idx) => {
    const x = Math.round(22 + idx * step + crypto.randomInt(-3, 4));
    const y = Math.round(37 + crypto.randomInt(-4, 5));
    const angle = crypto.randomInt(-16, 17);
    const size = crypto.randomInt(26, 31);
    const color = TEXT_COLORS[crypto.randomInt(0, TEXT_COLORS.length)];
    return `<text x="${x}" y="${y}" transform="rotate(${angle} ${x} ${y})" font-family="ui-monospace, 'Cascadia Mono', Consolas, monospace" font-size="${size}" font-weight="700" fill="${color}" letter-spacing="1">${ch}</text>`;
  }).join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Código de verificación">`,
    `<rect width="100%" height="100%" rx="8" fill="#f6f8f7"/>`,
    dots,
    curves,
    glyphs,
    `</svg>`,
  ].join('');
};

/**
 * Crea un nuevo desafío CAPTCHA firmado y de un solo uso.
 *
 * @returns {{ captchaToken: string, captchaImage: string, expiresIn: number }} Datos del desafío para el cliente.
 */
export const createCaptchaChallenge = () => {
  const key = getSigningKey();
  const code = Array.from({ length: env.captcha.length }, () =>
    CAPTCHA_ALPHABET[crypto.randomInt(0, CAPTCHA_ALPHABET.length)]
  ).join('');
  const jti = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + env.captcha.ttlSeconds * 1000;

  const payload = {
    jti,
    h: hashAnswer(key, jti, code),
    exp,
    act: CAPTCHA_ACTION,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signText(key, encoded);

  storeChallenge(jti, exp);

  const svg = renderCaptchaSvg(code);
  const captchaImage = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;

  return {
    captchaToken: `${encoded}.${sig}`,
    captchaImage,
    expiresIn: env.captcha.ttlSeconds,
  };
};

/**
 * Valida y consume un desafío CAPTCHA contra el token firmado y la respuesta ingresada.
 *
 * @param {string} token - Token firmado devuelto por `createCaptchaChallenge`.
 * @param {string} answer - Respuesta ingresada por el usuario.
 * @returns {{ ok: true } | { ok: false, status: number, code: string, message: string }} Resultado de la verificación.
 */
export const verifyCaptchaToken = (token, answer) => {
  const rawToken = String(token || '').trim();
  const normalizedAnswer = String(answer || '').trim().toUpperCase();

  if (!rawToken || !normalizedAnswer) {
    return {
      ok: false,
      status: 400,
      code: 'CAPTCHA_REQUIRED',
      message: 'Completá el código de verificación.',
    };
  }

  if (rawToken.length > 512 || normalizedAnswer.length > 32) {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_INVALID',
      message: 'El código de verificación es inválido. Generá uno nuevo.',
    };
  }

  const parts = rawToken.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_INVALID',
      message: 'El código de verificación es inválido. Generá uno nuevo.',
    };
  }

  const [encoded, sig] = parts;
  const key = getSigningKey();
  const expectedSig = signText(key, encoded);

  if (!safeEqualUtf8(sig, expectedSig)) {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_INVALID',
      message: 'El código de verificación es inválido. Generá uno nuevo.',
    };
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_INVALID',
      message: 'El código de verificación es inválido. Generá uno nuevo.',
    };
  }

  if (
    !payload ||
    payload.act !== CAPTCHA_ACTION ||
    typeof payload.jti !== 'string' ||
    typeof payload.h !== 'string' ||
    !Number.isFinite(payload.exp)
  ) {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_INVALID',
      message: 'El código de verificación es inválido. Generá uno nuevo.',
    };
  }

  const now = Date.now();
  if (payload.exp <= now) {
    pendingChallenges.delete(payload.jti);
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_EXPIRED',
      message: 'El código de verificación venció. Generá uno nuevo.',
    };
  }

  // Consumo atómico de un solo uso: impide reintentos múltiples o replay con el mismo token.
  const storedExp = pendingChallenges.get(payload.jti);
  const existed = pendingChallenges.delete(payload.jti);
  if (!existed || !storedExp || storedExp <= now) {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_EXPIRED',
      message: 'El código de verificación venció o ya fue utilizado. Generá uno nuevo.',
    };
  }

  const actualHash = hashAnswer(key, payload.jti, normalizedAnswer);
  if (!safeEqualHex(actualHash, payload.h)) {
    return {
      ok: false,
      status: 403,
      code: 'CAPTCHA_INVALID',
      message: 'El código de verificación es incorrecto. Intentá de nuevo.',
    };
  }

  return { ok: true };
};

/**
 * Middleware de Express que exige y valida el desafío CAPTCHA antes de ejecutar la lógica de login.
 *
 * @param {import('express').Request} req - Objeto de solicitud de Express.
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @param {import('express').NextFunction} next - Función para continuar al siguiente middleware.
 */
export const verifyCaptcha = (req, res, next) => {
  if (!env.captcha.enabled) return next();

  const result = verifyCaptchaToken(req.body?.captchaToken, req.body?.captchaAnswer);
  if (!result.ok) {
    return res.status(result.status).json({ message: result.message, code: result.code });
  }
  return next();
};
