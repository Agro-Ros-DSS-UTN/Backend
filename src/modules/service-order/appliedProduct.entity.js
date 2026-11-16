/**
 * @file appliedProduct.entity.js
 * @description Definición del modelo Sequelize para la entidad AppliedProduct (Producto Aplicado).
 * Representa cada una de las líneas del "Detalle del servicio" dentro de una Orden de Servicio de fumigación o tratamiento.
 * Registra información de la instalación tratada, estado del grano, grado de infestación y especificaciones del producto químico aplicado.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Una fila del "Detalle del servicio" de la planilla: instalación + producto aplicado.
// Tabla de detalle: la maneja el repository de órdenes de servicio.
/**
 * Modelo Sequelize para la tabla 'applied_products'.
 */
export const AppliedProduct = sequelize.define('AppliedProduct', {
  // Identificador único del registro (Clave primaria autoincremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // ID de la orden de servicio principal a la que pertenece este detalle
  serviceOrderId: { type: DataTypes.INTEGER, allowNull: false },

  // ID del artículo/producto en el catálogo o inventario del sistema (opcional)
  itemId: { type: DataTypes.INTEGER, allowNull: true },

  // Tipo de instalación tratada (por ejemplo: silo, celda, galpón, tolva, etc.)
  facilityType: { type: DataTypes.STRING(40), allowNull: true },

  // Número o identificador propio de la instalación/silo dentro de la planta
  number: { type: DataTypes.STRING(20), allowNull: true },

  // Capacidad de la instalación en toneladas
  capacityTn: { type: DataTypes.STRING(20), allowNull: true },

  // Tipo de grano o mercadería almacenada (por ejemplo: trigo, maíz, soja)
  grain: { type: DataTypes.STRING(60), allowNull: true },

  // Cantidad real tratada de mercadería en toneladas
  quantityTn: { type: DataTypes.STRING(20), allowNull: true },

  // Estado o condición física/sanitaria del grano
  grainCondition: { type: DataTypes.STRING(10), allowNull: true },

  // Estado de conservación y hermeticidad de la instalación
  facilityCondition: { type: DataTypes.STRING(10), allowNull: true },

  // Grado de infestación de plagas detectado previo al tratamiento
  infestationLevel: { type: DataTypes.STRING(10), allowNull: true },

  // Nombre comercial del producto químico o formulado aplicado
  product: { type: DataTypes.STRING(150), allowNull: true },

  // Principio o ingrediente activo del producto (por ejemplo: fosfuro de aluminio, deltametrina)
  activeIngredient: { type: DataTypes.STRING(150), allowNull: true },

  // Dosis de aplicación utilizada por tonelada o volumen
  dose: { type: DataTypes.STRING(100), allowNull: true },

  // Número de lote del producto aplicado (para trazabilidad sanitaria)
  batch: { type: DataTypes.STRING(100), allowNull: true },

  // Período de carencia o tiempo de ventilación requerido antes de la liberación
  withdrawalPeriod: { type: DataTypes.STRING(100), allowNull: true },

  // Cantidad total de producto suministrado en el tratamiento
  totalQuantity: { type: DataTypes.STRING(100), allowNull: true },
}, { 
  // Configuración de tabla en la base de datos
  tableName: 'applied_products' 
});
