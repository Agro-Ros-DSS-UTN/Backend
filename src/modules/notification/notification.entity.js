/**
 * @file notification.entity.js
 * @description Definición del modelo Sequelize para la entidad 'Notification'.
 * Representa las notificaciones generadas en el sistema para cada usuario,
 * asociadas opcionalmente a otras entidades comerciales u operativas.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Modelo Sequelize para la tabla 'notifications'.
 * Almacena los avisos y alertas dirigidos a un usuario específico.
 */
export const Notification = sequelize.define('Notification', {
  // Identificador único auto-incremental de la notificación
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Identificador del usuario destinatario de la notificación
  userId: { type: DataTypes.STRING(20), allowNull: false },

  // Tipo o categoría del evento notificado (ej. asignación, alerta, recordatorio)
  type: { type: DataTypes.STRING(30), allowNull: false },

  // Mensaje descriptivo o contenido del aviso (máximo 255 caracteres)
  message: { type: DataTypes.STRING(255), allowNull: false },

  // Nombre de la entidad del sistema relacionada (opcional, ej. 'Task', 'Promotion')
  entity: { type: DataTypes.STRING(30), allowNull: true },

  // Identificador de la entidad relacionada para permitir redirección o trazabilidad
  entityId: { type: DataTypes.STRING(30), allowNull: true },

  // Estado de lectura de la notificación (false por defecto, true cuando el usuario la leyó)
  isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },

  // Fecha y hora en la que se generó la notificación (por defecto la fecha actual)
  occurredAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'notifications' });
