/**
 * @file attachment.entity.js
 * @description Definición del modelo Sequelize para la entidad 'Attachment' (Archivos Adjuntos).
 * Almacena los archivos adjuntos (fotografías, notas de voz en audio o documentos) vinculados a una
 * actividad comercial o a una orden de servicio técnico.
 *
 * El contenido binario se almacena directamente como una cadena en formato Data URL (base64) en la columna
 * `content` (LONGTEXT). Por razones de optimización de memoria y ancho de banda, el scope por defecto excluye
 * `content`, requiriendo invocar el scope explícito `withContent` cuando se necesite descargar o visualizar el archivo.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Tipos de adjuntos permitidos en el sistema.
 */
export const ATTACHMENT_TYPES = ['foto', 'audio', 'documento'];

// Adjunto de una actividad (o de una orden de servicio). El archivo se guarda como
// data URL en `content`, que no se trae salvo con el scope `withContent`.
// Tabla de detalle: la maneja el repository de actividades.
export const Attachment = sequelize.define('Attachment', {
  // Identificador único del adjunto (clave primaria autoincremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Clave foránea que asocia el adjunto a una Actividad (opcional si pertenece a una orden de servicio)
  activityId: { type: DataTypes.INTEGER, allowNull: true },

  // Clave foránea que asocia el adjunto a una Orden de Servicio (opcional si pertenece a una actividad)
  serviceOrderId: { type: DataTypes.INTEGER, allowNull: true },

  // Categoría del archivo adjunto ('foto', 'audio' o 'documento')
  type: { type: DataTypes.STRING(12), allowNull: false, validate: { isIn: [ATTACHMENT_TYPES] } },

  // Nombre original o sugerido del archivo subido
  fileName: { type: DataTypes.STRING(200), allowNull: true },

  // Tipo MIME del archivo (por ejemplo, 'image/jpeg', 'audio/webm', 'application/pdf')
  mimeType: { type: DataTypes.STRING(100), allowNull: true },

  // Tamaño estimado del archivo en kilobytes
  sizeKb: { type: DataTypes.INTEGER, allowNull: true },

  // Contenido completo del archivo codificado en base64 como Data URL (excluido en consultas por defecto)
  content: { type: DataTypes.TEXT('long'), allowNull: false },

  // Fecha y hora en la que se subió el adjunto al sistema
  uploadedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'attachments', // Nombre de la tabla en MySQL
  // Configuración de scopes para optimizar lecturas masivas
  defaultScope: {
    attributes: { exclude: ['content'] }, // Excluye la columna pesada `content` en consultas regulares
  },
  scopes: {
    withContent: {}, // Scope explícito que incluye todas las columnas (incluso `content`)
  },
});
