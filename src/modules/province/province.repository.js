/**
 * @file province.repository.js
 * @description Repositorio de acceso a datos para las provincias.
 * Se encarga de interactuar directamente con la base de datos a través
 * del modelo Sequelize Province para realizar consultas de provincias.
 */

import { Province } from '../../shared/models/index.js';

/**
 * Obtiene todas las provincias registradas en el sistema ordenadas alfabéticamente por nombre.
 * 
 * @returns {Promise<Array<Province>>} Lista de modelos de provincias ordenadas ascendentemente.
 */
export const findAll = () =>
  // Consulta todas las provincias en la tabla 'provinces' ordenándolas por el campo 'name' de forma ascendente
  Province.findAll({ order: [['name', 'ASC']] });

/**
 * Busca una provincia específica por su clave primaria (ID).
 * 
 * @param {number|string} id - Identificador único de la provincia.
 * @returns {Promise<Province|null>} Instancia de la provincia encontrada o null si no existe.
 */
export const findById = (id) =>
  // Realiza la búsqueda directa por clave primaria (Primary Key)
  Province.findByPk(id);

