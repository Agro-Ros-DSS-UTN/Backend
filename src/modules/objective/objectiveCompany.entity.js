/**
 * Entidad / Modelo de Base de Datos: ObjectiveCompany.
 *
 * Representa la tabla intermedia para la relación N:M (muchos a muchos)
 * entre Objetivos comerciales (`Objective`) y Empresas cliente (`Company`).
 * Permite especificar una o más empresas a visitar o gestionar como parte
 * del cumplimiento de un objetivo asignado a un vendedor.
 *
 * La gestión de inserción y sincronización de estos registros es administrada
 * por el repositorio de objetivos (`objective.repository.js`).
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Empresas a visitar de un objetivo (Objetivo N:M Empresa).
// Tabla intermedia: la maneja el repository de objetivos.
export const ObjectiveCompany = sequelize.define('ObjectiveCompany', {
  // Clave foránea al objetivo comercial; forma parte de la clave primaria compuesta
  objectiveId: { type: DataTypes.INTEGER, primaryKey: true },
  // Clave foránea a la empresa cliente asociada; forma parte de la clave primaria compuesta
  companyId: { type: DataTypes.INTEGER, primaryKey: true },
}, { tableName: 'objective_companies' });
