/**
 * Entidad intermedia ServiceOrderEmployee.
 * Define el modelo Sequelize para la tabla `service_order_employees`,
 * encargada de materializar la relación muchos a muchos (N:M) entre las Órdenes de Servicio
 * y los Empleados asignados para su ejecución técnica o supervisión.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

// Técnicos de una orden de servicio (OrdenServicio N:M Empleado).
// Tabla intermedia: la maneja el repository de órdenes de servicio.
export const ServiceOrderEmployee = sequelize.define('ServiceOrderEmployee', {
  // ID de la orden de servicio asociada (parte de la clave primaria compuesta)
  serviceOrderId: { type: DataTypes.INTEGER, primaryKey: true },
  // ID del empleado técnico/supervisor asignado (parte de la clave primaria compuesta)
  employeeId: { type: DataTypes.INTEGER, primaryKey: true },
}, {
  tableName: 'service_order_employees', // Nombre explícito de la tabla relacional en la base de datos
});
