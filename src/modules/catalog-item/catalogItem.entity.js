/**
 * @file catalogItem.entity.js
 * @description Definición del modelo Sequelize para los ítems del catálogo (productos y servicios).
 * Implementa el patrón de herencia en una sola tabla (Single Table Inheritance), donde la columna
 * `type` discrimina si el registro corresponde a un Producto o a un Servicio, compartiendo atributos
 * generales y manteniendo campos específicos según la subclase.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Lista de tipos de servicios agronómicos y de control de plagas permitidos en el sistema.
 */
export const SERVICE_TYPES = ['fumigacionSilo', 'silobolsa', 'contenedor', 'buque', 'plagasUrbanas', 'monitoreo', 'otro'];

// ItemCatalogo (abstracta) con herencia en una sola tabla: `tipo` decide si la
// fila es un Producto o un Servicio. Los scopes `productos` y `servicios`
// representan las dos subclases.
/**
 * Modelo CatalogItem:
 * Representa tanto productos comercializables como servicios prestados por la empresa.
 * Centraliza precios de referencia, costos, descripciones y disponibilidad de stock.
 */
export const CatalogItem = sequelize.define('CatalogItem', {
  // Identificador único auto-incremental del ítem
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Discriminador de tipo: 'producto' o 'servicio'
  type: { type: DataTypes.STRING(10), allowNull: false, validate: { isIn: [['producto', 'servicio']] } },

  // Nombre descriptivo o comercial del producto/servicio
  name: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },

  // Código interno o referencia (código SKU o identificador de catálogo)
  code: { type: DataTypes.STRING(50), allowNull: true },

  // Descripción detallada del ítem o especificaciones
  description: { type: DataTypes.TEXT, allowNull: true },

  // Precio de venta sugerido o de referencia
  referencePrice: { type: DataTypes.DECIMAL(12, 2), allowNull: true },

  // Costo unitario directo asociado al ítem
  unitCost: { type: DataTypes.DECIMAL(12, 2), allowNull: true },

  // Frecuencia o modalidad de facturación (ej: puntual, mensual, por aplicación)
  billingFrequency: { type: DataTypes.STRING(50), allowNull: true },

  // Cantidad disponible en inventario (principalmente relevante para productos)
  stockAvailable: { type: DataTypes.INTEGER, allowNull: true },

  // Indicador de disponibilidad o vigencia en el catálogo (baja lógica suave)
  active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },

  // Imagen del ítem (formato base64 Data URL o URL externa)
  image: { type: DataTypes.TEXT('long'), allowNull: true },

  // --- Atributos específicos para ítems de tipo Producto ---
  // Relación con la línea de producto / categoría comercial
  productLineId: { type: DataTypes.INTEGER, allowNull: true },

  // Principio activo o químico principal (ej: FOSFINA, DELTAMETRINA)
  activeIngredient: { type: DataTypes.STRING(150), allowNull: true },

  // Presentación comercial o envase (ej: Bidón 20L, Frasco 1L, Pastillas)
  presentation: { type: DataTypes.STRING(100), allowNull: true },

  // --- Atributos específicos para ítems de tipo Servicio ---
  // Categoría técnica del servicio según SERVICE_TYPES
  serviceType: { type: DataTypes.STRING(30), allowNull: true, validate: { isIn: [SERVICE_TYPES] } },

  // Unidad de medida para tarifar o computar el servicio (ej: Tonelada, M3, Hectárea)
  unitOfMeasure: { type: DataTypes.STRING(30), allowNull: true },

  // Fecha y hora de alta en el sistema
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'catalog_items',
  // Ámbito por defecto: excluye el campo pesado 'image' para optimizar listados y consultas livianas
  defaultScope: { attributes: { exclude: ['image'] } },
  scopes: {
    // Ámbito que incluye todos los campos incluyendo la imagen completa
    withImage: {},
    // Filtro para consultar únicamente productos
    products: { where: { type: 'producto' } },
    // Filtro para consultar únicamente servicios
    services: { where: { type: 'servicio' } },
    // Filtro para ítems activos
    active: { where: { active: true } },
  },
});
