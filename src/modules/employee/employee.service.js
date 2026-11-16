/**
 * Capa de servicio del módulo Empleados (Employee).
 * 
 * Implementa la lógica de negocio del personal operativo: validación y sanitización
 * de atributos, deducción heurística de roles según el cargo laboral, listado con filtros,
 * creación, actualización y baja segura (física o lógica según historial de órdenes).
 */

// Roles permitidos definidos en la entidad
import { EMPLOYEE_ROLES } from './employee.entity.js';
// Repositorio de acceso a datos para empleados
import * as employeeRepository from './employee.repository.js';
// Excepciones HTTP tipadas
import { badRequest, notFound } from '../../shared/utils/http.js';
// Funciones utilitarias de validación y formateo
import { dataUrl, parseDate, required, text, oneOf } from '../../shared/utils/validation.js';

/**
 * Deduce de forma automática el rol operativo más probable a partir del título del puesto.
 * Se utiliza como fallback cuando al crear un empleado no se especifica un rol explícito.
 * 
 * @param {string} [jobTitle=''] Puesto o cargo laboral
 * @returns {string} Rol deducido ('tecnico', 'supervisor', 'chofer', 'administrativo' o 'ayudante')
 */
const ROLE_FROM_JOB_TITLE = (jobTitle = '') => {
  const p = String(jobTitle).toLowerCase();
  if (p.includes('técnic') || p.includes('tecnic') || p.includes('aplicador') || p.includes('fumig')) return 'tecnico';
  if (p.includes('supervis')) return 'supervisor';
  if (p.includes('chofer') || p.includes('conductor')) return 'chofer';
  if (p.includes('admin')) return 'administrativo';
  return 'ayudante';
};

/**
 * Limpia, valida y estructura el objeto de datos recibido para crear o modificar un empleado.
 * Aplica límites de caracteres, validación de tipos, formato de correo e imágenes Data URL.
 * 
 * @param {Object} b Cuerpo de la petición (payload recibido)
 * @returns {Object} Objeto con los campos sanitizados y validados
 * @throws {badRequest} Si alguna regla de validación o formato es violada
 */
const employeeData = (b) => {
  const d = {};
  // Asigna una propiedad al objeto destino solo si el valor no es undefined
  const set = (k, v) => { if (v !== undefined) d[k] = v; };

  // Sanitización de textos y límites de caracteres
  set('fullName', text(b.fullName, 'fullName', 150));
  set('nationalId', text(b.nationalId, 'nationalId', 30));
  set('licenseNumber', text(b.licenseNumber, 'licenseNumber', 50));
  // Validación de que el rol coincida con la lista de roles permitidos
  set('role', b.role !== undefined ? oneOf(b.role, EMPLOYEE_ROLES, 'role') : undefined);
  set('jobTitle', text(b.jobTitle, 'jobTitle', 100));
  set('phone', text(b.phone, 'phone', 50));
  set('email', text(b.email, 'email', 150));
  set('company', text(b.company, 'company', 150));
  // Conversión y validación de fecha
  set('hireDate', b.hireDate !== undefined ? parseDate(b.hireDate, 'hireDate') : undefined);
  // Conversión explícita a booleano del estado activo
  set('active', b.active !== undefined ? Boolean(b.active) : undefined);
  set('notes', text(b.notes, 'notes', 5000));

  // Validación de la imagen de perfil en formato Base64 / Data URL (máximo 3 MB)
  if (b.profileImage !== undefined) {
    d.profileImage = b.profileImage ? dataUrl(b.profileImage, 'profileImage', 3) : null;
    // Comprobación de que el MIME type sea efectivamente una imagen
    if (d.profileImage && !d.profileImage.startsWith('data:image/')) throw badRequest('La foto debe ser una imagen', { profileImage: 'typeNotAllowed' });
  }

  // Validación de formato de correo electrónico mediante expresión regular
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw badRequest('El email no es válido', { email: 'format' });
  return d;
};

// ?role=tecnico,supervisor&active=1 → selector de técnicos de la orden de servicio.
/**
 * Obtiene la lista de empleados aplicando filtros opcionales de roles y estado activo.
 * 
 * @param {Object} [query={}] Parámetros de búsqueda provenientes de la URL
 * @param {string} [query.role] Roles separados por coma (ej. 'tecnico,supervisor')
 * @param {string} [query.active] '1' para filtrar solo empleados en estado activo
 * @returns {Promise<Employee[]>} Lista de empleados que coinciden con los filtros
 */
export const listEmployees = async (query = {}) => {
  // Parsea y valida cada rol recibido en la cadena separada por comas
  const roles = query.role
    ? String(query.role).split(',').map((r) => oneOf(r.trim(), EMPLOYEE_ROLES, 'role'))
    : undefined;
  // Determina si se requiere filtrar por estado activo
  const active = query.active === '1';
  return employeeRepository.findAll({ roles, active });
};

/**
 * Obtiene un empleado por su identificador único.
 * 
 * @param {number|string} id Identificador del empleado
 * @returns {Promise<Employee>} Instancia del empleado encontrado
 * @throws {notFound} Si no se encuentra ningún empleado con dicho ID
 */
export const getEmployee = async (id) => {
  const e = await employeeRepository.findById(id);
  if (!e) throw notFound('Empleado');
  return e;
};

/**
 * Registra un nuevo empleado operativo tras validar los datos requeridos.
 * 
 * @param {Object} [body={}] Datos del nuevo empleado
 * @returns {Promise<Employee>} Registro del empleado creado
 * @throws {badRequest} Si faltan campos obligatorios como fullName
 */
export const createEmployee = async (body = {}) => {
  // Limpia y valida los campos recibidos
  const d = employeeData(body);
  // El nombre completo es un campo obligatorio
  required(d, ['fullName']);
  // Si no se proporcionó un rol explícito, se deduce heurísticamente a partir del jobTitle
  return employeeRepository.create({ ...d, role: d.role || ROLE_FROM_JOB_TITLE(d.jobTitle) });
};

/**
 * Actualiza los datos de un empleado existente.
 * 
 * @param {number|string} id Identificador del empleado a actualizar
 * @param {Object} [body={}] Datos modificados
 * @returns {Promise<Employee>} Registro del empleado actualizado
 * @throws {notFound} Si el empleado no existe
 * @throws {badRequest} Si se intenta dejar el nombre vacío
 */
export const updateEmployee = async (id, body = {}) => {
  // Verifica la existencia previa del empleado
  const e = await employeeRepository.findById(id);
  if (!e) throw notFound('Empleado');
  // Sanitiza y valida las modificaciones
  const d = employeeData(body);
  // Regla de integridad: el nombre completo no puede ser eliminado ni quedar vacío
  if (d.fullName === null) throw badRequest('El nombre no puede quedar vacío');
  // Persiste los cambios en la base de datos
  await employeeRepository.update(e, d);
  return e;
};

// Si figura en órdenes de servicio se desactiva en lugar de borrarse.
/**
 * Elimina o desactiva un empleado del sistema.
 * Aplica una regla de integridad referencial: si el empleado ya intervino
 * en alguna orden de servicio, se realiza una baja lógica (active = false)
 * para conservar la trazabilidad histórica de las intervenciones técnicas.
 * 
 * @param {number|string} id Identificador del empleado a remover
 * @returns {Promise<Object>} Mensaje descriptivo y datos en caso de desactivación
 * @throws {notFound} Si el empleado no existe
 */
export const removeEmployee = async (id) => {
  // Verifica la existencia previa del empleado
  const e = await employeeRepository.findById(id);
  if (!e) throw notFound('Empleado');
  // Verifica si el empleado está asociado a una o más órdenes de servicio
  if (await employeeRepository.countOrdersForEmployee(e.id)) {
    // Baja lógica: se desactiva para no romper las referencias históricas
    await employeeRepository.update(e, { active: false });
    return { message: 'El empleado figura en órdenes de servicio: se desactivó en lugar de eliminarse.', data: e };
  }
  // Si no posee historial vinculado, se procede con la eliminación física del registro
  await employeeRepository.destroy(e);
  return { message: 'Empleado eliminado' };
};
