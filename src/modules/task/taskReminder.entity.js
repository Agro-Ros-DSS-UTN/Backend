/**
 * @file taskReminder.entity.js
 * @description Modelo Sequelize de `task_reminders`: la cola persistente de mails de tareas.
 * Hay una fila por persona y por aviso. Como vive en la base, un reinicio del servidor no
 * pierde recordatorios, y `dedupeKey` (única) impide programar dos veces el mismo.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/** Tipos de mail que pasan por la cola */
export const REMINDER_KINDS = ['Recordatorio', 'Asignacion'];

/** Estados de una fila de la cola */
export const REMINDER_STATUSES = ['Pendiente', 'Enviando', 'Enviado', 'Cancelado', 'Omitido', 'Fallido'];

export const TaskReminder = sequelize.define('TaskReminder', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  taskId: { type: DataTypes.INTEGER, allowNull: false },
  userId: { type: DataTypes.STRING(20), allowNull: false },
  kind: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Recordatorio', validate: { isIn: [REMINDER_KINDS] } },
  /** Anticipación en minutos (null en el mail de asignación) */
  offsetMinutes: { type: DataTypes.INTEGER, allowNull: true },
  /** Momento del envío, en UTC */
  remindAt: { type: DataTypes.DATE, allowNull: false },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Pendiente', validate: { isIn: [REMINDER_STATUSES] } },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  /** Próximo reintento después de un error de SMTP */
  nextAttemptAt: { type: DataTypes.DATE, allowNull: true },
  /** Cuándo la reservó un barrido (permite recuperar filas de un proceso que se cortó) */
  lockedAt: { type: DataTypes.DATE, allowNull: true },
  sentAt: { type: DataTypes.DATE, allowNull: true },
  lastError: { type: DataTypes.STRING(255), allowNull: true },
  dedupeKey: { type: DataTypes.STRING(120), allowNull: false },
}, {
  tableName: 'task_reminders',
  indexes: [
    { name: 'uq_task_reminders_dedupe', unique: true, fields: ['dedupe_key'] },
    { name: 'ix_task_reminders_status_date', fields: ['status', 'remind_at'] },
    { name: 'ix_task_reminders_task', fields: ['task_id'] },
  ],
});
