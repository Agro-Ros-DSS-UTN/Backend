/**
 * @file promotionItem.entity.js
 * @description Definición del modelo Sequelize para la tabla intermedia PromotionItem.
 * Representa la asociación muchos a muchos (N:M) entre promociones y artículos o servicios
 * del catálogo comercial a los que se aplica el beneficio.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Productos y servicios a los que aplica una promoción (Promoción N:M ItemCatalogo).
// Tabla intermedia: la maneja el repository de promociones.
export const PromotionItem = sequelize.define('PromotionItem', {
  // ID de la promoción asociada (clave foránea y parte de la clave primaria compuesta)
  promotionId: { type: DataTypes.INTEGER, primaryKey: true },

  // ID del artículo de catálogo asociado (clave foránea y parte de la clave primaria compuesta)
  itemId: { type: DataTypes.INTEGER, primaryKey: true },
}, { 
  // Nombre de la tabla física intermedia en la base de datos
  tableName: 'promotion_items' 
});

