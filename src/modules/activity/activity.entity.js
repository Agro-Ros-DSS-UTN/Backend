/**
 * @file activity.entity.js
 * @description Definición del modelo Sequelize para la entidad 'Activity' (Actividad).
 * Representa un hecho o interacción pasada llevada a cabo por un usuario (vendedor o técnico),
 * tal como visitas presenciales, llamadas telefónicas, mensajes de WhatsApp, correos electrónicos,
 * ensayos a campo o reuniones comerciales.
 * Cada actividad se vincula a una Oportunidad comercial o a una Orden de Servicio técnico (excluyentes entre sí),
 * y puede asociarse a una parada de hoja de ruta (RoadmapStop).
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Tipos de contacto permitidos para el registro de una actividad.
 * 'visita' se muestra como "Visita presencial"; 'ensayo' es un ensayo a campo.
 * La columna es VARCHAR(20) y el catálogo se valida acá: sumar un tipo no requiere migración.
 */
export const ACTIVITY_CONTACT_TYPES = ['visita', 'llamada', 'whatsapp', 'email', 'ensayo', 'reunion'];

// Actividad: algo que ya pasó. Pertenece a una Oportunidad o a una OrdenServicio
// (visita técnica), nunca a las dos; la regla se valida en el servicio.
export const Activity = sequelize.define('Activity', {
  // Identificador único de la actividad (clave primaria autoincremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Medio o vía por la cual se realizó el contacto (valida pertenencia a ACTIVITY_CONTACT_TYPES)
  contactType: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'visita', validate: { isIn: [ACTIVITY_CONTACT_TYPES] } },

  // Fecha y hora en la que ocurrió efectivamente el contacto (no puede ser a futuro)
  occurredAt: { type: DataTypes.DATE, allowNull: true },

  // Detalle o relato descriptivo de lo conversado o realizado durante la actividad
  description: { type: DataTypes.TEXT, allowNull: true },

  // Resumen del resultado o conclusión inmediata de la interacción
  result: { type: DataTypes.STRING(255), allowNull: true },

  // Monto de venta concretado durante la actividad (si corresponde a una venta directa)
  saleAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },

  // Indica si la actividad no requiere tareas posteriores de seguimiento
  noFollowUp: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },

  // Clave foránea que asocia la actividad a una Oportunidad de venta (nulo si es de servicio técnico)
  opportunityId: { type: DataTypes.INTEGER, allowNull: true },

  // Clave foránea que asocia la actividad a una Orden de Servicio técnico (nulo si es comercial)
  serviceOrderId: { type: DataTypes.INTEGER, allowNull: true },

  // Clave foránea que vincula la actividad a una parada de hoja de ruta si fue completada en viaje
  roadmapStopId: { type: DataTypes.INTEGER, allowNull: true },

  // Identificador del usuario (autor) que registró la actividad
  userId: { type: DataTypes.STRING(20), allowNull: true },

  // Fecha y hora de creación del registro en el sistema
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },

  // Identificador UUID generado por el cliente/móvil para garantizar idempotencia en sincronizaciones offline
  clientUuid: { type: DataTypes.STRING(36), allowNull: true },
}, {
  tableName: 'activities', // Nombre explícito de la tabla en la base de datos MySQL
});
