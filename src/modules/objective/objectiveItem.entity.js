/**
 * Entidad / Modelo de Base de Datos: ObjectiveItem.
 *
 * Representa la tabla intermedia para la relación N:M (muchos a muchos)
 * entre Objetivos comerciales (`Objective`) e Ítems del Catálogo (`CatalogItem`).
 * Permite vincular productos y/o servicios prioritarios a ofrecer como parte de la meta
 * comercial fijada para el vendedor.
 *
 * La gestión de inserción y sincronización de estos registros es administrada
 * por el repositorio de objetivos (`objective.repository.js`).
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Productos y servicios a ofrecer en un objetivo (Objetivo N:M ItemCatalogo).
// Tabla intermedia: la maneja el repository de objetivos.
export const ObjectiveItem = sequelize.define('ObjectiveItem', {
  // Clave foránea al objetivo comercial; forma parte de la clave primaria compuesta
  objectiveId: { type: DataTypes.INTEGER, primaryKey: true },
  // Clave foránea al ítem de catálogo (producto o servicio); forma parte de la clave primaria compuesta
  itemId: { type: DataTypes.INTEGER, primaryKey: true },
}, { tableName: 'objective_items' });
