/**
 * Servicio del módulo Dashboard.
 * 
 * Contiene la lógica de negocio para recopilar, calcular y formatear las
 * métricas principales del sistema (KPIs, embudo comercial, ventas históricas
 * y datos consolidados) destinadas al panel de control de administración.
 */

// Importación de estados válidos de oportunidades comerciales
import { OPPORTUNITY_STATUSES } from '../opportunity/opportunity.entity.js';
// Repositorio de consultas agregadas del dashboard
import * as dashboardRepository from './dashboard.repository.js';
// Serializadores para dar formato uniforme a entidades relacionadas
import { serializeOpportunity } from '../opportunity/opportunity.service.js';
import { serializeActivity } from '../activity/activity.service.js';
import { serializeCompany } from '../company/company.service.js';
import { serializeObjective } from '../objective/objective.service.js';

/**
 * Nombres de los meses del año en español.
 * Se utilizan para etiquetar de forma legible las métricas de ventas mensuales.
 */
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/**
 * Tablero general de la administración.
 * 
 * Obtiene métricas agregadas y datos consolidados de clientes, ventas,
 * actividades, objetivos y satisfacción correspondientes a los últimos 12 meses.
 * 
 * @returns {Promise<Object>} Datos estructurados con KPIs, embudo de ventas y listados serializados.
 */
export const getGeneralDashboard = async () => {
  // Cálculo de la fecha de inicio para la ventana temporal de los últimos 12 meses
  // Se retroceden 11 meses a partir del mes actual, fijando el primer día a las 03:00 UTC
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setUTCMonth(twelveMonthsAgo.getUTCMonth() - 11, 1);
  twelveMonthsAgo.setUTCHours(3, 0, 0, 0);

  // Consulta concurrente de todas las fuentes de datos necesarias desde la base de datos
  const {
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
  } = await dashboardRepository.fetchDashboardData(twelveMonthsAgo);

  // Mapeo asociativo rápido (id de línea -> cantidad) para asignar interacciones por línea de producto
  const oppsByLine = Object.fromEntries(byLine.map((r) => [r.productLine, r.n]));

  // Construcción de los datos del embudo de ventas respetando todos los estados posibles definidos
  const funnel = OPPORTUNITY_STATUSES.map((status) => {
    const r = byStatus.find((x) => x.status === status);
    return { status, quantity: Number(r?.quantity || 0), volume: Number(r?.volume || 0) };
  });

  return {
    // Métricas estructuradas y KPIs principales
    data: {
      kpis: {
        // Total de empresas clientes registradas
        companies: companies.length,
        // Oportunidades activas en etapas tempranas de negociación
        openOpportunities: funnel.filter((e) => ['Prospecto', 'Contactado', 'Cotizado'].includes(e.status)).reduce((a, e) => a + e.quantity, 0),
        // Cantidad de órdenes de servicio completadas en los últimos 12 meses
        completedOrders12m: orders,
        // Promedio general de satisfacción al cliente (redondeado a 1 decimal) o null si no hay datos
        averageSatisfaction: satisfaction?.n ? Math.round(Number(satisfaction.average) * 10) / 10 : null,
        // Cantidad de tareas y actividades pendientes
        pendingTasks,
      },
      // Desglose del embudo de ventas (cantidad y volumen monetario por estado)
      funnel,
      // Evolución de ventas y cantidad de actividades por mes
      salesByMonth: monthlySales.map((v) => ({ month: v.month, total: Number(v.total || 0), activities: Number(v.activities) })),
    },
    // compatibilidad con la pantalla actual del tablero
    // Listado de clientes transformados con su serializador
    clients: companies.map(serializeCompany),
    // Listado de oportunidades transformadas con su serializador
    opportunities: opportunities.map(serializeOpportunity),
    // Listado de actividades registradas transformadas con su serializador
    activities: activities.map(serializeActivity),
    // Listado simplificado de vendedores habilitados
    sellers: sellers.map((u) => ({ idUser: u.idUser, fullName: u.fullName, email: u.email, accountStatus: u.accountStatus, role: 'vendedor' })),
    // Objetivos comerciales sin calcular el progreso detallado (carga liviana)
    objectives: await Promise.all(objectives.map((o) => serializeObjective(o, { withProgress: false }))),
    // Historial de ventas mensuales con nombre de mes en español
    monthlySales: monthlySales.map((v) => ({ month: MONTHS[Number(v.month.slice(5, 7)) - 1], period: v.month, sales: Number(v.total || 0) })),
    // Líneas de producto con conteo de oportunidades/interacciones vinculadas
    productLines: productLines.map((l) => ({ id: l.id, productLine: l.name, lineName: l.name, interactions: Number(oppsByLine[l.id] || 0) })),
  };
};
