/**
 * Propósito general del módulo:
 * Definición del modelo Sequelize para la entidad `ProductLine` (tabla `product_lines`)
 * y enumeración de categorías comerciales permitidas.
 *
 * Esta entidad permite agrupar y clasificar los productos e insumos químicos o biológicos
 * del catálogo de la empresa en familias o líneas de producto (por ejemplo: insecticidas,
 * fumigantes, rodenticidas, fertilizantes).
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Lista de categorías predefinidas y válidas para clasificar las líneas de producto.
 * Se utiliza para validar las entradas tanto a nivel de modelo Sequelize como en la capa de validación de servicios.
 */
export const LINE_CATEGORIES = ['insecticida', 'fumigante', 'rodenticida', 'fertilizante', 'otro'];

/**
 * Modelo Sequelize para la tabla `product_lines`.
 * Define los atributos, restricciones y validaciones de cada línea de producto.
 */
export const ProductLine = sequelize.define('ProductLine', {
  // Clave primaria numérica autoincremental
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Código alfanumérico opcional para referencia interna o de catálogo (máx. 30 caracteres)
  code: { type: DataTypes.STRING(30), allowNull: true },
  // Nombre identificatorio de la línea de producto (obligatorio, no vacío, máx. 100 caracteres)
  name: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: true } },
  // Categoría funcional de la línea, con valor por defecto 'otro' y validación contra la lista permitida
  category: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'otro', validate: { isIn: [LINE_CATEGORIES] } },
}, { tableName: 'product_lines' });
