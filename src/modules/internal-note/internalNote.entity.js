/**
 * Entidad y modelo Sequelize para Notas Internas (Internal Note).
 * 
 * Modela la tabla 'internal_notes' utilizada para registrar anotaciones operativas,
 * recordatorios de pedidos, avisos de despacho o comunicaciones internas del equipo.
 * Permite clasificar las notas por categoría y controlar su estado de resolución.
 */

// Importación de tipos de datos de Sequelize
import { DataTypes } from 'sequelize';
// Conexión principal configurada con la base de datos
import sequelize from '../../shared/config/database.js';

/**
 * Categorías permitidas para clasificar el propósito de la nota interna.
 */
export const INTERNAL_NOTE_CATEGORIES = ['pedido', 'despacho', 'general'];

/**
 * Estados posibles del ciclo de vida de una nota interna.
 */
export const INTERNAL_NOTE_STATUSES = ['abierta', 'resuelta'];

/**
 * Definición del modelo InternalNote en Sequelize.
 */
export const InternalNote = sequelize.define('InternalNote', {
  // Identificador único autoincremental de la nota interna
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Categoría temática de la nota, restringida a los valores de INTERNAL_NOTE_CATEGORIES
  category: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'general', validate: { isIn: [INTERNAL_NOTE_CATEGORIES] } },
  // Contenido o cuerpo textual de la nota (obligatorio y no vacío)
  description: { type: DataTypes.TEXT, allowNull: false, validate: { notEmpty: true } },
  // Estado actual de la nota ('abierta' para pendientes, 'resuelta' cuando fue atendida)
  status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'abierta', validate: { isIn: [INTERNAL_NOTE_STATUSES] } },
  // Fecha y hora en que se registró la nota (por defecto la fecha del servidor)
  createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },
  // Identificador del usuario que redactó y publicó la nota
  userId: { type: DataTypes.STRING(20), allowNull: false },
}, {
  // Nombre explícito de la tabla en la base de datos relacional
  tableName: 'internal_notes',
});
