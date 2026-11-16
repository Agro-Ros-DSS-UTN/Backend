/**
 * @file errorHandler.middleware.js
 * @description Middlewares centralizados para el tratamiento de errores y rutas no encontradas (404).
 * Captura excepciones operativas (`AppError`), fallos de parseo de payloads (JSON inválido o cuerpo demasiado grande)
 * y excepciones de base de datos de Sequelize (validaciones, restricciones de unicidad y claves foráneas).
 * Unifica las respuestas JSON hacia el cliente con códigos HTTP claros y mensajes legibles en español,
 * manteniendo los detalles técnicos sensibles protegidos en entornos de producción.
 */

import { env } from '../config/env.js';
import { AppError } from '../utils/http.js';

// Manejo centralizado de errores: el cliente recibe un mensaje claro en
// español; el detalle técnico (SQL, stack) queda solo en el log del servidor.
/**
 * Middleware central de manejo de errores de Express.
 * Intercepta cualquier excepción ocurrida en las rutas o controladores y genera una respuesta JSON unificada.
 *
 * @param {Error|AppError} err - Objeto de error capturado.
 * @param {object} req - Objeto de solicitud HTTP de Express.
 * @param {object} res - Objeto de respuesta HTTP de Express.
 * @param {Function} next - Función para delegar al siguiente middleware.
 */
export const errorHandler = (err, req, res, next) => {
  // Si los encabezados ya fueron enviados al cliente, delega en el manejador nativo de Express
  if (res.headersSent) return next(err);

  // 1. Errores operacionales controlados de la aplicación (instancias de AppError)
  if (err instanceof AppError) {
    return res.status(err.status).json({ message: err.message, code: err.code, fields: err.fields, ...(err.existing ? { existing: err.existing } : {}) });
  }

  // 2. Errores originados por el middleware body-parser de Express
  // Payload que supera el límite configurado (BODY_LIMIT)
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'El contenido enviado es demasiado grande', code: 'PAYLOAD_TOO_LARGE' });
  }
  // Error de sintaxis al parsear el cuerpo JSON de la petición
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'El cuerpo del pedido no es un JSON válido', code: 'BAD_JSON' });
  }

  // 3. Errores específicos lanzados por el ORM Sequelize
  switch (err.name) {
    // Falla de validación en la capa de modelos de Sequelize (ej. campos vacíos o con formato inválido)
    case 'SequelizeValidationError':
      return res.status(400).json({
        message: 'Hay datos inválidos',
        code: 'VALIDATION',
        fields: Object.fromEntries((err.errors || []).map((e) => [e.path, e.validatorKey || e.message])),
      });
    // Violación de restricción de clave única o primaria duplicada
    case 'SequelizeUniqueConstraintError':
      return res.status(409).json({ message: 'Ya existe un registro con esos datos', code: 'DUPLICATE', fields: Object.fromEntries((err.errors || []).map((e) => [e.path, 'duplicate'])) });
    // Violación de integridad referencial de clave foránea
    case 'SequelizeForeignKeyConstraintError': {
      const deleting = req.method === 'DELETE';
      return res.status(409).json({
        message: deleting
          ? 'No se puede eliminar porque tiene registros asociados. Podés darlo de baja en su lugar.'
          : 'Alguna referencia indicada no existe',
        code: 'FOREIGN_KEY',
      });
    }
    default:
      break;
  }

  // 4. Errores inesperados o internos del servidor (HTTP 500)
  // Registra el error completo en el log del servidor para depuración
  console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({
    message: 'Hubo un error interno en el servidor',
    code: 'INTERNAL',
    // En entornos de desarrollo muestra el mensaje técnico, en producción se oculta por seguridad
    ...(env.isProd ? {} : { detail: err.message }),
  });
};

/**
 * Middleware para capturar solicitudes a endpoints o métodos no registrados en el enrutador de Express.
 * Responde con un error estándar 404 (Not Found).
 *
 * @param {object} req - Objeto de solicitud HTTP de Express.
 * @param {object} res - Objeto de respuesta HTTP de Express.
 */
export const notFoundHandler = (req, res) => res.status(404).json({ message: `La ruta ${req.method} ${req.path} no existe`, code: 'NOT_FOUND' });
