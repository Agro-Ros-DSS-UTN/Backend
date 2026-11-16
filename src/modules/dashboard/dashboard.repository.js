/**
 * Módulo: Dashboard - Repositorio
 * Descripción: Capa de persistencia y consultas agregadas para el tablero general de administración.
 * Ejecuta en paralelo múltiples consultas a la base de datos (empresas, oportunidades, actividades,
 * ventas mensuales, KPIs de servicio y tareas) mediante Sequelize y SQL crudo para alimentar las métricas.
 */

import { Op, fn, col, literal, QueryTypes } from 'sequelize';
import {
  sequelize, Company, Opportunity, Activity, User, ProductLine, Objective, ServiceOrder, ServiceEvaluation, Task, Locality, Province,
} from '../../shared/models/index.js';
import { includeOpportunity } from '../opportunity/opportunity.repository.js';

/**
 * Recupera de forma concurrente todas las colecciones de datos e indicadores necesarios
 * para construir las estadísticas y gráficos del panel administrativo.
 * 
 * @param {Date} twelveMonthsAgo - Fecha de corte que representa el inicio del período de análisis (hace 12 meses).
 * @returns {Promise<Object>} Objeto consolidado con los resultados de las 12 consultas en paralelo.
 */
export const fetchDashboardData = async (twelveMonthsAgo) => {
  // Ejecuta concurrentemente todas las consultas independientes a la base de datos para optimizar tiempos de respuesta
  const [
    companies,
    opportunities,
    activities,
    sellers,
    productLines,
    objectives,
    monthlySales,
    byStatus,
    orders,
    satisfaction,
    pendingTasks,
    byLine,
  ] = await Promise.all([
    // 1. Obtiene empresas/clientes con sus atributos principales y su localidad relacionada
    Company.findAll({
      attributes: ['id', 'legalName', 'tradeName', 'companyType', 'level', 'localityId', 'createdById', 'parentCompanyId'],
      include: [{ model: Locality, as: 'locality', attributes: ['id', 'name'] }],
      order: [['legalName', 'ASC']],
    }),

    // 2. Obtiene las oportunidades comerciales más recientes (límite 200) incluyendo sus entidades asociadas
    Opportunity.findAll({ include: includeOpportunity, order: [['id', 'DESC']], limit: 200 }),

    // 3. Obtiene las últimas 100 actividades comerciales con su oportunidad, empresa cliente (incluso borradas con paranoid: false) y autor
    Activity.findAll({
      include: [
        {
          model: Opportunity,
          as: 'opportunity',
          attributes: ['id', 'title', 'status', 'companyId'],
          paranoid: false,
          include: [{ model: Company, as: 'company', attributes: ['id', 'legalName'], paranoid: false }],
        },
        { model: User, as: 'author', attributes: ['idUser', 'fullName'] },
      ],
      order: [['occurredAt', 'DESC']],
      limit: 100,
    }),

    // 4. Lista todos los usuarios con rol 'vendedor', ordenados alfabéticamente por nombre completo
    User.findAll({ where: { role: 'vendedor' }, order: [['fullName', 'ASC']] }),

    // 5. Lista todas las líneas de productos disponibles ordenadas por nombre
    ProductLine.findAll({ order: [['name', 'ASC']] }),

    // 6. Obtiene los objetivos comerciales activos o recientes (fecha de fin en los últimos 30 días o a futuro), junto con el vendedor y empresas asignadas
    Objective.findAll({
      where: { endDate: { [Op.gte]: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10) } },
      include: [
        { model: User, as: 'seller', attributes: ['idUser', 'fullName', 'role'] },
        { model: Company, as: 'companies', attributes: ['id', 'legalName'], through: { attributes: [] } },
      ],
    }),

    // 7. Agrupa las ventas y el volumen de actividades por mes para los últimos 12 meses, convirtiendo la zona horaria a Argentina (-03:00)
    Activity.findAll({
      attributes: [
        [fn('DATE_FORMAT', literal("CONVERT_TZ(occurred_at, '+00:00', '-03:00')"), '%Y-%m'), 'month'],
        [fn('SUM', col('sale_amount')), 'total'],
        [fn('COUNT', col('id')), 'activities'],
      ],
      where: { occurredAt: { [Op.gte]: twelveMonthsAgo } },
      group: [literal('month')],
      order: [[literal('month'), 'ASC']],
      raw: true,
    }),

    // 8. Calcula la cantidad de oportunidades y el volumen potencial acumulado agrupados por estado del embudo comercial (funnel)
    Opportunity.findAll({
      attributes: ['status', [fn('COUNT', col('id')), 'quantity'], [fn('SUM', col('potential_volume')), 'volume']],
      group: ['status'],
      raw: true,
    }),

    // 9. Cuenta la cantidad total de órdenes de servicio con estado 'Completada' finalizadas en los últimos 12 meses
    ServiceOrder.count({
      where: { status: 'Completada', completedDate: { [Op.gte]: twelveMonthsAgo.toISOString().slice(0, 10) } },
    }),

    // 10. Calcula el promedio general de satisfacción al cliente y el número de evaluaciones registradas
    ServiceEvaluation.findOne({
      attributes: [[fn('AVG', col('customer_satisfaction')), 'average'], [fn('COUNT', col('customer_satisfaction')), 'n']],
      raw: true,
    }),

    // 11. Cuenta la cantidad total de tareas operativas que permanecen en estado 'Pendiente'
    Task.count({ where: { status: 'Pendiente' } }),

    // 12. Consulta SQL pura que contabiliza la cantidad de oportunidades únicas que involucran ítems de cada línea de producto
    sequelize.query(
      `SELECT i.product_line_id AS productLine, COUNT(DISTINCT oi.opportunity_id) AS n
         FROM opportunity_items oi JOIN catalog_items i ON i.id = oi.item_id
        WHERE i.product_line_id IS NOT NULL GROUP BY i.product_line_id`,
      { type: QueryTypes.SELECT }
    ),
  ]);

  // Devuelve los resultados de todas las consultas agregadas para ser consumidos por el servicio
  return {
    companies,
    opportunities,
    activities,
    sellers,
    productLines,
    objectives,
    monthlySales,
    byStatus,
    orders,
    satisfaction,
    pendingTasks,
    byLine,
  };
};
