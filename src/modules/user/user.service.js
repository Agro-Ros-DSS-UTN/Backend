/**
 * @file user.service.js
 * @description Servicio de lógica de negocio para la gestión de usuarios y autenticación.
 * Implementa el flujo seguro de autenticación con bcrypt y protección contra ataques de temporización,
 * emisión y renovación de tokens JWT, control de sesiones concurrentes (`tokenVersion`),
 * validación rigurosa de contraseñas, políticas de seguridad según el rol (administrador o vendedor),
 * y administración de fotos de perfil y zonas geográficas de venta.
 */

import bcrypt from 'bcrypt';
import { USER_ROLES, ACCOUNT_STATUSES } from './user.entity.js';
import * as userRepository from './user.repository.js';
import { generateToken, invalidateUserCache, normalizeRole } from '../../shared/middlewares/auth.middleware.js';
import { AppError, badRequest, conflict, forbidden, notFound, pick } from '../../shared/utils/http.js';
import { dataUrl, parseDate, required, text } from '../../shared/utils/validation.js';

/** Rondas de sal utilizadas por bcrypt para el hashing de contraseñas */
const SALT_ROUNDS = 12;

// Hash fijo para comparar aunque el usuario no exista: misma demora en ambos casos.
// Mitiga ataques de temporización (timing attacks) para que la respuesta tarde lo mismo
// si el usuario no existe que si la contraseña es incorrecta.
const DUMMY_HASH = bcrypt.hashSync('usuario-inexistente', SALT_ROUNDS);

/**
 * Normaliza y valida una cadena de rol al formato esperado en la base de datos.
 * @param {string} role - Rol recibido.
 * @returns {string|null} Rol canónico ('administrador' o 'vendedor') o null si es inválido.
 */
const roleDb = (role) => (normalizeRole(role) === 'admin' ? 'administrador' : normalizeRole(role) === 'vendedor' ? 'vendedor' : null);

// Regla única (P-6), la misma que muestran Usuarios y Mi perfil: entre 8 y 64
// caracteres, con al menos una mayúscula, un número y un símbolo.
export const PASSWORD_RULE = 'entre 8 y 64 caracteres, con al menos una mayúscula, un número y un símbolo';

/**
 * Valida que una contraseña cumpla con los requisitos mínimos de seguridad y complejidad.
 * Requiere entre 8 y 64 caracteres, al menos una mayúscula, un dígito numérico y un carácter especial.
 * 
 * @param {string} pw - Contraseña en texto plano a validar.
 * @returns {string} Contraseña validada.
 * @throws {AppError} badRequest si la contraseña no cumple la política.
 */
export const validatePassword = (pw) => {
  const s = String(pw || '');
  const ok = s.length >= 8 && s.length <= 64 && /[A-Z]/.test(s) && /\d/.test(s) && /[^A-Za-z0-9]/.test(s);
  if (!ok) throw badRequest(`La contraseña debe tener ${PASSWORD_RULE}`, { password: 'weak' });
  return s;
};

// Respuesta pública de un usuario.
/**
 * Transforma un registro de Usuario en un DTO seguro para respuestas públicas de la API.
 * Oculta hashes de contraseñas y metadatos internos, formateando la zona geográfica y la antigüedad.
 * 
 * @param {Object} u - Instancia de Sequelize o JSON de usuario.
 * @returns {Object|null} Objeto serializado del usuario o null si no se proporciona.
 */
export const serializeUser = (u) => {
  if (!u) return null;
  const j = typeof u.toJSON === 'function' ? u.toJSON() : u;
  return {
    idUser: j.idUser,
    fullName: j.fullName,
    email: j.email ?? null,
    hasEmail: Boolean(j.email),
    phone: j.phone ?? null,
    role: j.role,
    accountStatus: j.accountStatus,
    hireDate: j.hireDate ?? null,
    seniority: j.seniority ?? null,
    lastLoginAt: j.lastLoginAt ?? null,
    zone: Array.isArray(j.zone) ? j.zone.map((l) => ({ id: l.id, name: l.name, province: l.province?.name ?? null })) : undefined,
    ...(j.profileImage !== undefined ? { profileImage: j.profileImage } : {}),
  };
};

/**
 * Filtra, sanitiza y valida los datos permitidos recibidos en el cuerpo de la petición
 * para la creación o actualización de un usuario.
 * 
 * @param {Object} body - Datos de entrada de la solicitud.
 * @returns {Object} Objeto con las propiedades permitidas ya sanitizadas.
 */
const userData = (body) => {
  const out = pick(body, ['fullName', 'email', 'phone', 'role', 'accountStatus', 'hireDate']);
  if (out.fullName !== undefined) out.fullName = text(out.fullName, 'fullName', 150);
  if (out.email !== undefined) out.email = text(out.email, 'email', 150);
  if (out.phone !== undefined) out.phone = text(out.phone, 'phone', 30);
  if (out.hireDate !== undefined) out.hireDate = parseDate(out.hireDate, 'hireDate');
  if (out.role !== undefined) {
    out.role = roleDb(out.role);
    if (!out.role) throw badRequest(`El rol debe ser uno de: ${USER_ROLES.join(', ')}`, { role: 'invalid' });
  }
  if (out.accountStatus !== undefined) {
    const e = String(out.accountStatus).toLowerCase().startsWith('inact') ? 'Inactivo' : 'Activo';
    out.accountStatus = ACCOUNT_STATUSES.includes(e) ? e : 'Activo';
  }
  return out;
};

// ── Autenticación ──

/**
 * Autentica un usuario verificando sus credenciales y estado de cuenta.
 * Si las credenciales son válidas, actualiza la fecha de último acceso y emite un token JWT.
 * Realiza además una migración transparente del hash si este fue creado con un costo de sal menor al configurado.
 * 
 * @param {Object} body - Credenciales recibidas ({ idUser, password, rememberMe }).
 * @returns {Promise<Object>} Objeto con el token JWT, mensaje y datos del usuario serializado.
 */
export const loginUser = async (body) => {
  const idUser = String(body?.idUser || body?.id || '').trim();
  const password = String(body?.password || '');
  if (!idUser || !password) throw badRequest('Ingresá usuario y contraseña');

  // Busca el usuario con sus datos de autenticación (passwordHash)
  const user = await userRepository.findAuthById(idUser);
  const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  
  // Mismo mensaje para usuario inexistente o contraseña incorrecta (no revela qué usuarios existen).
  if (!user || !ok) throw new AppError(401, 'Usuario o contraseña incorrectos', { code: 'INVALID_CREDENTIALS' });
  if (user.accountStatus !== 'Activo') throw new AppError(403, 'La cuenta está desactivada. Contactá a la administración.', { code: 'ACCOUNT_DISABLED' });

  // Migración transparente de hashes con costo menor al actual.
  if (Number(user.passwordHash.split('$')[2]) < SALT_ROUNDS) {
    user.passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  }
  user.lastLoginAt = new Date();
  await userRepository.save(user, { fields: ['passwordHash', 'lastLoginAt'] });

  const long = body?.rememberMe === true;
  // Sin la foto de perfil: puede pesar varios MB y en el celular, con mala señal,
  // hacía que el login tardara o se cortara. El frontend la pide aparte.
  const full = await userRepository.findById(user.idUser);
  return {
    message: 'Inicio de sesión exitoso',
    token: generateToken(user, { long }),
    user: { ...serializeUser(full), id: user.idUser },
  };
};

/**
 * Obtiene el perfil completo del usuario autenticado actualmente, incluyendo su zona geográfica y foto de perfil.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @returns {Promise<Object>} Usuario serializado con avatar y zona.
 */
export const getCurrentUser = async (idUser) => {
  const u = await userRepository.findByIdWithZone(idUser, { withImage: true });
  if (!u) throw notFound('Usuario');
  return serializeUser(u);
};

/**
 * Permite a un usuario cambiar su contraseña validando la contraseña actual.
 * Incrementa `tokenVersion` para cerrar sesiones abiertas en otros dispositivos y emite un nuevo token.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} body - Objeto con { currentPassword, newPassword }.
 * @param {Object} [options] - Opciones de sesión ({ long }).
 * @returns {Promise<Object>} Mensaje de éxito y el nuevo token JWT.
 */
export const changeUserPassword = async (idUser, body, { long = false } = {}) => {
  const { currentPassword, newPassword } = body || {};
  required({ currentPassword, newPassword }, ['currentPassword', 'newPassword']);
  validatePassword(newPassword);
  const user = await userRepository.findAuthById(idUser);
  // Comprueba que la contraseña anterior sea válida
  if (!(await bcrypt.compare(String(currentPassword), user.passwordHash))) {
    throw badRequest('La contraseña actual no es correcta', { currentPassword: 'incorrect' });
  }
  user.passwordHash = await bcrypt.hash(String(newPassword), SALT_ROUNDS);
  user.tokenVersion += 1; // cierra las sesiones abiertas en otros dispositivos
  await userRepository.save(user);
  invalidateUserCache(user.idUser);
  return { message: 'Contraseña actualizada', token: generateToken(user, { long }) };
};

// Token nuevo con la misma duración que el actual. verifyToken ya comprobó que el
// usuario existe, está activo y que la sesión no fue cerrada.
/**
 * Emite un nuevo token JWT para la sesión activa sin solicitar credenciales nuevamente.
 * 
 * @param {Object} user - Datos del usuario autenticado.
 * @param {Object} [options] - Parámetros del token ({ long }).
 * @returns {Object} Objeto conteniendo el nuevo token.
 */
export const refreshSession = (user, { long = false } = {}) => ({ token: generateToken(user, { long }) });

/**
 * Invalida de forma global todas las sesiones activas del usuario en cualquier dispositivo
 * incrementando el contador de versión del token en la base de datos.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @returns {Promise<Object>} Mensaje de confirmación.
 */
export const logoutEverywhere = async (idUser) => {
  const user = await userRepository.findAuthById(idUser);
  if (!user) throw notFound('Usuario');
  user.tokenVersion += 1;
  await userRepository.save(user, { fields: ['tokenVersion'] });
  invalidateUserCache(idUser);
  return { message: 'Se cerró la sesión en todos los dispositivos' };
};

// ── ABM de usuarios ──

/**
 * Lista los usuarios del sistema adaptando la respuesta según los permisos del solicitante.
 * 
 * @param {Object} context - Parámetros de autorización ({ admin }).
 * @returns {Promise<Array<Object>>} Lista de usuarios serializados.
 */
export const listUsers = async ({ admin }) => {
  // El vendedor necesita la lista para asignar tareas: solo ve datos mínimos de usuarios activos.
  if (!admin) {
    const users = await userRepository.findAllActiveMinimal();
    // Sabe si la persona tiene email (para avisar que no va a recibir recordatorios), no cuál es.
    return users.map((u) => ({ ...serializeUser(u), email: null }));
  }
  const users = await userRepository.findAllWithZone();
  return users.map(serializeUser);
};

/**
 * Obtiene la información detallada de un usuario específico.
 * Solo accesible para administradores o para el propio usuario consultado.
 * 
 * @param {string} idUser - Identificador del usuario a consultar.
 * @param {Object} context - Contexto de autorización ({ admin, currentUserId }).
 * @returns {Promise<Object>} Usuario serializado con su zona comercial.
 */
export const getUser = async (idUser, { admin, currentUserId }) => {
  if (!admin && idUser !== currentUserId) throw forbidden();
  const u = await userRepository.findByIdWithZone(idUser);
  if (!u) throw notFound('Usuario');
  return serializeUser(u);
};

/**
 * Registra un nuevo usuario en el sistema.
 * Valida formato del identificador, fortaleza de contraseña, unicidad en base de datos
 * y genera el hash seguro antes de persistir.
 * 
 * @param {Object} body - Datos del usuario a dar de alta.
 * @returns {Promise<Object>} Usuario creado y serializado.
 */
export const createUser = async (body) => {
  const idUser = String(body?.idUser || '').trim();
  required({ ...body, idUser }, ['idUser', 'fullName', 'password']);
  // Exige formato alfanumérico limpio para el identificador de usuario
  if (!/^[A-Za-z0-9._-]{3,20}$/.test(idUser)) throw badRequest('El ID de usuario debe tener 3 a 20 caracteres: letras, números, punto, guion o guion bajo', { idUser: 'format' });
  validatePassword(body.password);
  // Previene duplicación de identificadores de usuario
  if (await userRepository.findById(idUser)) throw conflict(`Ya existe un usuario con el ID "${idUser}"`);
  const data = userData(body);
  const u = await userRepository.create({
    ...data,
    idUser,
    role: data.role || 'vendedor',
    accountStatus: data.accountStatus || 'Activo',
    passwordHash: await bcrypt.hash(String(body.password), SALT_ROUNDS),
  });
  return serializeUser(u);
};

/**
 * Actualiza los datos de un usuario existente aplicando restricciones basadas en rol.
 * Los usuarios no administradores solo pueden editar información de contacto básica.
 * Los cambios de contraseña o cambios de rol/estado invalidan sesiones activas.
 * 
 * @param {string} idUser - Identificador del usuario a modificar.
 * @param {Object} body - Datos a actualizar.
 * @param {Object} context - Contexto de autorización ({ admin, currentUserId }).
 * @returns {Promise<Object>} Mensaje, datos actualizados y nuevo token si corresponde.
 */
export const updateUser = async (idUser, body, { admin, currentUserId }) => {
  const own = idUser === currentUserId;
  if (!admin && !own) throw forbidden();
  const u = await userRepository.findAuthById(idUser);
  if (!u) throw notFound('Usuario');

  const data = userData(body || {});
  if (!admin) {
    // El usuario común solo edita sus datos de contacto.
    delete data.role;
    delete data.accountStatus;
    delete data.hireDate;
  }
  // Reglas de negocio para evitar desconfiguraciones accidentales
  if (own && data.accountStatus === 'Inactivo') throw badRequest('No podés desactivar tu propia cuenta');
  if (own && data.role && data.role !== u.role) throw badRequest('No podés cambiar tu propio rol');

  let invalidate = (data.role && data.role !== u.role) || (data.accountStatus && data.accountStatus !== u.accountStatus);
  
  // Flujo de actualización de contraseña
  if (body?.password) {
    validatePassword(body.password);
    if (!admin || own) {
      // Para la propia contraseña se exige la actual.
      if (!body.currentPassword || !(await bcrypt.compare(String(body.currentPassword), u.passwordHash))) {
        throw badRequest('Para cambiar tu contraseña ingresá la contraseña actual', { currentPassword: 'required' });
      }
    } else {
      // La administración confirma con su propia contraseña antes de cambiar la de otro usuario.
      const adminUser = await userRepository.findAuthById(currentUserId);
      if (!body.adminPassword || !(await bcrypt.compare(String(body.adminPassword), adminUser.passwordHash))) {
        throw badRequest('Confirmá el cambio con tu contraseña de administrador', { adminPassword: 'incorrect' });
      }
    }
    u.passwordHash = await bcrypt.hash(String(body.password), SALT_ROUNDS);
    invalidate = true;
  }
  Object.assign(u, data);
  // Si cambiaron roles, contraseñas o estado, invalida sesiones existentes
  if (invalidate) u.tokenVersion += 1;
  await userRepository.save(u);
  invalidateUserCache(idUser);
  const fresh = await userRepository.findById(idUser);
  return {
    message: 'Usuario actualizado',
    data: serializeUser(fresh),
    ...(own && invalidate ? { token: generateToken(u) } : {}),
  };
};

/**
 * Elimina a un usuario del sistema.
 * Impide la autoeliminación de la cuenta en uso y captura restricciones de claves foráneas
 * para sugerir la desactivación en caso de poseer registros históricos asociados.
 * 
 * @param {string} idUser - Identificador del usuario a eliminar.
 * @param {Object} context - Contexto del solicitante ({ currentUserId }).
 * @returns {Promise<Object>} Mensaje de confirmación.
 */
export const removeUser = async (idUser, { currentUserId }) => {
  if (idUser === currentUserId) throw badRequest('No podés eliminar tu propia cuenta');
  const u = await userRepository.findById(idUser);
  if (!u) throw notFound('Usuario');
  try {
    await userRepository.destroy(u);
  } catch (err) {
    // Si el usuario tiene registros vinculados por clave foránea, se previene el borrado
    if (err.name === 'SequelizeForeignKeyConstraintError') {
      throw conflict('El usuario tiene actividades, oportunidades u otros registros a su nombre. Desactivá la cuenta en lugar de eliminarla.');
    }
    throw err;
  }
  invalidateUserCache(idUser);
  return { message: 'Usuario eliminado' };
};

/**
 * Obtiene la imagen de perfil de un usuario identificado por su `idUser`.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @returns {Promise<Object>} Objeto con { idUser, profileImage }.
 */
export const getUserImage = async (idUser) => {
  const u = await userRepository.findWithImageById(idUser, { attributes: ['idUser', 'profileImage'] });
  if (!u) throw notFound('Usuario');
  return { idUser: u.idUser, profileImage: u.profileImage || null };
};

/**
 * Actualiza o elimina la foto de perfil de un usuario.
 * Valida que la imagen provenga en formato Data URL válido y no supere el tamaño límite permitido.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} body - Objeto conteniendo `{ profileImage }`.
 * @param {Object} context - Contexto de autorización ({ admin, currentUserId }).
 * @returns {Promise<Object>} Objeto con los datos actualizados de la imagen.
 */
export const updateUserImage = async (idUser, body, { admin, currentUserId }) => {
  if (!admin && idUser !== currentUserId) throw forbidden();
  const u = await userRepository.findById(idUser);
  if (!u) throw notFound('Usuario');
  const img = dataUrl(body?.profileImage, 'profileImage', 3);
  if (img && !img.startsWith('data:image/')) throw badRequest('La foto de perfil debe ser una imagen');
  await userRepository.updateProfileImage(idUser, img || null);
  return { idUser, profileImage: img || null };
};

/**
 * Consulta la lista de localidades que componen la zona de trabajo asignada a un vendedor.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} context - Contexto de autorización ({ admin, currentUserId }).
 * @returns {Promise<Array<Object>>} Lista de localidades de la zona.
 */
export const getUserZone = async (idUser, { admin, currentUserId }) => {
  if (!admin && idUser !== currentUserId) throw forbidden();
  const u = await userRepository.findByIdWithZone(idUser);
  if (!u) throw notFound('Usuario');
  return serializeUser(u).zone;
};

/**
 * Asigna o reemplaza las localidades que conforman la zona de trabajo de un usuario.
 * Valida la existencia de cada una de las localidades enviadas antes de aplicar la asociación.
 * 
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} body - Objeto con `{ localityIds }`.
 * @returns {Promise<Array<Object>>} Lista actualizada de localidades de la zona.
 */
export const updateUserZone = async (idUser, body) => {
  const ids = Array.isArray(body?.localityIds) ? [...new Set(body.localityIds.map(String))] : null;
  if (!ids) throw badRequest('Enviá localityIds como lista');
  const u = await userRepository.findById(idUser);
  if (!u) throw notFound('Usuario');
  const existing = await userRepository.findLocalitiesByIds(ids);
  if (existing.length !== ids.length) throw badRequest('Alguna localidad indicada no existe');
  await userRepository.replaceUserZone(u, existing);
  const fresh = await userRepository.findByIdWithZone(idUser);
  return serializeUser(fresh).zone;
};

// Zona del vendedor, para las reglas de otras entidades (por ejemplo, quién puede
// editar una empresa).
/**
 * Retorna los identificadores de localidades de la zona de un vendedor para validaciones entre módulos.
 * @param {string} idUser - Identificador del usuario vendedor.
 * @returns {Promise<Array<number>>} Lista de IDs de localidades asignadas.
 */
export const zoneLocalityIds = (idUser) => userRepository.findZoneLocalityIds(idUser);

/**
 * Verifica si una localidad dada pertenece a la zona asignada a un vendedor.
 * @param {string} idUser - Identificador del usuario.
 * @param {number|string} localityId - Identificador de la localidad.
 * @returns {Promise<boolean>} True si la localidad pertenece a la zona.
 */
export const isLocalityInZone = (idUser, localityId) => userRepository.hasLocalityInZone(idUser, localityId);
