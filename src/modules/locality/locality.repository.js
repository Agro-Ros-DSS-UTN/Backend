/**
 * Repositorio de Localidades (Locality).
 * 
 * Este módulo centraliza las consultas y operaciones con la base de datos
 * para el modelo Locality y sus relaciones (Province, Company).
 * Implementa búsquedas flexibles por nombre y código postal, obtención por ID,
 * inserción, actualización, eliminación y comprobaciones de integridad referencial.
 */

import { Op } from 'sequelize';
import { Province, Locality, Company } from '../../shared/models/index.js';

/**
 * Busca y retorna localidades aplicando filtros opcionales de texto y provincia.
 * Permite buscar por coincidencia parcial en el nombre o coincidencia de prefijo en el código postal.
 * Los resultados incluyen la provincia vinculada, se ordenan alfabéticamente por nombre
 * y se restringen según el límite indicado.
 * 
 * @param {Object} filters - Filtros de consulta.
 * @param {string} [filters.q] - Término de búsqueda para nombre o código postal.
 * @param {number} [filters.provinceId] - Identificador de provincia para acotar la búsqueda.
 * @param {number} [filters.limit] - Cantidad máxima de registros a retornar.
 * @returns {Promise<Array>} Lista de instancias de Locality.
 */
export const findAll = ({ q, provinceId, limit }) => {
  const where = {};

  // Si se envió un término de búsqueda, busca por nombre (coincidencia parcial) o código postal (prefijo)
  if (q) {
    where[Op.or] = [
      { name: { [Op.like]: `%${q}%` } },
      { postalCode: { [Op.like]: `${q}%` } },
    ];
  }

  // Filtrado opcional por provincia
  if (provinceId) where.provinceId = provinceId;

  return Locality.findAll({
    where,
    include: [{ model: Province, as: 'province' }],
    order: [['name', 'ASC']],
    limit,
  });
};

/**
 * Busca una localidad por su clave primaria (ID).
 * Permite pasar opciones adicionales de Sequelize (como transacciones o bloqueos de lectura).
 * 
 * @param {string} id - Identificador de la localidad.
 * @param {Object} [options={}] - Opciones adicionales para findByPk (ej: { transaction }).
 * @returns {Promise<Object|null>} Instancia de la localidad o null si no fue encontrada.
 */
export const findById = (id, options = {}) =>
  Locality.findByPk(id, options);

/**
 * Busca una localidad por su clave primaria (ID), incluyendo la relación
 * con la provincia a la que pertenece.
 * 
 * @param {string} id - Identificador de la localidad.
 * @returns {Promise<Object|null>} Instancia de la localidad con datos de provincia o null.
 */
export const findByIdWithProvince = (id) =>
  Locality.findByPk(id, { include: [{ model: Province, as: 'province' }] });

/**
 * Busca un único registro de localidad que coincida con la condición especificada.
 * Acepta opciones adicionales de Sequelize (por ejemplo, contexto de transacción).
 * 
 * @param {Object} where - Condiciones de filtrado.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize.
 * @returns {Promise<Object|null>} Instancia encontrada o null.
 */
export const findOne = (where, options = {}) =>
  Locality.findOne({ where, ...options });

/**
 * Crea e inserta un nuevo registro de localidad en la base de datos.
 * 
 * @param {Object} data - Datos de la localidad (id, name, postalCode, etc.).
 * @param {Object} [options={}] - Opciones adicionales (ej: { transaction }).
 * @returns {Promise<Object>} Instancia de la localidad creada.
 */
export const create = (data, options = {}) =>
  Locality.create(data, options);

/**
 * Actualiza los campos de una instancia existente de localidad.
 * 
 * @param {Object} locality - Instancia de Sequelize de la localidad a actualizar.
 * @param {Object} data - Datos con las modificaciones a guardar.
 * @returns {Promise<Object>} Instancia de la localidad con los datos actualizados.
 */
export const update = (locality, data) =>
  locality.update(data);

/**
 * Elimina físicamente una instancia de localidad de la base de datos.
 * 
 * @param {Object} locality - Instancia de Sequelize de la localidad a eliminar.
 * @returns {Promise<void>} Promesa que se resuelve al completar la eliminación.
 */
export const destroy = (locality) =>
  locality.destroy();

/**
 * Cuenta la cantidad de empresas asociadas a una localidad específica.
 * Incluye registros eliminados mediante soft-delete (paranoid: false)
 * para garantizar la integridad referencial antes de una eliminación.
 * 
 * @param {string} localityId - Identificador de la localidad a consultar.
 * @returns {Promise<number>} Cantidad de empresas vinculadas a la localidad.
 */
export const countCompanies = (localityId) =>
  Company.count({ where: { localityId }, paranoid: false });
