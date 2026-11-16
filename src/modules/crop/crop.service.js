/**
 * Módulo: Cultivos (Crops) - Servicio de Negocio
 * Descripción: Implementa la lógica de negocio para la gestión de cultivos,
 * encargándose de la validación, normalización de datos y comunicación con el repositorio.
 */

import * as cropRepository from './crop.repository.js';
import { required, text } from '../../shared/utils/validation.js';

/**
 * Obtiene la lista completa de cultivos registrados en el sistema.
 * 
 * @returns {Promise<Array<Object>>} Colección de cultivos ordenados por nombre.
 */
export const listCrops = async () => cropRepository.findAll();

/**
 * Valida y procesa la creación de un nuevo cultivo.
 * 
 * @param {Object} body - Objeto con los datos enviados en la petición.
 * @param {string} body.name - Nombre del cultivo (requerido, máx. 100 caracteres).
 * @param {string} [body.demandMonths] - Meses o temporada de demanda (opcional, máx. 40 caracteres).
 * @returns {Promise<Object>} El cultivo creado y persistido en la base de datos.
 * @throws {ValidationError} Si el nombre no cumple las reglas de validación o no fue provisto.
 */
export const createCrop = async (body = {}) => {
  // Sanea y valida que el campo 'name' sea texto de hasta 100 caracteres
  const name = text(body?.name, 'name', 100);

  // Valida que el campo 'name' sea obligatorio y no se encuentre vacío
  required({ name }, ['name']);

  // Persiste el nuevo cultivo con el nombre validado y el texto saneado de demandMonths (hasta 40 caracteres)
  return cropRepository.create({ name, demandMonths: text(body?.demandMonths, 'demandMonths', 40) });
};
