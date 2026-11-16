/**
 * @file validation.js
 * @description Utilidades de validación, sanitización y normalización de datos para la API.
 * 
 * Biblioteca liviana y autosuficiente (sin dependencias pesadas de terceros).
 * Proporciona:
 *  - Manejo consistente de fechas y horas adaptadas al huso horario oficial de Argentina (UTC-3).
 *  - Comprobación de campos obligatorios, cadenas de texto, rangos numéricos y listas de valores (enums).
 *  - Validación e inspección de archivos adjuntos en Data URLs Base64:
 *     * Restricción por tipo MIME y cálculo del tamaño en bytes.
 *     * Verificación de firmas binarias (magic bytes) para PNG, JPEG, GIF, WebP y PDF.
 *     * Rechazo de PDFs con código JavaScript ejecutable incrustado.
 *     * Detección de texto malicioso o scripts en archivos declarados como audio.
 *  - Validación algorítmica de CUIT argentino (módulo 11) y formateo visual.
 *  - Escape de entidades HTML para prevención de inyecciones XSS en correos y vistas.
 */

import { badRequest } from './http.js';

// Validaciones chicas y explícitas (sin dependencias). Cada función lanza un
// 400 con un mensaje en español que la interfaz puede mostrar tal cual.

/** Diferencial de huso horario para Argentina (UTC-3) */
const ZONE_AR = '-03:00'; // Argentina no usa horario de verano desde 2009

/**
 * Parsea y normaliza un valor de fecha y hora asegurando el huso horario de Argentina.
 * Acepta instancias de Date, cadenas ISO completas con zona o cadenas locales (YYYY-MM-DDTHH:MM).
 * Si no se provee zona, asume automáticamente UTC-3 para evitar desfases horarios indeseados.
 * 
 * @param {*} value - Valor recibido (Date, ISO string, etc.).
 * @param {string} [field='dateTime'] - Nombre del campo para el mensaje de error.
 * @returns {Date|null} Instancia de Date válida o null si el valor estaba vacío.
 * @throws {AppError} 400 Bad Request si el formato no es parseable.
 */
// Fecha y hora: acepta ISO con zona ("2026-10-09T17:00:00.000Z") o sin zona
// ("2026-10-09T14:00"), que se interpreta como hora de Argentina. Así deja de
// pasar que una visita cargada a las 14:00 se muestre a las 11:00.
export const parseDateTime = (value, field = 'dateTime') => {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) return value;
  const s = String(value).trim();
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(s);
  const withTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?/.test(s);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s);
  let d;
  if (hasZone) d = new Date(s);
  else if (withTime) d = new Date(`${s.replace(' ', 'T')}${s.length === 16 ? ':00' : ''}${ZONE_AR}`);
  else if (dateOnly) d = new Date(`${s}T00:00:00${ZONE_AR}`);
  if (!d || Number.isNaN(d.getTime())) throw badRequest(`La fecha y hora (${field}) no es válida`, { [field]: 'invalidFormat' });
  return d;
};

/**
 * Valida y extrae una fecha simple en formato 'AAAA-MM-DD'.
 * 
 * @param {*} value - Valor de la fecha a validar.
 * @param {string} [field='date'] - Nombre del campo reportado ante errores.
 * @returns {string|null} Cadena en formato YYYY-MM-DD o null si estaba vacía.
 * @throws {AppError} 400 Bad Request si no coincide con el formato de fecha ISO o representa una fecha inválida.
 */
export const parseDate = (value, field = 'date') => {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())) {
    throw badRequest(`La fecha (${field}) no es válida (formato AAAA-MM-DD)`, { [field]: 'invalidFormat' });
  }
  return s;
};

/**
 * Comprueba que una lista de propiedades obligatorias existan y no contengan valores en blanco.
 * 
 * @param {Object} obj - Objeto a inspeccionar (generalmente req.body).
 * @param {string[]} fields - Lista de nombres de campos que deben estar presentes y con contenido.
 * @throws {AppError} 400 Bad Request detallando todos los campos faltantes.
 */
export const required = (obj, fields) => {
  const missing = fields.filter((c) => obj[c] === undefined || obj[c] === null || String(obj[c]).trim() === '');
  if (missing.length) throw badRequest(`Faltan campos obligatorios: ${missing.join(', ')}`, Object.fromEntries(missing.map((f) => [f, 'required'])));
};

/**
 * Valida que un valor coincida con uno de los elementos permitidos dentro de una lista fija (enum).
 * Si el valor es nulo o vacío, lo deja pasar sin error.
 * 
 * @param {*} value - Valor recibido.
 * @param {Array<*>} options - Arreglo con las opciones válidas permitidas.
 * @param {string} field - Nombre del campo para el mensaje de error.
 * @returns {*} El valor original si es válido.
 * @throws {AppError} 400 Bad Request si el valor no forma parte de las opciones permitidas.
 */
export const oneOf = (value, options, field) => {
  if (value === undefined || value === null || value === '') return value;
  if (!options.includes(value)) throw badRequest(`${field} debe ser uno de: ${options.join(', ')}`, { [field]: 'notAllowed' });
  return value;
};

/**
 * Valida y castea un valor a número, permitiendo restringir mínimos, máximos y requerir enteros.
 * 
 * @param {*} value - Valor numérico o convertible a número.
 * @param {string} field - Nombre del campo para el mensaje de error.
 * @param {Object} [options] - Criterios de validación numérica.
 * @param {number} [options.min] - Valor mínimo permitido inclusive.
 * @param {number} [options.max] - Valor máximo permitido inclusive.
 * @param {boolean} [options.integer=false] - Si es true, exige que el número sea entero.
 * @returns {number|null} Número parseado o null si estaba vacío.
 * @throws {AppError} 400 Bad Request si no es un número válido o no cumple los límites.
 */
export const number = (value, field, { min, max, integer = false } = {}) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (Number.isNaN(n) || (integer && !Number.isInteger(n)) || (min !== undefined && n < min) || (max !== undefined && n > max)) {
    throw badRequest(`${field} no es un número válido`, { [field]: 'invalidNumber' });
  }
  return n;
};

/**
 * Valida y recorta una cadena de texto, verificando que no supere la longitud máxima establecida.
 * Si la cadena resultante está vacía, la convierte en null para mantener consistencia en la base de datos.
 * 
 * @param {*} value - Valor de texto a procesar.
 * @param {string} field - Nombre del campo para el mensaje de error.
 * @param {number} [max=255] - Límite máximo de caracteres permitidos.
 * @returns {string|null|undefined} Cadena limpia, null si queda vacía, o undefined si no fue provista.
 * @throws {AppError} 400 Bad Request si la longitud supera el tope.
 */
export const text = (value, field, max = 255) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const s = String(value).trim();
  if (s.length > max) throw badRequest(`${field} supera los ${max} caracteres`, { [field]: 'tooLong' });
  return s === '' ? null : s;
};

// Archivos embebidos como data URL: solo tipos permitidos y con tamaño máximo.
/** Expresión regular para validar el formato estándar Data URL base64 de imágenes, audios o documentos PDF */
const ALLOWED_MIME = /^data:(image\/(png|jpe?g|webp|gif)|audio\/(webm|ogg|mpeg|mp4|wav|x-m4a)|application\/pdf)(;[^,]*)?;base64,/i;

/**
 * Valida un archivo embebido codificado como Data URL Base64.
 * Comprueba que el tipo MIME sea admitido, calcula el peso real decodificado en MB y verifica
 * la coherencia de la firma binaria del archivo.
 * 
 * @param {*} value - Cadena Data URL base64.
 * @param {string} field - Nombre del campo del archivo.
 * @param {number} [maxMb=6] - Peso máximo permitido en megabytes (por defecto 6 MB).
 * @returns {string|null|undefined} La cadena Data URL validada, null o undefined.
 * @throws {AppError} 400 Bad Request si el formato, tamaño o contenido no son válidos.
 */
export const dataUrl = (value, field, maxMb = 6) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const s = String(value);
  if (!ALLOWED_MIME.test(s)) throw badRequest(`${field}: formato de archivo no permitido (imágenes, audio o PDF)`, { [field]: 'typeNotAllowed' });
  // Cálculo exacto del peso decodificado en bytes: 4 caracteres Base64 = 3 bytes de datos
  const bytes = Math.ceil(((s.length - s.indexOf(',') - 1) * 3) / 4);
  if (bytes > maxMb * 1024 * 1024) throw badRequest(`${field}: el archivo supera ${maxMb} MB`, { [field]: 'tooLarge' });
  // Verificación profunda del contenido y de los magic bytes
  checkContent(s, field);
  return s;
};

// El tipo que declara el navegador se puede falsear: se mira también el contenido.
// Imágenes y PDF tienen que empezar con su firma real; un audio no puede ser texto
// (HTML, script). Un PDF con JavaScript adentro se rechaza.

/**
 * Compara los primeros bytes de un Buffer contra una firma binaria de referencia.
 * 
 * @param {Buffer} buf - Buffer del archivo a examinar.
 * @param {number[]} sig - Array de bytes esperados de la firma mágica.
 * @param {number} [offset=0] - Posición inicial en el buffer para la comprobación.
 * @returns {boolean} Verdadero si los bytes coinciden exactamente.
 */
const startsWith = (buf, sig, offset = 0) => sig.every((b, i) => buf[offset + i] === b);

/**
 * Firmas binarias (Magic Bytes) de formatos de imagen admitidos:
 *  - PNG:  89 50 4E 47
 *  - JPEG: FF D8 FF
 *  - GIF:  47 49 46 38
 *  - WebP: RIFF ... WEBP
 */
const IMAGE_SIGNATURES = [
  (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47]), // PNG
  (b) => startsWith(b, [0xff, 0xd8, 0xff]), // JPEG
  (b) => startsWith(b, [0x47, 0x49, 0x46, 0x38]), // GIF
  (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8), // WebP
];

/**
 * Detecta si los primeros bytes decodificados se asemejan a texto, HTML, SVG o scripts sospechosos.
 * 
 * @param {Buffer} b - Buffer con la cabecera del archivo.
 * @returns {boolean} Verdadero si el encabezado luce como código o texto sin formato.
 */
const looksLikeText = (b) => {
  const head = b.subarray(0, 64).toString('latin1').trimStart().toLowerCase();
  return head.startsWith('<') || head.startsWith('{') || /^(<!doctype|<html|<svg|<script|<\?xml)/.test(head);
};

/**
 * Inspecciona los primeros bytes del archivo Base64 para corroborar que correspondan
 * a su tipo MIME declarado y rechaza payloads peligrosos (ej. PDFs con JavaScript incrustado).
 * 
 * @param {string} s - Cadena completa Data URL en base64.
 * @param {string} field - Nombre del campo a reportar en errores.
 * @throws {AppError} 400 Bad Request si el archivo no coincide con su firma o contiene scripts.
 */
const checkContent = (s, field) => {
  const mime = s.slice(5, s.indexOf(';')).toLowerCase();
  const b64 = s.slice(s.indexOf(',') + 1);
  const head = Buffer.from(b64.slice(0, 64), 'base64');
  const reject = () => {
    throw badRequest(`${field}: el contenido del archivo no corresponde a su tipo`, { [field]: 'contentMismatch' });
  };
  if (mime.startsWith('image/')) {
    // Valida que el archivo posea alguna de las firmas de imagen autorizadas
    if (!IMAGE_SIGNATURES.some((ok) => ok(head))) reject();
  } else if (mime === 'application/pdf') {
    // Valida la firma '%PDF' al inicio del documento
    if (!startsWith(head, [0x25, 0x50, 0x44, 0x46])) reject(); // %PDF
    const body = Buffer.from(b64, 'base64').toString('latin1');
    // Rechaza PDFs con objetos /JavaScript o /JS para evitar ejecución de scripts maliciosos
    if (/\/(JavaScript|JS)\b/.test(body)) {
      throw badRequest(`${field}: el PDF tiene código JavaScript y no se acepta`, { [field]: 'pdfScript' });
    }
  } else if (mime.startsWith('audio/')) {
    // Si se declara como audio pero contiene texto/HTML/XML/SVG, se rechaza
    if (looksLikeText(head)) reject();
  }
};

/**
 * Valida y normaliza un enlace web HTTP o HTTPS.
 * 
 * @param {*} value - Cadena con la URL a comprobar.
 * @param {string} field - Nombre del campo reportado.
 * @returns {string|null|undefined} URL canónica validada, null o undefined.
 * @throws {AppError} 400 Bad Request si no es una URL con protocolo http o https.
 */
export const urlHttp = (value, field) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  try {
    const u = new URL(String(value));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error();
    return u.toString();
  } catch {
    throw badRequest(`${field} debe ser un enlace http(s) válido`, { [field]: 'invalidUrl' });
  }
};

/**
 * Valida un número de CUIT / CUIL de la República Argentina mediante el algoritmo de dígito verificador Módulo 11.
 * 
 * @param {string|number} cuit - CUIT con o sin guiones separadores.
 * @returns {boolean} Verdadero si tiene 11 dígitos y el dígito verificador calculado coincide con el último dígito.
 */
// CUIT argentino con dígito verificador.
export const isValidCuit = (cuit) => {
  const d = String(cuit || '').replace(/\D/g, '');
  if (d.length !== 11) return false;
  // Factores de ponderación oficiales de AFIP
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, p, i) => acc + p * Number(d[i]), 0);
  let dv = 11 - (sum % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  return dv === Number(d[10]);
};

/**
 * Formatea un CUIT numérico de 11 dígitos al formato estándar visual 'XX-XXXXXXXX-X'.
 * Si el valor no posee 11 dígitos, devuelve la cadena recortada sin alterar.
 * 
 * @param {string|number} cuit - CUIT a formatear.
 * @returns {string} CUIT formateado con guiones.
 */
export const formatCuit = (cuit) => {
  const d = String(cuit || '').replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : String(cuit || '').trim();
};

/**
 * Escapa caracteres especiales de HTML (&, <, >, ", ') convirtiéndolos a sus entidades seguras correspondientes.
 * Protege contra inyecciones XSS al renderizar contenido dinámico en plantillas HTML de correos o respuestas.
 * 
 * @param {*} s - Cadena o valor a escapar.
 * @returns {string} Cadena sanitizada para inserción segura en HTML.
 */
export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Obtiene la fecha actual en la República Argentina en formato ISO simple 'AAAA-MM-DD'.
 * Utiliza Intl.DateTimeFormat con la zona horaria 'America/Argentina/Buenos_Aires'
 * para evitar que el huso horario del servidor altere la fecha del día.
 * 
 * @returns {string} Fecha de hoy en Argentina (ej. '2026-11-16').
 */
// Fecha de hoy en Argentina (AAAA-MM-DD), sin depender de la zona horaria del servidor.
export const todayAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
