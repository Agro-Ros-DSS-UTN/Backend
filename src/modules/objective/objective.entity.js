/**
 * @file objective.entity.js
 * @description Definición del modelo Sequelize y constantes asociadas para la entidad 'Objective'.
 * Representa los objetivos o metas comerciales fijadas para los vendedores en determinados períodos de tiempo
 * (por ejemplo cantidad de visitas, ventas totales, captación de clientes nuevos, cotizaciones o servicios).
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Tipos de objetivos comerciales admitidos en el sistema:
 * - visitas: Cantidad de visitas de contacto realizadas.
 * - ventas: Monto total monetario de ventas cerradas.
 * - nuevosClientes: Cantidad de empresas o clientes dados de alta.
 * - cotizaciones: Oportunidades cotizadas o ganadas.
 * - servicios: Órdenes de servicio completadas.
 */
export const OBJECTIVE_TYPES = ['visitas', 'ventas', 'nuevosClientes', 'cotizaciones', 'servicios'];

/**
 * Tipos de períodos o frecuencias permitidas para los objetivos:
 * - semanal: Objetivo con seguimiento semana a semana.
 * - mensual: Objetivo con seguimiento mes a mes.
 */
export const PERIOD_TYPES = ['semanal', 'mensual'];

/**
 * Modelo Sequelize para la tabla 'objectives'.
 * Almacena la definición de metas, rangos de vigencia y usuario asignado.
 */
export const Objective = sequelize.define('Objective', {
  // Identificador numérico único del objetivo (clave primaria auto-incremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Descripción textual del objetivo (ej. "Alcanzar 15 visitas en Zona Norte")
  description: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },

  // Categoría de métrica comercial evaluada (debe coincidir con OBJECTIVE_TYPES)
  objectiveType: { type: DataTypes.STRING(20), allowNull: false, validate: { isIn: [OBJECTIVE_TYPES] } },

  // Frecuencia temporal del objetivo ('semanal' o 'mensual', por defecto 'semanal')
  periodType: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'semanal', validate: { isIn: [PERIOD_TYPES] } },

  // Fecha de inicio de vigencia del objetivo (formato YYYY-MM-DD)
  startDate: { type: DataTypes.DATEONLY, allowNull: false },

  // Fecha de finalización o cierre del objetivo (formato YYYY-MM-DD)
  endDate: { type: DataTypes.DATEONLY, allowNull: false },

  // Meta cuantitativa a alcanzar (número de actividades o monto total en dinero según el tipo, >= 0)
  targetAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: true, validate: { min: 0 } },

  // Identificador del usuario (vendedor) al cual se le asigna el objetivo
  userId: { type: DataTypes.STRING(20), allowNull: true },

  // Identificador del usuario creador o supervisor que fijó el objetivo
  createdById: { type: DataTypes.STRING(20), allowNull: true },

  // Fecha y hora de creación del registro en el sistema
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },
}, { tableName: 'objectives' });
