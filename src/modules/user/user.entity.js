/**
 * @file user.entity.js
 * @description Definición del modelo Sequelize `User` (tabla `users`).
 * Representa las cuentas de usuario de la plataforma, que pueden tener rol de 'administrador'
 * o 'vendedor'. Modela credenciales cifradas, información de contacto, fecha de ingreso,
 * estado de la cuenta, foto de perfil en Base64, control de sesiones concurrentes (tokenVersion)
 * y cálculo dinámico de antigüedad laboral (seniority). Incluye scopes de seguridad para
 * restringir la exposición de atributos sensibles en las consultas habituales.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/** Roles permitidos en el sistema */
export const USER_ROLES = ['administrador', 'vendedor'];

/** Estados de cuenta admitidos */
export const ACCOUNT_STATUSES = ['Activo', 'Inactivo'];

// Usuario del sistema. El vendedor es un Usuario con rol "vendedor"; su zona
// de trabajo es el conjunto de Localidades asignadas (usuario_localidades).
export const User = sequelize.define('User', {
  /** Identificador único alfanumérico elegido para el usuario (PK) */
  idUser: { type: DataTypes.STRING(20), primaryKey: true, field: 'id_user' },
  
  /** Nombre y apellido completo del usuario */
  fullName: { type: DataTypes.STRING(150), allowNull: false },
  
  /** Correo electrónico de contacto con validación de formato */
  email: { type: DataTypes.STRING(150), allowNull: true, validate: { isEmail: true } },
  
  /** Número de teléfono o celular de contacto */
  phone: { type: DataTypes.STRING(30), allowNull: true },
  
  /** Contraseña cifrada utilizando el algoritmo bcrypt */
  passwordHash: { type: DataTypes.STRING(255), allowNull: false },
  
  /** Rol del usuario dentro del sistema ('administrador' o 'vendedor') */
  role: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'vendedor', validate: { isIn: [USER_ROLES] } },
  
  /** Estado de habilitación de la cuenta ('Activo' o 'Inactivo') */
  accountStatus: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Activo', validate: { isIn: [ACCOUNT_STATUSES] } },
  
  /** Fotografía de perfil almacenada en formato Data URL / Base64 */
  profileImage: { type: DataTypes.TEXT('long'), allowNull: true },
  
  /** Fecha de contratación o ingreso a la empresa */
  hireDate: { type: DataTypes.DATEONLY, allowNull: true },
  
  /** Fecha y hora en la que se dio de alta el usuario */
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },
  
  /** Fecha y hora del último inicio de sesión exitoso */
  lastLoginAt: { type: DataTypes.DATE, allowNull: true },
  
  /** Contador numérico de versión de token para invalidar sesiones concurrentes al cambiar contraseña o forzar logout */
  tokenVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  
  // Derivado: años desde la fecha de ingreso.
  /** Campo virtual que calcula dinámicamente los años cumplidos de antigüedad */
  seniority: {
    type: DataTypes.VIRTUAL,
    get() {
      const f = this.getDataValue('hireDate');
      if (!f) return null;
      return Math.max(0, Math.floor((Date.now() - new Date(f).getTime()) / (365.25 * 86400000)));
    },
  },
}, {
  /** Nombre de la tabla en base de datos */
  tableName: 'users',
  
  /** Ámbito por defecto: omite campos pesados o confidenciales */
  defaultScope: { attributes: { exclude: ['passwordHash', 'profileImage', 'tokenVersion'] } },
  
  /** Ámbitos especializados para operaciones específicas */
  scopes: {
    /** Ámbito para autenticación y verificación de contraseñas/sesión */
    auth: { attributes: { include: ['passwordHash', 'tokenVersion'] } },
    /** Ámbito que incluye la foto de perfil excluyendo las credenciales */
    withImage: { attributes: { exclude: ['passwordHash', 'tokenVersion'] } },
  },
});

export default User;
