/**
 * @file roadmapStop.entity.js
 * @description Definición del modelo Sequelize para la entidad RoadmapStop (Parada de Hoja de Ruta).
 * Representa cada una de las paradas, visitas o destinos intermedios asignados a una hoja de ruta (Roadmap).
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Estados permitidos para una parada dentro del recorrido:
 * - 'pendiente': Aún no iniciada.
 * - 'en_camino': El técnico/vendedor se dirige al lugar.
 * - 'completada': Visita realizada con éxito.
 * - 'omitida': Visita salteada o cancelada.
 */
export const STOP_STATUSES = ['pendiente', 'en_camino', 'completada', 'omitida'];

// Parada de una hoja de ruta. Tabla de detalle: la maneja el repository de hojas de ruta.
/**
 * Modelo Sequelize para la tabla 'roadmap_stops'.
 * Define los atributos y validaciones de cada punto de parada de la ruta.
 */
export const RoadmapStop = sequelize.define('RoadmapStop', {
  // Identificador único de la parada (Clave primaria autoincremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // ID de la hoja de ruta principal a la que pertenece esta parada
  roadmapId: { type: DataTypes.INTEGER, allowNull: false },

  // Orden secuencial de la parada dentro del itinerario de la hoja de ruta
  sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },

  // ID de la empresa o cliente asociado (opcional, en caso de estar registrado en el sistema)
  companyId: { type: DataTypes.INTEGER, allowNull: true },

  // Nombre del lugar, cliente o establecimiento a visitar
  placeName: { type: DataTypes.STRING(200), allowNull: false },

  // Dirección física de la parada
  address: { type: DataTypes.STRING(255), allowNull: true },

  // Coordenadas geográficas (latitud) para geolocalización y mapas
  latitude: { type: DataTypes.DECIMAL(10, 7), allowNull: true },

  // Coordenadas geográficas (longitud) para geolocalización y mapas
  longitude: { type: DataTypes.DECIMAL(10, 7), allowNull: true },

  // Estado operativo actual de la parada, restringido a los valores de STOP_STATUSES
  status: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'pendiente', validate: { isIn: [STOP_STATUSES] } },

  // Horario estimado de llegada o duración prevista de la visita
  estimatedTime: { type: DataTypes.STRING(50), allowNull: true },

  // Observaciones, indicaciones o comentarios específicos para la parada
  notes: { type: DataTypes.TEXT, allowNull: true },

  // Enlace externo (por ejemplo, URL de Google Maps o enlace de navegación)
  url: { type: DataTypes.STRING(500), allowNull: true, validate: { isUrl: { protocols: ['http', 'https'], require_protocol: true } } },

  // Origen de la parada (por ejemplo: 'planificada' desde el sistema o agregada manualmente)
  source: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'planificada' },
}, { 
  // Configuración del modelo: asignación explícita del nombre de la tabla en base de datos
  tableName: 'roadmap_stops' 
});
