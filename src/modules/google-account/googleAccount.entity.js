/**
 * @file googleAccount.entity.js
 * @description Modelo Sequelize de `user_google_accounts`: la conexión de cada usuario del CRM con
 * su propia cuenta de Google. El permiso (refresh token) se guarda cifrado y nunca sale de la API.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/** Estados de la conexión */
export const GOOGLE_ACCOUNT_STATUSES = ['Conectada', 'Reconectar', 'Desconectada'];

export const GoogleAccount = sequelize.define('GoogleAccount', {
  userId: { type: DataTypes.STRING(20), primaryKey: true },
  /** Permiso de Google cifrado con AES-256-GCM (ver shared/utils/secretBox.js) */
  refreshTokenEnc: { type: DataTypes.TEXT, allowNull: true },
  /** Calendario «Tareas CRM» creado por el CRM en la cuenta del usuario */
  calendarId: { type: DataTypes.STRING(255), allowNull: true },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Conectada', validate: { isIn: [GOOGLE_ACCOUNT_STATUSES] } },
  connectedAt: { type: DataTypes.DATE, allowNull: true },
  lastError: { type: DataTypes.STRING(255), allowNull: true },
}, { tableName: 'user_google_accounts' });
