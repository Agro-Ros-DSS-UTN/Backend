/**
 * @file userLocality.entity.js
 * @description Modelo / entidad Sequelize para la tabla intermedia 'user_localities'.
 * Representa la asignación territorial o zona de cobertura comercial de cada vendedor,
 * modelando la relación muchos a muchos (N:M) entre la entidad Usuario y la entidad Localidad.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Zona asignada del vendedor (Usuario N:M Localidad). Tabla intermedia: la maneja
// el repository de usuarios.
/**
 * Definición del modelo UserLocality en Sequelize.
 * Contiene una clave primaria compuesta formada por `userId` y `localityId`.
 */
export const UserLocality = sequelize.define('UserLocality', {
  /** Identificador único del usuario (vendedor). Clave foránea y parte de la clave primaria compuesta. */
  userId: { type: DataTypes.STRING(20), primaryKey: true },
  /** Identificador único de la localidad. Clave foránea y parte de la clave primaria compuesta. */
  localityId: { type: DataTypes.STRING(20), primaryKey: true },
}, { 
  /** Nombre físico de la tabla en la base de datos relacional */
  tableName: 'user_localities' 
});

