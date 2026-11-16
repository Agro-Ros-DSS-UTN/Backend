/**
 * Módulo: Dashboard - Controlador
 * Descripción: Maneja las peticiones HTTP destinadas a la visualización del tablero
 * o panel de control general (administración), devolviendo estadísticas, KPIs y métricas consolidadas.
 */

import { asyncHandler } from '../../shared/utils/http.js';
import * as dashboardService from './dashboard.service.js';

/**
 * Procesa la solicitud para obtener los datos consolidados del tablero general.
 * Incluye KPIs de clientes, embudo de ventas, facturación mensual, órdenes completadas y tareas pendientes.
 * 
 * @route GET /dashboard
 * @param {import('express').Request} req - Objeto de solicitud de Express.
 * @param {import('express').Response} res - Objeto de respuesta de Express.
 * @returns {Promise<void>} Responde con un JSON conteniendo los datos analíticos del panel administrativo.
 */
export const general = asyncHandler(async (req, res) => {
  // Invoca al servicio que consolida todas las métricas del tablero
  const result = await dashboardService.getGeneralDashboard();

  // Envía el resultado estructurado al cliente en formato JSON
  res.json(result);
});
