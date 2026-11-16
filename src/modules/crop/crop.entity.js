/**
 * Módulo: Cultivos (Crops) - Entidad / Modelo
 * Descripción: Define el modelo Sequelize para la entidad 'Crop' (Cultivo),
 * mapeando la estructura de la tabla 'crops' en la base de datos relacional.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Cultivo que siembra una empresa (meses de necesidad del servicio).
/**
 * Modelo Crop: Representa un tipo de cultivo agrícola gestionado por clientes/empresas,
 * junto con los meses del año en que demanda servicios comerciales o agronómicos.
 */
export const Crop = sequelize.define('Crop', {
  // Identificador único del cultivo (clave primaria autoincremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Nombre o denominación del cultivo (ej: 'Soja', 'Maíz', 'Trigo'). Es obligatorio.
  name: { type: DataTypes.STRING(100), allowNull: false },

  // Meses o periodo del año con mayor demanda del servicio asociado al cultivo (opcional)
  demandMonths: { type: DataTypes.STRING(40), allowNull: true },
}, { tableName: 'crops' }); // Nombre explícito de la tabla en la base de datos
