/**
 * Modelo de Entidad Sequelize: ContactPhone (Teléfono de Contacto).
 *
 * Representa un número de teléfono perteneciente a un contacto de empresa.
 * Modela una relación de uno a muchos (1:N) donde cada contacto puede poseer
 * múltiples números telefónicos registrados (ej. celular, fijo, laboral).
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Teléfonos de un contacto. Tabla de detalle: la maneja el repository de contactos.
/**
 * Definición del modelo ContactPhone en Sequelize.
 */
export const ContactPhone = sequelize.define('ContactPhone', {
  // Identificador único autoincremental del registro telefónico (PK)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Identificador del contacto al que pertenece el teléfono (clave foránea obligatoria)
  contactId: { type: DataTypes.INTEGER, allowNull: false },
  // Número de teléfono en formato texto (máximo 30 caracteres)
  number: { type: DataTypes.STRING(30), allowNull: false },
}, { tableName: 'contact_phones' });
