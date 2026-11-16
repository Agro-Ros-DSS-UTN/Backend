/**
 * Entidad / Modelo de Base de Datos: ObjectivePromotion.
 *
 * Representa la tabla intermedia para la relación N:M (muchos a muchos)
 * entre Objetivos comerciales (`Objective`) y Promociones (`Promotion`).
 * Permite especificar promociones o descuentos especiales vigentes que el vendedor
 * debe difundir o aplicar para alcanzar el objetivo comercial.
 *
 * La gestión de inserción y sincronización de estos registros es administrada
 * por el repositorio de objetivos (`objective.repository.js`).
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Promociones a comunicar en un objetivo (Objetivo N:M Promoción).
// Tabla intermedia: la maneja el repository de objetivos.
export const ObjectivePromotion = sequelize.define('ObjectivePromotion', {
  // Clave foránea al objetivo comercial; forma parte de la clave primaria compuesta
  objectiveId: { type: DataTypes.INTEGER, primaryKey: true },
  // Clave foránea a la promoción asociada; forma parte de la clave primaria compuesta
  promotionId: { type: DataTypes.INTEGER, primaryKey: true },
}, { tableName: 'objective_promotions' });
