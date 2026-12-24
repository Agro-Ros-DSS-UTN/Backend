/**
 * @file user.repository.js
 * @description Repositorio de acceso a datos para la entidad `User` y sus relaciones.
 * Encapsula todas las operaciones de lectura y persistencia de Sequelize relacionadas con
 * usuarios, autenticación, imágenes de perfil y la asignación geográfica de zonas de venta
 * (relación muchos a muchos con localidades y provincias).
 */

import { Op } from 'sequelize';
import { User, UserLocality, Locality, Province, sequelize } from '../../shared/models/index.js';

/**
 * Configuración de inclusión para cargar las localidades asignadas a la zona de un usuario
 * junto con la provincia a la que pertenece cada localidad.
 */
const zoneInclude = [
  { model: Locality, as: 'zone', through: { attributes: [] }, include: [{ model: Province, as: 'province' }] },
];

/**
 * Busca un usuario por su ID incluyendo los atributos de autenticación (passwordHash y tokenVersion).
 * @param {string} idUser - Identificador del usuario.
 * @returns {Promise<User|null>} Instancia de Sequelize con scope 'auth'.
 */
export const findAuthById = (idUser) => User.scope('auth').findByPk(idUser);

/**
 * Busca los atributos mínimos de autenticación de un usuario en formato plano (raw).
 * Utilizado por el middleware de autenticación para validar tokens con máxima velocidad.
 * @param {string} idUser - Identificador del usuario.
 * @returns {Promise<Object|null>} Objeto plano con los datos básicos de sesión.
 */
export const findAuthMinimalById = (idUser) =>
  User.scope('auth').findByPk(idUser, {
    attributes: ['idUser', 'fullName', 'role', 'accountStatus', 'tokenVersion'],
    raw: true,
  });

/**
 * Busca un usuario por ID cargando su imagen de perfil mediante el scope 'withImage'.
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} options - Opciones adicionales de Sequelize.
 * @returns {Promise<User|null>} Instancia de usuario con profileImage.
 */
export const findWithImageById = (idUser, options = {}) =>
  User.scope('withImage').findByPk(idUser, options);

/**
 * Busca un usuario por ID utilizando el scope predeterminado (sin credenciales ni imagen pesada).
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} options - Opciones adicionales para la consulta.
 * @returns {Promise<User|null>} Instancia de usuario.
 */
export const findById = (idUser, options = {}) => User.findByPk(idUser, options);

/**
 * Busca un usuario junto con todas las localidades de su zona comercial y provincias asociadas.
 * @param {string} idUser - Identificador del usuario.
 * @param {Object} [options] - Parámetros adicionales ({ withImage }).
 * @returns {Promise<User|null>} Instancia de usuario con zona incluida.
 */
export const findByIdWithZone = (idUser, { withImage = false } = {}) =>
  (withImage ? User.scope('withImage') : User).findByPk(idUser, { include: zoneInclude });

/**
 * Recupera un listado reducido de todos los usuarios con cuenta activa, ordenados alfabéticamente.
 * Utilizado para listas de asignación rápida de tareas y actividades.
 * @returns {Promise<Array<User>>} Lista de usuarios activos con atributos esenciales.
 */
export const findAllActiveMinimal = () =>
  User.findAll({
    where: { accountStatus: 'Activo' },
    attributes: ['idUser', 'fullName', 'role', 'email'],
    order: [['fullName', 'ASC']],
  });

/**
 * Recupera todos los usuarios del sistema junto con su zona geográfica asignada.
 * @returns {Promise<Array<User>>} Lista completa de usuarios ordenada por nombre.
 */
export const findAllWithZone = () =>
  User.findAll({
    include: zoneInclude,
    order: [['fullName', 'ASC']],
  });

/**
 * Crea e inserta un nuevo registro de usuario en la base de datos.
 * @param {Object} data - Datos del usuario a crear.
 * @param {Object} [options] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<User>} Instancia creada.
 */
export const create = (data, options = {}) => User.create(data, options);

/**
 * Guarda los cambios pendientes de una instancia de usuario en la base de datos.
 * @param {User} user - Instancia de Sequelize a persistir.
 * @param {Object} [options] - Opciones de guardado (ej. campos a actualizar).
 * @returns {Promise<User>} Instancia guardada.
 */
export const save = (user, options = {}) => user.save(options);

/**
 * Elimina físicamente el registro de un usuario de la base de datos.
 * @param {User} user - Instancia del usuario a eliminar.
 * @returns {Promise<void>}
 */
export const destroy = (user) => user.destroy();

/**
 * Actualiza directamente el campo de imagen de perfil de un usuario específico.
 * @param {string} idUser - Identificador del usuario.
 * @param {string|null} profileImage - Imagen en formato Data URL o null para borrarla.
 * @returns {Promise<[number]>} Número de filas afectadas.
 */
export const updateProfileImage = (idUser, profileImage) =>
  User.update({ profileImage }, { where: { idUser } });

/**
 * Busca las localidades existentes que coincidan con la lista de IDs proporcionada.
 * @param {Array<number|string>} ids - Lista de IDs de localidades.
 * @returns {Promise<Array<Locality>>} Localidades encontradas.
 */
export const findLocalitiesByIds = (ids) =>
  Locality.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id'] });

/**
 * Reemplaza de forma atómica todas las localidades asignadas a la zona de un usuario dentro de una transacción.
 * @param {User} user - Instancia del usuario.
 * @param {Array<Locality>} localities - Colección de instancias de localidades a asociar.
 * @returns {Promise<void>}
 */
export const replaceUserZone = (user, localities) =>
  sequelize.transaction(async (transaction) => {
    await user.setZone(localities, { transaction });
  });

/**
 * Cuenta cuántos usuarios existen cuyos IDs se encuentren en el conjunto especificado.
 * @param {Array<string>} ids - Lista de IDs de usuarios.
 * @param {Object} [transaction] - Transacción de Sequelize opcional.
 * @returns {Promise<number>} Cantidad de usuarios encontrados.
 */
export const countByIds = (ids, transaction) =>
  User.count({ where: { idUser: { [Op.in]: ids } }, transaction });

// Zona del vendedor (tabla intermedia user_localities).
/**
 * Obtiene los identificadores de localidades asignadas a un vendedor desde la tabla intermedia `user_localities`.
 * @param {string} userId - Identificador del usuario vendedor.
 * @returns {Promise<Array<number>>} Lista de IDs de localidades asignadas.
 */
export const findZoneLocalityIds = async (userId) => {
  const rows = await UserLocality.findAll({ where: { userId }, attributes: ['localityId'] });
  return rows.map((z) => z.localityId);
};

/**
 * Comprueba si una localidad específica se encuentra dentro de la zona comercial asignada a un vendedor.
 * @param {string} userId - Identificador del vendedor.
 * @param {number|string} localityId - Identificador de la localidad a verificar.
 * @returns {Promise<boolean>} True si la localidad pertenece a la zona del usuario.
 */
export const hasLocalityInZone = async (userId, localityId) =>
  Boolean(await UserLocality.findOne({ where: { userId, localityId } }));
