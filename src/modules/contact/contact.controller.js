/**
 * Controlador HTTP para el módulo de Contactos (Contact).
 *
 * Expone los endpoints de la API REST para la gestión de personas de contacto en empresas.
 * Maneja el flujo de peticiones y respuestas HTTP, invocando al servicio correspondiente
 * y extrayendo los datos de autenticación del usuario (ID y permisos de administrador).
 */

import { asyncHandler } from '../../shared/utils/http.js';
import { isAdmin } from '../../shared/middlewares/auth.middleware.js';
import * as contactService from './contact.service.js';

// Re-exporta la función de serialización para su consumo por otros módulos (ej. módulo de empresas)
export { serializeContact } from './contact.service.js';

/**
 * Obtiene la lista de contactos aplicando los filtros recibidos en los query params (empresa, búsqueda de texto, paginación).
 * @route GET /contacts
 */
export const list = asyncHandler(async (req, res) => {
  // Invoca el servicio enviando los parámetros de búsqueda y si el usuario es administrador
  const data = await contactService.listContacts(req.query, { admin: isAdmin(req) });
  res.json({ data });
});

/**
 * Obtiene el detalle de un contacto específico a partir de su ID o número de documento (DNI).
 * @route GET /contacts/:id
 */
export const get = asyncHandler(async (req, res) => {
  const data = await contactService.getContact(req.params.id);
  res.json({ data });
});

/**
 * Crea un nuevo contacto en el sistema.
 * Pasa al servicio los datos del cuerpo de la petición y los datos del usuario en sesión.
 * @route POST /contacts
 */
export const create = asyncHandler(async (req, res) => {
  const data = await contactService.createContact(req.body, {
    admin: isAdmin(req),
    currentUserId: req.user?.idUser || req.user?.id,
  });
  res.status(201).json({ message: 'Contacto creado', data });
});

/**
 * Actualiza los datos de un contacto existente y sus números de teléfono asociados.
 * @route PUT /contacts/:id
 */
export const update = asyncHandler(async (req, res) => {
  const data = await contactService.updateContact(req.params.id, req.body, {
    admin: isAdmin(req),
    currentUserId: req.user?.idUser || req.user?.id,
  });
  res.json({ message: 'Contacto actualizado', data });
});

/**
 * Realiza la baja lógica (soft delete) de un contacto.
 * @route DELETE /contacts/:id
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await contactService.removeContact(req.params.id);
  res.json(result);
});

/**
 * Restaura un contacto previamente dado de baja lógica.
 * @route POST /contacts/:id/restore
 */
export const restore = asyncHandler(async (req, res) => {
  const data = await contactService.restoreContact(req.params.id);
  res.json({ message: 'Contacto restaurado', data });
});
