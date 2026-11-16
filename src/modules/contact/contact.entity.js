/**
 * Modelo de Entidad Sequelize: Contact (Contacto de Empresa).
 *
 * Representa a una persona física que actúa como punto de contacto o referente
 * en una empresa cliente (históricamente denominado "Cliente" en versiones previas).
 * Almacena su información de identificación, cargo, datos de contacto y pertenencia a una empresa.
 * Implementa borrado lógico (paranoid) mediante la columna `deletedAt`.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Persona de una empresa (antes Cliente). Clave numérica propia; el DNI es opcional.
/**
 * Definición del modelo Contact en Sequelize.
 */
export const Contact = sequelize.define('Contact', {
  // Identificador único y clave primaria autoincremental del contacto
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Número de documento de identidad nacional (DNI, pasaporte, etc.), opcional
  nationalId: { type: DataTypes.STRING(20), allowNull: true },
  // Nombre y apellido completos del contacto (obligatorio y no vacío)
  fullName: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },
  // Cargo o rol que desempeña en la empresa (ej. Encargado de compras, Dueño, Agrónomo)
  jobTitle: { type: DataTypes.STRING(50), allowNull: true },
  // Dirección de correo electrónico con validación de formato email
  email: { type: DataTypes.STRING(150), allowNull: true, validate: { isEmail: true } },
  // Indica si es el referente o contacto principal de la empresa asociada
  isPrimary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // Comentarios o notas internas sobre el contacto
  notes: { type: DataTypes.TEXT, allowNull: true },
  // Identificador de la empresa a la que pertenece (clave foránea, opcional si no tiene empresa asignada)
  companyId: { type: DataTypes.INTEGER, allowNull: true },
  // Fecha y hora de creación del registro
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },
}, {
  tableName: 'contacts',
  timestamps: true,
  createdAt: false,
  updatedAt: false,
  paranoid: true, // Habilita borrado lógico (soft delete)
  deletedAt: 'deletedAt', // Nombre del campo para la fecha de baja lógica
});
