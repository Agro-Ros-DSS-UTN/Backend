/**
 * Entidad y Modelo de Localidad (Locality).
 * 
 * Define la estructura de la tabla 'localities' en la base de datos utilizando Sequelize.
 * Representa las localidades geográficas asociadas a empresas, contactos y provincias.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Localidad: toma el código oficial de georef (datos.gob.ar).
// Las localidades cargadas antes de la v2 tienen id sintético "cp-<código postal>".
export const Locality = sequelize.define('Locality', {
  // Identificador único alfanumérico (ej: código georef, 'cp-<código postal>' o 'm-<timestamp>')
  id: { type: DataTypes.STRING(20), primaryKey: true },

  // Nombre de la localidad (obligatorio, hasta 100 caracteres)
  name: { type: DataTypes.STRING(100), allowNull: false },

  // Código postal asignado a la localidad (opcional, hasta 10 caracteres)
  postalCode: { type: DataTypes.STRING(10), allowNull: true },

  // Coordenada geográfica de latitud en formato decimal (opcional)
  latitude: { type: DataTypes.DECIMAL(10, 7), allowNull: true },

  // Coordenada geográfica de longitud en formato decimal (opcional)
  longitude: { type: DataTypes.DECIMAL(10, 7), allowNull: true },

  // Clave foránea que referencia a la provincia a la que pertenece la localidad
  provinceId: { type: DataTypes.INTEGER, allowNull: true },
}, {
  // Nombre explícito de la tabla en la base de datos
  tableName: 'localities'
});
