/**
 * @file calendarEventDeletion.entity.js
 * @description Modelo Sequelize de `calendar_event_deletions`: eventos de Google Calendar que hay
 * que borrar. Se anotan en la misma transacción que quita al asignado o elimina la tarea, así el
 * borrado se puede reintentar aunque la tarea ya no exista.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

export const CalendarEventDeletion = sequelize.define('CalendarEventDeletion', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  userId: { type: DataTypes.STRING(20), allowNull: false },
  calendarId: { type: DataTypes.STRING(255), allowNull: false },
  eventId: { type: DataTypes.STRING(255), allowNull: false },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'calendar_event_deletions' });
