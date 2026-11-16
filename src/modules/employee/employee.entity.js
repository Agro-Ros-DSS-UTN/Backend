/**
 * Entidad y modelo Sequelize para Empleados (Employee).
 * 
 * Define la estructura de datos para el personal operativo en la tabla 'employees'.
 * A diferencia de los usuarios del sistema (User), los empleados no inician sesión;
 * representan al personal de campo y apoyo que interviene en las órdenes de servicio.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Roles permitidos para los empleados en el sistema.
 */
export const EMPLOYEE_ROLES = ['tecnico', 'supervisor', 'ayudante', 'chofer', 'administrativo'];

// Roles que pueden figurar como técnicos de una orden de servicio.
export const ORDER_EXECUTOR_ROLES = ['tecnico', 'supervisor'];

// Personal operativo: no ingresa al sistema, figura en las órdenes. Solo el rol
// "tecnico" o "supervisor" puede ejecutar una orden de servicio.
export const Employee = sequelize.define('Employee', {
  // Identificador único autoincremental del empleado
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // Nombre y apellido completo (obligatorio, no puede estar vacío)
  fullName: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },
  // Documento nacional de identidad (DNI/CI)
  nationalId: { type: DataTypes.STRING(30), allowNull: true },
  // Número de licencia de conducir o matrícula profesional
  licenseNumber: { type: DataTypes.STRING(50), allowNull: true },
  // Rol operativo del empleado, validado contra los roles permitidos
  role: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ayudante', validate: { isIn: [EMPLOYEE_ROLES] } },
  // Denominación descriptiva del puesto o cargo
  jobTitle: { type: DataTypes.STRING(100), allowNull: true },
  // Teléfono de contacto
  phone: { type: DataTypes.STRING(50), allowNull: true },
  // Dirección de correo electrónico
  email: { type: DataTypes.STRING(150), allowNull: true },
  // Empresa o contratista a la que pertenece (en caso de tercerizados)
  company: { type: DataTypes.STRING(150), allowNull: true },
  // Fecha de alta o ingreso a la empresa (formato YYYY-MM-DD)
  hireDate: { type: DataTypes.DATEONLY, allowNull: true },
  // Indicador de estado activo (false representa baja lógica)
  active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  // Imagen de perfil en formato Data URL / Base64 largo
  profileImage: { type: DataTypes.TEXT('long'), allowNull: true },
  // Notas, observaciones o historial interno del empleado
  notes: { type: DataTypes.TEXT, allowNull: true },
  // Fecha y hora de creación del registro
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  // Nombre exacto de la tabla física en la base de datos relacional
  tableName: 'employees',
});
