/**
 * @file taskAssignee.entity.js
 * @description Modelo Sequelize para la tabla intermedia `task_assignees`.
 * Modela la relación de muchos a muchos (N:M) entre Tareas (`Task`) y Usuarios (`User`).
 * Registra cada asignación de un usuario a una tarea y el estado de su evento de Google Calendar.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Asignado de una tarea (Tarea N:M Usuario), con su evento de calendario. Tabla intermedia: la maneja el repository de tareas.
export const TaskAssignee = sequelize.define('TaskAssignee', {
  /** Clave primaria autoincremental de la asignación */
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  
  /** Identificador de la tarea vinculada (FK a tasks) */
  taskId: { type: DataTypes.INTEGER, allowNull: false },
  
  /** Identificador del usuario asignado (FK a users) */
  userId: { type: DataTypes.STRING(20), allowNull: false },
  
  /** ID del evento en el calendario «Tareas CRM» del usuario asignado */
  calendarEventId: { type: DataTypes.STRING(255), allowNull: true },

  /** Estado del evento: Sincronizado, Pendiente (se reintenta) o Error; null si no corresponde */
  calendarSyncStatus: { type: DataTypes.STRING(20), allowNull: true },

  /** Último error de Google Calendar, para diagnóstico */
  calendarSyncError: { type: DataTypes.STRING(255), allowNull: true },
  
  /** Sin uso desde la migración 0014 (los avisos viven en task_reminders) */
  reminder48hSent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'reminder_48h_sent' },
  
  /** Sin uso desde la migración 0014 (los avisos viven en task_reminders) */
  reminder24hSent: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'reminder_24h_sent' },
}, { 
  /** Nombre físico de la tabla en la base de datos */
  tableName: 'task_assignees' 
});
