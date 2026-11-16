/**
 * @file taskAssignee.entity.js
 * @description Modelo Sequelize para la tabla intermedia `task_assignees`.
 * Modela la relación de muchos a muchos (N:M) entre Tareas (`Task`) y Usuarios (`User`).
 * Registra cada asignación de un usuario a una tarea, guardando además el identificador
 * del evento creado en Google Calendar y el control de envío de recordatorios automáticos por email.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Asignado de una tarea (Tarea N:M Usuario), con su evento de calendario y los
// recordatorios ya enviados. Tabla intermedia: la maneja el repository de tareas.
export const TaskAssignee = sequelize.define('TaskAssignee', {
  /** Clave primaria autoincremental de la asignación */
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  
  /** Identificador de la tarea vinculada (FK a tasks) */
  taskId: { type: DataTypes.INTEGER, allowNull: false },
  
  /** Identificador del usuario asignado (FK a users) */
  userId: { type: DataTypes.STRING(20), allowNull: false },
  
  /** ID del evento creado en la API de Google Calendar del usuario asignado */
  calendarEventId: { type: DataTypes.STRING(255), allowNull: true },
  
  /** Indica si ya se envió el correo de recordatorio de 48 horas previas al vencimiento */
  reminder48hSent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'reminder_48h_sent' },
  
  /** Indica si ya se envió el correo de recordatorio de 24 horas previas al vencimiento */
  reminder24hSent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'reminder_24h_sent' },
}, { 
  /** Nombre físico de la tabla en la base de datos */
  tableName: 'task_assignees' 
});
