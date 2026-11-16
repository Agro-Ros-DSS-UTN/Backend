/**
 * Módulo: Cultivos (Crops) - Repositorio
 * Descripción: Encapsula el acceso a la base de datos para la entidad Crop a través de Sequelize,
 * proporcionando métodos directos de lectura e inserción para la tabla de cultivos.
 */

import { Crop } from '../../shared/models/index.js';

/**
 * Recupera todos los cultivos almacenados en la base de datos,
 * ordenados alfabéticamente por su nombre de forma ascendente.
 * 
 * @returns {Promise<Array<Crop>>} Lista de instancias del modelo Crop.
 */
export const findAll = () =>
  Crop.findAll({ order: [['name', 'ASC']] });

/**
 * Inserta un nuevo registro de cultivo en la base de datos.
 * 
 * @param {Object} data - Datos del cultivo a persistir ({ name, demandMonths }).
 * @returns {Promise<Crop>} Instancia del cultivo recién creado.
 */
export const create = (data) =>
  Crop.create(data);
