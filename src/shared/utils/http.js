/**
 * @file http.js
 * @description Utilidades HTTP, formateadores de respuesta y clases de error estandarizadas para controladores.
 * 
 * Proporciona:
 *  - Clase de error de aplicación `AppError` para transportar códigos HTTP y metadatos de validación.
 *  - Funciones auxiliares para lanzar errores HTTP habituales (400, 403, 404, 409).
 *  - Envoltura `asyncHandler` para capturar excepciones asíncronas en controladores sin bloques try/catch repetitivos.
 *  - Utilidades de sanitización de parámetros (prevención de asignación masiva con `pick`, validación de enteros con `toInt` e `idParam`).
 *  - Estandarización de respuestas JSON de éxito (`ok` para 200 y `created` para 201).
 */

// Utilidades HTTP comunes a todos los controladores.

/**
 * Clase de error personalizada que extiende Error nativo para adjuntar información HTTP.
 */
export class AppError extends Error {
  /**
   * Crea una instancia de AppError.
   * 
   * @param {number} status - Código de estado HTTP (ej. 400, 403, 404, 409, 500).
   * @param {string} message - Mensaje descriptivo del error en español para el cliente.
   * @param {Object} [options] - Parámetros adicionales.
   * @param {string} [options.code] - Código interno de error para identificación en el frontend.
   * @param {Object} [options.fields] - Mapa con los campos que fallaron la validación.
   */
  constructor(status, message, { code, fields } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/**
 * Genera un error HTTP 400 Bad Request típicamente asociado a fallos de validación de entradas.
 * 
 * @param {string} message - Mensaje explicativo del error.
 * @param {Object} [fields] - Detalle de los campos con formato o contenido inválido.
 * @returns {AppError} Instancia de error configurada con status 400 y código 'VALIDATION'.
 */
export const badRequest = (message, fields) => new AppError(400, message, { code: 'VALIDATION', fields });

/**
 * Genera un error HTTP 403 Forbidden cuando el usuario autenticado carece de permisos para la acción.
 * 
 * @param {string} [message='No tenés permisos para realizar esta acción'] - Mensaje explicativo.
 * @returns {AppError} Instancia de error configurada con status 403 y código 'FORBIDDEN_ACTION'.
 */
export const forbidden = (message = 'No tenés permisos para realizar esta acción') => new AppError(403, message, { code: 'FORBIDDEN_ACTION' });

/**
 * Genera un error HTTP 404 Not Found cuando un recurso solicitado no existe en la base de datos.
 * 
 * @param {string} [what='Recurso'] - Nombre del recurso o entidad no encontrada.
 * @returns {AppError} Instancia de error configurada con status 404 y código 'NOT_FOUND'.
 */
export const notFound = (what = 'Recurso') => new AppError(404, `${what} no encontrado`, { code: 'NOT_FOUND' });

/**
 * Genera un error HTTP 409 Conflict para colisiones de datos únicos o estados incompatibles.
 * 
 * @param {string} message - Mensaje descriptivo del conflicto.
 * @param {Object} [extra={}] - Propiedades o metadatos adicionales a adjuntar al error.
 * @returns {AppError} Instancia de error configurada con status 409 y código 'CONFLICT'.
 */
export const conflict = (message, extra = {}) => Object.assign(new AppError(409, message, { code: 'CONFLICT' }), extra);

/**
 * Envoltorio de alto orden para controladores asíncronos de Express.
 * Atrapa cualquier promesa rechazada o error y lo redirige automáticamente a `next(error)`,
 * derivándolo al middleware centralizado de manejo de errores (`errorHandler`).
 * 
 * @param {Function} fn - Función del controlador que retorna una Promesa.
 * @returns {import('express').RequestHandler} Middleware de Express protegido.
 */
// Envuelve un controlador async y deriva cualquier error al errorHandler.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Extrae y retorna únicamente las propiedades permitidas de un objeto (filtro de lista blanca).
 * Mitiga vulnerabilidades de asignación masiva (Mass Assignment) impidiendo que campos no autorizados
 * enviados en el `req.body` lleguen a la capa de persistencia.
 * 
 * @param {Object} obj - Objeto de origen (usualmente req.body o query).
 * @param {string[]} keys - Arreglo con los nombres de claves permitidas.
 * @returns {Object} Objeto depurado que contiene solo las claves especificadas presentes en el origen.
 */
// Copia solo los campos permitidos (evita asignación masiva desde req.body).
export const pick = (obj, keys) => {
  const out = {};
  for (const k of keys) if (obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
};

/**
 * Convierte de forma segura un valor a número entero.
 * Si el valor es indefinido, nulo o cadena vacía, retorna null. Si no es un entero válido, retorna NaN.
 * 
 * @param {*} v - Valor de entrada a transformar.
 * @returns {number|null|NaN} Número entero parseado, null si estaba ausente, o NaN si no es entero.
 */
export const toInt = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
};

/**
 * Extrae, valida y convierte un parámetro de ruta a un número entero positivo (ID de entidad).
 * Si el parámetro no es un número entero mayor o igual a 1, lanza un error 400 Bad Request.
 * 
 * @param {import('express').Request} req - Objeto de solicitud de Express con `req.params`.
 * @param {string} [name='id'] - Nombre del parámetro de ruta en la URL (ej. 'id', 'companyId').
 * @returns {number} ID numérico validado.
 * @throws {AppError} 400 Bad Request si el parámetro no es válido.
 */
export const idParam = (req, name = 'id') => {
  const n = toInt(req.params[name]);
  if (!n || Number.isNaN(n) || n < 1) throw badRequest(`El parámetro ${name} no es válido`);
  return n;
};

/**
 * Responde una petición exitosa con estado HTTP 200 OK y estructura JSON unificada `{ data, ...extra }`.
 * 
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @param {*} data - Carga útil o información principal de la respuesta.
 * @param {Object} [extra={}] - Metadatos adicionales (ej. paginación, totales, filtros aplicados).
 */
export const ok = (res, data, extra = {}) => res.json({ data, ...extra });

/**
 * Responde una creación exitosa con estado HTTP 201 Created y estructura `{ message, data }`.
 * 
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @param {*} data - Entidad o recurso recién creado.
 * @param {string} message - Mensaje descriptivo de la acción realizada.
 */
export const created = (res, data, message) => res.status(201).json({ message, data });
