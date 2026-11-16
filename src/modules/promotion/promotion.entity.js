/**
 * @file promotion.entity.js
 * @description Definición del modelo Sequelize para la entidad Promotion (Promociones).
 * Representa las ofertas comerciales, descuentos y beneficios temporales aplicables a
 * artículos y servicios del catálogo dentro de un período de vigencia determinado.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Modelo Promotion: mapea la tabla 'promotions' en la base de datos.
 */
export const Promotion = sequelize.define('Promotion', {
  // Identificador único autoincremental de la promoción
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Nombre o título descriptivo de la promoción (obligatorio y no vacío)
  name: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: true } },

  // Descripción detallada del alcance o características de la promoción
  description: { type: DataTypes.STRING(255), allowNull: true },

  // Detalle del beneficio que otorga (porcentaje de descuento, 2x1, bonificación, etc.)
  benefit: { type: DataTypes.STRING(120), allowNull: true },

  // Condiciones o términos requeridos para acceder a la promoción
  conditions: { type: DataTypes.STRING(255), allowNull: true },

  // Código de color hexadecimal representativo para identificar visualmente la promoción en la UI
  color: { type: DataTypes.STRING(20), allowNull: true, validate: { is: /^#[0-9a-fA-F]{3,8}$/ } },

  // Fecha de inicio de vigencia de la promoción (formato fecha sin hora: YYYY-MM-DD)
  startDate: { type: DataTypes.DATEONLY, allowNull: false },

  // Fecha de finalización de vigencia de la promoción (formato fecha sin hora: YYYY-MM-DD)
  endDate: { type: DataTypes.DATEONLY, allowNull: false },

  // ID del usuario que dio de alta la promoción en el sistema
  createdById: { type: DataTypes.STRING(20), allowNull: true },
}, { 
  // Nombre de la tabla física en la base de datos
  tableName: 'promotions' 
});


