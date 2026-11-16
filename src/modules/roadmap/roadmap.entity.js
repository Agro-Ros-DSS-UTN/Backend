/**
 * @file roadmap.entity.js
 * @description Definición del modelo Sequelize para la entidad Hoja de Ruta (Roadmap).
 * Representa una ruta o recorrido de visitas planificado para un vendedor o usuario comercial,
 * incluyendo fechas, horarios planificados y reales, distancias estimadas y su estado dentro del ciclo de vida.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Estados permitidos para una hoja de ruta.
 * - 'planificada': Creada y programada, pendiente de inicio.
 * - 'en_curso': Actualmente en progreso por el usuario asignado.
 * - 'finalizada': Recorrido completado y cerrado.
 */
export const ROADMAP_STATUSES = ['planificada', 'en_curso', 'finalizada'];

/**
 * Modelo Sequelize para la tabla 'roadmaps'.
 */
export const Roadmap = sequelize.define('Roadmap', {
  // Identificador único numérico y autoincremental de la hoja de ruta
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Nombre identificatorio o zona asignada a la hoja de ruta
  name: { type: DataTypes.STRING(150), allowNull: true },
  // Descripción breve o detalles adicionales de la ruta
  description: { type: DataTypes.STRING(200), allowNull: true },
  // Fecha programada para la realización de la ruta (YYYY-MM-DD)
  date: { type: DataTypes.DATEONLY, allowNull: false },
  // Hora de inicio estimada/planificada en formato HH:MM
  plannedStartTime: { type: DataTypes.STRING(20), allowNull: true },
  // Fecha estimada de finalización si el recorrido abarca más de un día
  plannedEndDate: { type: DataTypes.DATEONLY, allowNull: true },
  // Hora estimada de finalización en formato HH:MM
  plannedEndTime: { type: DataTypes.STRING(20), allowNull: true },
  // Estado actual de la hoja de ruta, restringido a los valores de ROADMAP_STATUSES
  status: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'planificada', validate: { isIn: [ROADMAP_STATUSES] } },
  // Identificador del usuario (vendedor/comercial) asignado a realizar la ruta
  userId: { type: DataTypes.STRING(20), allowNull: true },
  // Identificador del usuario que creó o planificó la hoja de ruta
  createdById: { type: DataTypes.STRING(20), allowNull: true },
  // Distancia total estimada del trayecto en kilómetros
  estimatedDistanceKm: { type: DataTypes.FLOAT, allowNull: true, defaultValue: 0 },
  // Observaciones, comentarios o instrucciones generales para el recorrido
  notes: { type: DataTypes.TEXT, allowNull: true },
  // Marca temporal real en que el usuario inició la hoja de ruta
  actualStartAt: { type: DataTypes.DATE, allowNull: true },
  // Marca temporal real en que el usuario completó la hoja de ruta
  actualEndAt: { type: DataTypes.DATE, allowNull: true },
  // Fecha y hora de creación del registro
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },
}, { 
  // Nombre explícito de la tabla física en la base de datos
  tableName: 'roadmaps' 
});


