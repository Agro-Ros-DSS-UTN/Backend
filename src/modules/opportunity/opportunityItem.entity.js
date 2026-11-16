/**
 * Propósito general del módulo:
 * Definición del modelo Sequelize para la entidad intermedia `OpportunityItem` (tabla `opportunity_items`).
 *
 * Modela la relación Muchos a Muchos (N:M) entre Oportunidades Comerciales (`Opportunity`)
 * e Ítems del Catálogo de productos y servicios (`CatalogItem`), permitiendo asociar los
 * productos o servicios cotizados en una negociación comercial y registrar la cantidad estimada.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Productos y servicios ofrecidos en una oportunidad (Oportunidad N:M ItemCatalogo).
// Tabla de detalle: la maneja el repository de oportunidades.
export const OpportunityItem = sequelize.define('OpportunityItem', {
  // Identificador de la oportunidad (clave primaria compuesta y clave foránea hacia opportunities)
  opportunityId: { type: DataTypes.INTEGER, primaryKey: true },
  // Identificador del producto/servicio del catálogo (clave primaria compuesta y clave foránea hacia catalog_items)
  itemId: { type: DataTypes.INTEGER, primaryKey: true },
  // Cantidad estimada, cotizada u ofrecida del ítem dentro de la oportunidad comercial
  quantity: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
}, { tableName: 'opportunity_items' });
