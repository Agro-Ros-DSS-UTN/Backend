/**
 * Controlador del módulo Empleados (Employee).
 * 
 * Gestiona las peticiones HTTP relacionadas con la administración de personal operativo
 * (técnicos, supervisores, choferes, etc.). Extrae parámetros, delega la lógica de negocio
 * a la capa de servicio y responde con los códigos de estado y formatos JSON adecuados.
 */

// Utilidades para captura de errores asíncronos y extracción de IDs de rutas
import { asyncHandler, idParam } from '../../shared/utils/http.js';
// Capa de servicio de empleados
import * as employeeService from './employee.service.js';

/**
 * Obtiene la lista de empleados según los filtros proporcionados.
 * 
 * Ruta: GET /employees
 * Query params opcionales: ?role=tecnico,supervisor&active=1
 * Respuesta: 200 OK con el listado en la propiedad `data`
 */
export const list = asyncHandler(async (req, res) => {
  // Consulta empleados aplicando filtros de rol y estado activo si fueron enviados en el query
  const data = await employeeService.listEmployees(req.query);
  res.json({ data });
});

/**
 * Obtiene los datos detallados de un empleado por su identificador.
 * 
 * Ruta: GET /employees/:id
 * Respuesta: 200 OK con el empleado en la propiedad `data`
 */
export const get = asyncHandler(async (req, res) => {
  // Extrae y valida el ID numérico de los parámetros de ruta y busca el empleado
  const data = await employeeService.getEmployee(idParam(req));
  res.json({ data });
});

/**
 * Registra un nuevo empleado operativo en el sistema.
 * 
 * Ruta: POST /employees
 * Body: { fullName, role, nationalId, licenseNumber, jobTitle, phone, email, company, hireDate, active, notes, profileImage }
 * Respuesta: 201 Created con mensaje de éxito y el registro creado
 */
export const create = asyncHandler(async (req, res) => {
  // Pasa el cuerpo de la petición al servicio para validación y persistencia
  const data = await employeeService.createEmployee(req.body);
  res.status(201).json({ message: 'Empleado creado', data });
});

/**
 * Actualiza los datos de un empleado existente.
 * 
 * Ruta: PUT /employees/:id
 * Respuesta: 200 OK con mensaje de éxito y el registro actualizado
 */
export const update = asyncHandler(async (req, res) => {
  // Actualiza los campos permitidos del empleado identificado por ID
  const data = await employeeService.updateEmployee(idParam(req), req.body);
  res.json({ message: 'Empleado actualizado', data });
});

/**
 * Elimina o desactiva un empleado del sistema.
 * Si el empleado ya tiene órdenes de servicio asociadas, el servicio realiza
 * una baja lógica (active = false) para preservar la integridad histórica.
 * 
 * Ruta: DELETE /employees/:id
 * Respuesta: 200 OK con el resultado de la operación
 */
export const remove = asyncHandler(async (req, res) => {
  // Ejecuta la eliminación física o desactivación según la presencia de órdenes de servicio
  const result = await employeeService.removeEmployee(idParam(req));
  res.json(result);
});
