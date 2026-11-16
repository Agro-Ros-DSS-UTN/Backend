/**
 * Entidad / Modelo de Base de Datos: Opportunity (Oportunidad Comercial).
 *
 * Representa una negociación o prospección de venta en el embudo comercial (pipeline).
 * Modela las distintas etapas del proceso comercial (Prospecto, Contactado, Cotizado, Ganada, Perdida),
 * los volúmenes económicos estimados y facturados, y las fechas clave para el seguimiento.
 *
 * Posee soporte para borrado lógico (soft delete) mediante la propiedad `deletedAt`.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/** Estados válidos que puede adoptar una oportunidad comercial a lo largo de su ciclo de vida */
export const OPPORTUNITY_STATUSES = ['Prospecto', 'Contactado', 'Cotizado', 'Ganada', 'Perdida'];

/** Subconjunto de estados que representan oportunidades activas o abiertas en el pipeline */
export const OPEN_STATUSES = ['Prospecto', 'Contactado', 'Cotizado'];

/** Niveles de prioridad o potencial comercial de la oportunidad */
export const LEVELS = ['Alta', 'Media', 'Baja'];

// Configuración para el borrado lógico (paranoid): no elimina físicamente la fila, registra la fecha en 'deletedAt'
const paranoid = { timestamps: true, createdAt: false, updatedAt: false, paranoid: true, deletedAt: 'deletedAt' };

/**
 * Definición del modelo Sequelize para la tabla `opportunities`.
 */
export const Opportunity = sequelize.define('Opportunity', {
  // Identificador único autoincremental de la oportunidad
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Título o descripción breve del negocio/oportunidad
  title: { type: DataTypes.STRING(200), allowNull: false, validate: { notEmpty: true } },
  // Estado actual dentro del embudo comercial con validación de valores permitidos
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Prospecto', validate: { isIn: [OPPORTUNITY_STATUSES] } },
  // Nivel de potencial comercial estimado ('Alta', 'Media', 'Baja')
  potential: { type: DataTypes.STRING(50), allowNull: true },
  // Volumen o monto económico potencial estimado para la venta
  potentialVolume: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  // Volumen o monto económico efectivamente facturado al cerrar la venta
  billedVolume: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  // Fecha en que se inició o registró la oportunidad comercial
  startDate: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  // Fecha estimada proyectada para el cierre de la negociación
  expectedCloseDate: { type: DataTypes.DATEONLY, allowNull: true },
  // Fecha y hora del último contacto o actividad registrada en la oportunidad
  lastActivityAt: { type: DataTypes.DATE, allowNull: true },
  // Justificación o motivo de descarte en caso de que la oportunidad pase a estado 'Perdida'
  lossReason: { type: DataTypes.STRING(255), allowNull: true },
  // Clave foránea hacia la empresa cliente asociada
  companyId: { type: DataTypes.INTEGER, allowNull: true },
  // Clave foránea hacia el usuario/vendedor asignado como responsable comercial
  userId: { type: DataTypes.STRING(20), allowNull: true },
  // Clave foránea hacia el contacto de referencia en la empresa cliente
  contactId: { type: DataTypes.INTEGER, allowNull: true },
  // Quien la cargó (puede diferir del responsable si la crea la administración).
  createdById: { type: DataTypes.STRING(20), allowNull: true },
  // Derivado: días desde el último movimiento (actividad o cambio).
  daysWithoutContact: {
    type: DataTypes.VIRTUAL,
    get() {
      const f = this.getDataValue('lastActivityAt') || this.getDataValue('startDate');
      return f ? Math.floor((Date.now() - new Date(f).getTime()) / 86400000) : null;
    },
  },
}, { tableName: 'opportunities', ...paranoid });

