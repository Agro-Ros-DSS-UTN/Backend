/**
 * Entidad Task (Tarea).
 * Define el modelo Sequelize y los conjuntos de valores válidos (tipos, estados y prioridades)
 * para la gestión de tareas operativas y comerciales en el sistema CRM.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/** Tipos de tarea admitidos en el sistema */
export const TASK_TYPES = ['llamada', 'visita', 'correo', 'reunion', 'tarea'];

/** Estados del ciclo de vida de una tarea */
export const TASK_STATUSES = ['Pendiente', 'Finalizada', 'Cancelada'];

/** Niveles de prioridad disponibles */
export const LEVELS = ['Alta', 'Media', 'Baja'];

// Tarea: algo que hay que hacer, con responsables y vencimiento.
export const Task = sequelize.define('Task', {
  // Clave primaria numérica autoincremental
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Título o asunto breve de la tarea
  title: { type: DataTypes.STRING(200), allowNull: true },
  // Descripción detallada del objetivo o requerimientos
  description: { type: DataTypes.TEXT, allowNull: true },
  // Tipo de tarea (llamada, visita, correo, reunion, tarea)
  type: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'llamada', validate: { isIn: [TASK_TYPES] } },
  // Nivel de prioridad (Alta, Media, Baja)
  priority: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Media', validate: { isIn: [LEVELS] } },
  // Fecha y hora en la que se dio de alta la tarea
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  // Fecha límite de vencimiento (formato YYYY-MM-DD)
  dueDate: { type: DataTypes.DATEONLY, allowNull: true },
  // Hora límite de vencimiento (ej. "14:30")
  dueTime: { type: DataTypes.STRING(10), allowNull: true },
  // Notas u observaciones adicionales durante el seguimiento
  notes: { type: DataTypes.TEXT, allowNull: true },
  // Estado actual de la tarea (Pendiente, Finalizada, Cancelada)
  status: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'Pendiente', validate: { isIn: [TASK_STATUSES] } },
  // Clave foránea que asocia la tarea a una empresa/cliente
  companyId: { type: DataTypes.INTEGER, allowNull: true },
  // Clave foránea que asocia la tarea a un contacto específico de la empresa
  contactId: { type: DataTypes.INTEGER, allowNull: true },
  // Clave foránea que vincula la tarea con una actividad comercial registrada
  activityId: { type: DataTypes.INTEGER, allowNull: true },
  // ID del usuario que creó la tarea
  createdById: { type: DataTypes.STRING(20), allowNull: true },
  // ID del usuario que completó la tarea
  completedById: { type: DataTypes.STRING(20), allowNull: true },
  // Fecha y hora exacta de finalización
  completedAt: { type: DataTypes.DATE, allowNull: true },
  // Anticipaciones de los recordatorios en minutos, separadas por coma ("4320,1440").
  // '' = sin aviso; null = no se eligió (vale el aviso por defecto).
  reminderOffsets: { type: DataTypes.STRING(60), allowNull: true },
}, {
  tableName: 'tasks', // Nombre de la tabla física en la base de datos
});

