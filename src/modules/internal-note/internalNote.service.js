/**
 * Servicio de Notas Internas (InternalNote).
 * 
 * Este módulo contiene la lógica de negocio, validaciones y transformaciones
 * para las notas internas del sistema. Se encarga de aplicar reglas sobre
 * categorías, estados válidos, longitudes de texto y asegurar que las respuestas
 * incluyan los datos del autor de forma estandarizada.
 */

import { INTERNAL_NOTE_CATEGORIES, INTERNAL_NOTE_STATUSES } from './internalNote.entity.js';
import * as internalNoteRepository from './internalNote.repository.js';
import { badRequest, notFound } from '../../shared/utils/http.js';
import { text, oneOf } from '../../shared/utils/validation.js';

/**
 * Transforma y normaliza una nota interna para su consumo en la API.
 * Convierte el modelo de Sequelize a un objeto JavaScript simple y le agrega:
 * - authorName: Nombre completo del usuario autor (o null).
 * - idUser: Identificador del usuario creador (mapeado desde userId).
 * 
 * @param {Object} n - Instancia de la nota interna o un objeto plano.
 * @returns {Object|null} Objeto normalizado de la nota o null si no se proporcionó una nota.
 */
export const serializeInternalNote = (n) => {
  if (!n) return null;
  // Se obtiene el objeto plano en caso de ser una instancia de Sequelize
  const j = typeof n.toJSON === 'function' ? n.toJSON() : n;
  return { ...j, authorName: j.author?.fullName ?? null, idUser: j.userId };
};

// Notas internas de la administración (pedidos, despachos). Solo rol admin.
/**
 * Lista las notas internas registradas en el sistema.
 * Permite filtrar por estado si se especifica en los parámetros de consulta.
 * 
 * @param {Object} [query={}] - Parámetros de consulta (query string).
 * @param {string} [query.status] - Estado por el cual filtrar (validado contra INTERNAL_NOTE_STATUSES).
 * @returns {Promise<Array>} Lista de notas internas serializadas.
 */
export const listInternalNotes = async (query = {}) => {
  // Validación de que el estado pertenezca a la lista de estados válidos permitidos
  const status = query.status ? oneOf(String(query.status), INTERNAL_NOTE_STATUSES, 'status') : undefined;
  const notes = await internalNoteRepository.findAll({ status });
  return notes.map(serializeInternalNote);
};

/**
 * Crea una nueva nota interna asociada al usuario en sesión.
 * Valida que la descripción no esté vacía ni supere el límite de caracteres,
 * y que la categoría sea una de las permitidas (por defecto 'general').
 * 
 * @param {Object} [body={}] - Datos del cuerpo de la petición.
 * @param {string} body.description - Contenido textual de la nota (máx. 5000 caracteres).
 * @param {string} [body.category='general'] - Categoría de la nota interna.
 * @param {Object} context - Contexto de ejecución con datos de la sesión.
 * @param {number|string} context.currentUserId - ID del usuario autenticado que crea la nota.
 * @returns {Promise<Object>} La nota creada serializada con los datos de su autor.
 */
export const createInternalNote = async (body = {}, { currentUserId }) => {
  // Limpieza y validación de la descripción (máximo 5000 caracteres)
  const description = text(body?.description, 'description', 5000);
  if (!description) throw badRequest('La descripción es obligatoria', { description: 'required' });

  // Validación de la categoría contra la lista permitida
  const category = oneOf(body?.category || 'general', INTERNAL_NOTE_CATEGORIES, 'category');

  // Creación del registro en base de datos
  const n = await internalNoteRepository.create({ description, category, userId: currentUserId });

  // Se recarga la nota con la relación de autor para retornar la información completa
  const full = await internalNoteRepository.findByIdWithAuthor(n.id);
  return serializeInternalNote(full);
};

/**
 * Actualiza los campos permitidos de una nota interna existente.
 * Valida la existencia de la nota y que los campos modificados
 * (descripción, estado o categoría) cumplan las reglas de validación.
 * 
 * @param {number|string} id - Identificador de la nota interna a actualizar.
 * @param {Object} [body={}] - Datos recibidos a modificar.
 * @returns {Promise<Object>} La nota actualizada serializada con su autor.
 */
export const updateInternalNote = async (id, body = {}) => {
  // Verificación de que la nota exista
  const n = await internalNoteRepository.findById(id);
  if (!n) throw notFound('Nota');

  const changes = {};

  // Validación condicional de cada campo si fue provisto en la petición
  if (body?.description !== undefined) changes.description = text(body.description, 'description', 5000);
  if (body?.status !== undefined) changes.status = oneOf(body.status, INTERNAL_NOTE_STATUSES, 'status');
  if (body?.category !== undefined) changes.category = oneOf(body.category, INTERNAL_NOTE_CATEGORIES, 'category');

  // La descripción no puede quedar en blanco tras limpiarla
  if (changes.description === null) throw badRequest('La descripción no puede quedar vacía');

  // Aplicación de los cambios en la base de datos
  await internalNoteRepository.update(n, changes);

  // Se recupera la nota con la relación de autor para la respuesta
  const full = await internalNoteRepository.findByIdWithAuthor(n.id);
  return serializeInternalNote(full);
};

/**
 * Elimina de manera definitiva una nota interna por su identificador.
 * 
 * @param {number|string} id - Identificador de la nota a eliminar.
 * @returns {Promise<Object>} Objeto con mensaje de confirmación de eliminación.
 */
export const removeInternalNote = async (id) => {
  // Verificación de existencia previa a la eliminación
  const n = await internalNoteRepository.findById(id);
  if (!n) throw notFound('Nota');

  // Eliminación física del registro
  await internalNoteRepository.destroy(n);
  return { message: 'Nota eliminada' };
};
