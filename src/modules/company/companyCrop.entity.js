/**
 * Modelo de Entidad Sequelize: CompanyCrop (Cultivo por Empresa).
 *
 * Representa la tabla intermedia que implementa la relación muchos a muchos (N:M)
 * entre las entidades Company (Empresas) y Crop (Cultivos agrícolas).
 * Permite registrar los diferentes tipos de cultivos que produce o maneja cada empresa cliente.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Empresa N:M Cultivo. Tabla intermedia: la maneja el repository de empresas.
/**
 * Definición del modelo CompanyCrop en Sequelize.
 * Clave primaria compuesta formada por `companyId` y `cropId`.
 */
export const CompanyCrop = sequelize.define('CompanyCrop', {
  // Identificador de la empresa asociada (clave foránea y parte de la PK compuesta)
  companyId: { type: DataTypes.INTEGER, primaryKey: true },
  // Identificador del cultivo asociado (clave foránea y parte de la PK compuesta)
  cropId: { type: DataTypes.INTEGER, primaryKey: true },
}, { tableName: 'company_crops' });
