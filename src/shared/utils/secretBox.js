/**
 * @file secretBox.js
 * @description Cifrado autenticado (AES-256-GCM) para secretos que se guardan en la base.
 * `context` ata el texto cifrado a su dueño: copiarlo a la fila de otro usuario no sirve.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Interpreta una clave de 32 bytes escrita en hexadecimal (64 caracteres) o base64.
 * @param {string} value - Clave en texto.
 * @returns {Buffer|null} Clave lista para usar, o null si no mide 32 bytes.
 */
export const parseKey = (value) => {
  const s = String(value || '').trim();
  const key = /^[0-9a-f]{64}$/i.test(s) ? Buffer.from(s, 'hex') : Buffer.from(s, 'base64');
  return key.length === 32 ? key : null;
};

/** Cifra un texto. Formato: v1.<iv>.<etiqueta>.<datos>, en base64url. */
export const seal = (plain, key, context) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', ...[iv, c.getAuthTag(), data].map((b) => b.toString('base64url'))].join('.');
};

/** Descifra un texto generado por `seal`. Lanza si la clave, el contexto o los datos no coinciden. */
export const open = (sealed, key, context) => {
  const [version, iv, tag, data] = String(sealed).split('.');
  if (version !== 'v1') throw new Error('Formato de secreto desconocido');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 })
    .setAAD(Buffer.from(context))
    .setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
};
