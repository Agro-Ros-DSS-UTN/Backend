/**
 * @file serviceOrder.controller.js
 * @description Controlador para el módulo de Órdenes de Servicio (Service Orders).
 * Gestiona las solicitudes HTTP del ciclo de vida completo de las órdenes de trabajo y control de plagas:
 * listado filtrado, consulta detallada, creación, modificación, guardado de evaluaciones de eficacia,
 * eliminación lógica (soft delete) y restauración.
 */

import { asyncHandler, idParam } from '../../shared/utils/http.js';
import * as serviceOrderService from './serviceOrder.service.js';

// Reexporta la función de serialización para compatibilidad con otros módulos o rutas
export { serializeServiceOrder } from './serviceOrder.service.js';

/**
 * Obtiene el listado de órdenes de servicio según los filtros pasados por query params.
 * 
 * @route GET /api/service-orders
 * @param {import('express').Request} req - Petición con posibles filtros (estado, fechas, cliente, etc.) en `req.query`.
 * @param {import('express').Response} res - Respuesta con arreglo de órdenes en `data`.
 */
export const list = asyncHandler(async (req, res) => {
  const data = await serviceOrderService.listServiceOrders(req.query);
  res.json({ data });
});

/**
 * Obtiene el detalle completo de una orden de servicio específica por su ID.
 * 
 * @route GET /api/service-orders/:id
 * @param {import('express').Request} req - Petición con el ID de la orden en `req.params.id`.
 * @param {import('express').Response} res - Respuesta con los datos completos de la orden y sus detalles asociados.
 */
export const get = asyncHandler(async (req, res) => {
  const data = await serviceOrderService.getServiceOrder(idParam(req));
  res.json({ data });
});

/**
 * Crea una nueva orden de servicio junto con sus productos y detalles aplicados.
 * Asigna automáticamente el usuario creador a partir del token de autenticación.
 * 
 * @route POST /api/service-orders
 * @param {import('express').Request} req - Petición con los datos de la orden en `req.body`.
 * @param {import('express').Response} res - Respuesta con código 201 y la orden creada.
 */
export const create = asyncHandler(async (req, res) => {
  const data = await serviceOrderService.createServiceOrder(req.body, {
    currentUserId: req.user.idUser,
  });
  res.status(201).json({ message: 'Orden de servicio creada', data });
});

/**
 * Actualiza los datos de cabecera y detalles de una orden de servicio existente.
 * 
 * @route PUT /api/service-orders/:id
 * @param {import('express').Request} req - Petición con el ID en params y los campos a actualizar en `req.body`.
 * @param {import('express').Response} res - Respuesta con mensaje de confirmación y datos actualizados.
 */
export const update = asyncHandler(async (req, res) => {
  const data = await serviceOrderService.updateServiceOrder(idParam(req), req.body);
  res.json({ message: 'Orden de servicio actualizada', data });
});

/**
 * Guarda o actualiza la evaluación posterior de eficacia técnica y conformidad del cliente.
 * 
 * @route POST /api/service-orders/:id/evaluation
 * @param {import('express').Request} req - Petición con el ID de orden en params y datos de evaluación en `req.body`.
 * @param {import('express').Response} res - Respuesta con mensaje y evaluación persistida.
 */
export const saveEvaluation = asyncHandler(async (req, res) => {
  const data = await serviceOrderService.saveServiceOrderEvaluation(idParam(req), req.body);
  res.json({ message: 'Evaluación guardada', data });
});

/**
 * Realiza la baja lógica (soft delete) de una orden de servicio.
 * 
 * @route DELETE /api/service-orders/:id
 * @param {import('express').Request} req - Petición con el ID de la orden a eliminar en params.
 * @param {import('express').Response} res - Respuesta con resultado de la operación.
 */
export const remove = asyncHandler(async (req, res) => {
  const result = await serviceOrderService.removeServiceOrder(idParam(req));
  res.json(result);
});

/**
 * Restaura una orden de servicio que había sido dada de baja lógicamente.
 * 
 * @route POST /api/service-orders/:id/restore
 * @param {import('express').Request} req - Petición con el ID de la orden a restaurar en params.
 * @param {import('express').Response} res - Respuesta con mensaje y la orden recuperada.
 */
export const restore = asyncHandler(async (req, res) => {
  const data = await serviceOrderService.restoreServiceOrder(idParam(req));
  res.json({ message: 'Orden restaurada', data });
});
