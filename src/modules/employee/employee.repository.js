/**
 * Repositorio del módulo Empleados (Employee).
 * 
 * Encapsula las consultas y operaciones de persistencia sobre la base de datos
 * para la entidad Employee y sus asignaciones a órdenes de servicio
 * mediante Sequelize ORM.
 */

// Operadores de Sequelize para filtros avanzados (ej. Op.in)
import { Op } from 'sequelize';
// Modelos de empleado y de relación con órdenes de servicio
import { Employee, ServiceOrderEmployee } from '../../shared/models/index.js';

/**
 * Obtiene un listado de empleados filtrado opcionalmente por roles y estado activo,
 * ordenados alfabéticamente por nombre completo.
 * 
 * @param {Object} filters Criterios de búsqueda
 * @param {string[]} [filters.roles] Lista de roles a incluir
 * @param {boolean} [filters.active] Filtrar únicamente por empleados activos
 * @returns {Promise<Employee[]>} Lista de instancias de empleados encontradas
 */
export const findAll = ({ roles, active }) => {
  // Construcción dinámica de condiciones de filtrado
  const where = {};
  // Si se especificaron roles, filtra por coincidencia en la lista
  if (roles) where.role = { [Op.in]: roles };
  // Si se solicita activo, filtra solo los que tengan active = true
  if (active) where.active = true;
  // Ejecuta la consulta ordenando ascendentemente por nombre
  return Employee.findAll({ where, order: [['fullName', 'ASC']] });
};

/**
 * Busca un empleado por su clave primaria (ID).
 * 
 * @param {number|string} id Identificador del empleado
 * @param {Object} [options={}] Opciones adicionales de Sequelize (include, transaction, etc.)
 * @returns {Promise<Employee|null>} Instancia del empleado o null si no existe
 */
export const findById = (id, options = {}) =>
  Employee.findByPk(id, options);

/**
 * Busca un único empleado que cumpla con los criterios especificados.
 * 
 * @param {Object} where Condiciones de búsqueda
 * @param {Object} [options={}] Opciones adicionales de Sequelize
 * @returns {Promise<Employee|null>} Primer empleado encontrado o null
 */
export const findOne = (where, options = {}) =>
  Employee.findOne({ where, ...options });

/**
 * Inserta un nuevo empleado en la base de datos.
 * 
 * @param {Object} data Atributos del nuevo empleado
 * @param {Object} [options={}] Opciones adicionales de Sequelize
 * @returns {Promise<Employee>} Instancia del empleado recién creado
 */
export const create = (data, options = {}) =>
  Employee.create(data, options);

/**
 * Actualiza los atributos de una instancia de empleado existente.
 * 
 * @param {Employee} employee Instancia Sequelize del empleado a modificar
 * @param {Object} data Campos y valores a actualizar
 * @param {Object} [options={}] Opciones adicionales de Sequelize
 * @returns {Promise<Employee>} Instancia actualizada
 */
export const update = (employee, data, options = {}) =>
  employee.update(data, options);

/**
 * Elimina físicamente el registro de un empleado de la base de datos.
 * 
 * @param {Employee} employee Instancia Sequelize del empleado a eliminar
 * @param {Object} [options={}] Opciones adicionales de Sequelize
 * @returns {Promise<void>}
 */
export const destroy = (employee, options = {}) =>
  employee.destroy(options);

/**
 * Cuenta la cantidad de órdenes de servicio en las que participa o figura un empleado.
 * Sirve para validar integridad referencial antes de decidir si borrar o desactivar.
 * 
 * @param {number|string} employeeId Identificador del empleado
 * @returns {Promise<number>} Total de órdenes vinculadas
 */
export const countOrdersForEmployee = (employeeId) =>
  ServiceOrderEmployee.count({ where: { employeeId } });
