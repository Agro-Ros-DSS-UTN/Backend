/**
 * @file province.service.js
 * @description Capa de lógica de negocio para la gestión de provincias.
 * Proporciona métodos para consultar provincias y verificar su existencia
 * en la base de datos a través del repositorio de provincias.
 */

import * as provinceRepository from './province.repository.js';

/**
 * Obtiene la lista completa de todas las provincias ordenadas alfabéticamente.
 * 
 * @returns {Promise<Array>} Lista de registros de provincias.
 */
export const listProvinces = async () => provinceRepository.findAll();

/**
 * Verifica si una provincia existe en la base de datos a partir de su ID.
 * 
 * @param {number|string} id - Identificador de la provincia a comprobar.
 * @returns {Promise<boolean>} True si la provincia existe, false en caso contrario.
 */
export const provinceExists = async (id) => Boolean(await provinceRepository.findById(id));

