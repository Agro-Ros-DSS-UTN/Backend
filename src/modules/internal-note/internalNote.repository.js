/**
 * Repositorio de Notas Internas (InternalNote).
 * 
 * Este módulo gestiona el acceso a datos y las operaciones directas
 * con la base de datos para la entidad InternalNote utilizando Sequelize.
 * Permite consultar, crear, actualizar y eliminar notas internas,
 * así como incluir la relación con el usuario autor de la nota.
 */

import { InternalNote, User } from '../../shared/models/index.js';

/**
 * Configuración reutilizable para incluir los datos básicos del usuario autor.
 * Trae únicamente el identificador y el nombre completo del autor.
 */
const includeAuthor = [{ model: User, as: 'author', attributes: ['idUser', 'fullName'] }];

/**
 * Obtiene todas las notas internas, con opción de filtrar por estado.
 * Las notas se retornan ordenadas por fecha de creación descendente (las más recientes primero)
 * e incluyen la información del autor asociado.
 * 
 * @param {Object} filters - Filtros de búsqueda.
 * @param {string} [filters.status] - Estado de la nota para filtrar (ej. 'pending', 'resolved').
 * @returns {Promise<Array>} Lista de instancias de InternalNote encontradas.
 */
export const findAll = ({ status }) => {
  const where = {};
  // Si se especificó un estado, se agrega a las condiciones de búsqueda
  if (status) where.status = status;
  return InternalNote.findAll({
    where,
    include: includeAuthor,
    order: [['createdAt', 'DESC']],
  });
};

/**
 * Busca una nota interna por su clave primaria (ID).
 * 
 * @param {number|string} id - Identificador de la nota interna.
 * @returns {Promise<Object|null>} Instancia de la nota o null si no existe.
 */
export const findById = (id) =>
  InternalNote.findByPk(id);

/**
 * Busca una nota interna por su clave primaria (ID), incluyendo
 * los datos del autor asociado (User).
 * 
 * @param {number|string} id - Identificador de la nota interna.
 * @returns {Promise<Object|null>} Instancia de la nota con su autor o null si no existe.
 */
export const findByIdWithAuthor = (id) =>
  InternalNote.findByPk(id, { include: includeAuthor });

/**
 * Crea y persiste un nuevo registro de nota interna en la base de datos.
 * 
 * @param {Object} data - Datos de la nota a crear (description, category, userId, etc.).
 * @returns {Promise<Object>} Instancia de la nota recién creada.
 */
export const create = (data) =>
  InternalNote.create(data);

/**
 * Actualiza los campos de una instancia existente de nota interna.
 * 
 * @param {Object} note - Instancia de Sequelize de la nota a actualizar.
 * @param {Object} data - Objeto con los campos y nuevos valores a modificar.
 * @returns {Promise<Object>} Instancia de la nota con los cambios aplicados.
 */
export const update = (note, data) =>
  note.update(data);

/**
 * Elimina físicamente una instancia de nota interna de la base de datos.
 * 
 * @param {Object} note - Instancia de Sequelize de la nota a eliminar.
 * @returns {Promise<void>} Promesa que se resuelve al completar la eliminación.
 */
export const destroy = (note) =>
  note.destroy();
