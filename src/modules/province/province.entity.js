/**
 * @file province.entity.js
 * @description Definición del modelo Sequelize para la entidad Province (Provincias).
 * Modela las divisiones territoriales de primer orden de Argentina (23 provincias y CABA)
 * utilizadas para normalizar domicilios y ubicaciones geográficas dentro del sistema.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Provincia: toma el código oficial de georef (datos.gob.ar).
export const Province = sequelize.define('Province', {
  // Código numérico oficial según el estándar GeoRef / INDEC (autoIncrement en false)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: false },

  // Nombre oficial de la provincia o jurisdicción (obligatorio)
  name: { type: DataTypes.STRING(100), allowNull: false },
}, { 
  // Nombre de la tabla física en la base de datos
  tableName: 'provinces' 
});

