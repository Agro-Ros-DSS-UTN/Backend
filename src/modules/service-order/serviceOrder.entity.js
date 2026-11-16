/**
 * @file serviceOrder.entity.js
 * @description Definición del modelo Sequelize para la entidad ServiceOrder (Orden de Servicio).
 * Representa la orden de trabajo para servicios de control de plagas, fumigación de silos e instalaciones agroindustriales.
 * Permite registrar tanto la información administrativa como los datos técnicos y firmas reflejados en el acta física de servicio,
 * soportando borrado lógico (paranoid).
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Estados permitidos para el ciclo de vida de una orden de servicio:
 * - 'Programada': Orden agendada pendiente de realización.
 * - 'En Ejecución': Trabajo en curso en las instalaciones del cliente.
 * - 'Completada': Servicio finalizado y registrado.
 * - 'Cancelada': Servicio dado de baja antes de su ejecución.
 */
export const SERVICE_ORDER_STATUSES = ['Programada', 'En Ejecución', 'Completada', 'Cancelada'];

// Orden de servicio de control de plagas. Baja lógica (paranoid).
/**
 * Modelo Sequelize para la tabla 'service_orders'.
 */
export const ServiceOrder = sequelize.define('ServiceOrder', {
  // Identificador único de la orden (Clave primaria autoincremental)
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Número oficial o de talonario de la orden de servicio (obligatorio y no vacío)
  orderNumber: { type: DataTypes.STRING(50), allowNull: false, validate: { notEmpty: true } },

  // ID de la empresa/cliente registrada en el CRM (opcional si no está dada de alta)
  companyId: { type: DataTypes.INTEGER, allowNull: true },

  // ID del tipo de servicio contratado del catálogo (opcional)
  serviceId: { type: DataTypes.INTEGER, allowNull: true },

  // ID de la oportunidad comercial que originó la orden (opcional)
  opportunityId: { type: DataTypes.INTEGER, allowNull: true },

  // Fecha programada en el calendario para efectuar el servicio
  scheduledDate: { type: DataTypes.DATEONLY, allowNull: false },

  // Fecha real en que se completó el servicio
  completedDate: { type: DataTypes.DATEONLY, allowNull: true },

  // Estado operativo actual de la orden, restringido a SERVICE_ORDER_STATUSES
  status: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'Programada', validate: { isIn: [SERVICE_ORDER_STATUSES] } },

  // --- Datos del acta impresa (se conservan tal como figuran en la planilla física) ---
  // Código interno del cliente según el sistema administrativo del cliente
  customerCode: { type: DataTypes.STRING(50), allowNull: true },

  // Razón social o nombre del cliente receptor del servicio
  customerName: { type: DataTypes.STRING(150), allowNull: false },

  // Código de la sucursal o centro operativo del cliente
  centerCode: { type: DataTypes.STRING(50), allowNull: true },

  // Nombre de la sucursal o centro operativo del cliente
  centerName: { type: DataTypes.STRING(150), allowNull: true },

  // Código de la planta o acopio
  plantCode: { type: DataTypes.STRING(50), allowNull: true },

  // Nombre de la planta o acopio donde se ejecuta el tratamiento
  plantName: { type: DataTypes.STRING(150), allowNull: true },

  // Identificación del silo, batería o celda tratada
  silo: { type: DataTypes.STRING(200), allowNull: true },

  // Dirección física de la planta o instalación
  address: { type: DataTypes.STRING(255), allowNull: true },

  // Localidad donde se encuentra radicada la planta
  locality: { type: DataTypes.STRING(100), allowNull: true },

  // Provincia donde se encuentra radicada la planta
  province: { type: DataTypes.STRING(100), allowNull: true },

  // Tipo o modalidad de trabajo realizado (por ejemplo: fumigación en silo, tratamiento espacial)
  workType: { type: DataTypes.STRING(100), allowNull: false },

  // Observaciones técnicas o notas de campo asentadas por el aplicador
  notes: { type: DataTypes.TEXT, allowNull: true },

  // Recomendaciones de seguridad brindadas al cliente (período de ventilación, reingreso, etc.)
  recommendations: { type: DataTypes.TEXT, allowNull: true },

  // Firma digitalizada del aplicador / responsable técnico
  technicianSignature: { type: DataTypes.TEXT('long'), allowNull: true },

  // Firma digitalizada de la persona que recibe y presta conformidad en planta
  customerSignature: { type: DataTypes.TEXT('long'), allowNull: true },

  // Imagen escaneada o fotografía del acta original en papel (en formato base64 o URL)
  originalOrderImage: { type: DataTypes.TEXT('long'), allowNull: true },

  // Identificador del usuario del sistema que creó el registro
  createdById: { type: DataTypes.STRING(20), allowNull: true },

  // Fecha y hora de creación del registro en el sistema
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { 
  // Configuración de tabla y borrado lógico
  tableName: 'service_orders', 
  timestamps: true, 
  createdAt: false, 
  updatedAt: false, 
  paranoid: true, 
  deletedAt: 'deletedAt' 
});



