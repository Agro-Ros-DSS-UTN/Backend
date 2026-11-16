/**
 * Controlador del módulo Notas Internas (Internal Note).
 * 
 * Gestiona el ciclo de peticiones y respuestas HTTP para la administración
 * de notas internas del sistema (comunicación interna entre usuarios sobre pedidos,
 * despachos o avisos generales). Vincula las notas creadas al usuario autenticado.
 */

// Utilidades para manejo seguro de funciones asíncronas y extracción de parámetros ID
import { asyncHandler, idParam } from '../../shared/utils/http.js';
// Servicio de negocio para notas internas
import * as internalNoteService from './internalNote.service.js';

/**
 * Obtiene el listado de notas internas según los filtros provistos en la URL.
 * 
 * Ruta: GET /internal-notes
 * Query params opcionales: ?category=pedido&status=abierta
 * Respuesta: 200 OK con el listado en la propiedad `data`
 */
export const list = asyncHandler(async (req, res) => {
  // Consulta las notas aplicando los filtros de búsqueda recibidos
  const data = await internalNoteService.listInternalNotes(req.query);
  res.json({ data });
});

/**
 * Registra una nueva nota interna asociada al usuario que inició sesión.
 * 
 * Ruta: POST /internal-notes
 * Body: { category, description, status }
 * Contexto: req.user.idUser (identificador del autor)
 * Respuesta: 201 Created con mensaje de éxito y la nota creada en `data`
 */
export const create = asyncHandler(async (req, res) => {
  // Envía el cuerpo de la petición y el ID del usuario en sesión para establecer la autoría
  const data = await internalNoteService.createInternalNote(req.body, {
    currentUserId: req.user.idUser,
  });
  res.status(201).json({ message: 'Nota creada', data });
});

/**
 * Actualiza una nota interna existente (ej. marcar como resuelta o editar su contenido).
 * 
 * Ruta: PUT /internal-notes/:id
 * Body: { category, description, status }
 * Respuesta: 200 OK con mensaje de éxito y los datos actualizados
 */
export const update = asyncHandler(async (req, res) => {
  // Extrae el ID de la URL y aplica los cambios recibidos
  const data = await internalNoteService.updateInternalNote(idParam(req), req.body);
  res.json({ message: 'Nota actualizada', data });
});

/**
 * Elimina una nota interna por su identificador.
 * 
 * Ruta: DELETE /internal-notes/:id
 * Respuesta: 200 OK con el mensaje de confirmación
 */
export const remove = asyncHandler(async (req, res) => {
  // Delega la eliminación al servicio pasando el ID de la nota
  const result = await internalNoteService.removeInternalNote(idParam(req));
  res.json(result);
});
