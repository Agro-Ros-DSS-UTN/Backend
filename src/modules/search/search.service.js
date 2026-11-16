/**
 * @file search.service.js
 * @description Servicio de búsqueda global en la base de datos.
 * Ejecuta consultas concurrentes mediante Sequelize sobre múltiples entidades del sistema
 * (Empresas, Contactos, Oportunidades, Tareas y Órdenes de Servicio), sanitizando los términos
 * de búsqueda y normalizando las respuestas para alimentar interfaces de búsqueda rápida o autocompletado.
 */

import { Op } from 'sequelize';
import {
  Company, Contact, Opportunity, Task, ServiceOrder, Locality,
} from '../../shared/models/index.js';

/**
 * Realiza una búsqueda transversal en varias entidades del CRM / ERP.
 * 
 * @param {string} [query=''] - Término o texto a buscar ingresado por el usuario.
 * @param {Object} [options={}] - Opciones de filtrado y paginación.
 * @param {number|string} [options.limit=5] - Cantidad máxima de resultados por cada categoría (acotado entre 1 y 20).
 * @param {boolean} [options.isSeller=false] - Indica si el usuario actual es vendedor (oculta oportunidades y órdenes no autorizadas).
 * @returns {Promise<{companies: Array, contacts: Array, deals: Array, tasks: Array, orders: Array}>}
 * Resultados agrupados y normalizados con formato homogéneo para la UI.
 */
export const globalSearch = async (query = '', { limit = 5, isSeller = false } = {}) => {
  // Limpieza inicial: elimina espacios en blanco al inicio y al final
  const raw = String(query || '').trim();

  // Validación de longitud mínima: si la búsqueda tiene menos de 2 caracteres, retorna listas vacías
  if (!raw || raw.length < 2) {
    return { contacts: [], companies: [], deals: [], tasks: [], orders: [] };
  }

  // % y _ son comodines de LIKE: se escapan para que "%%" no devuelva todo.
  const q = raw.replace(/[\\%_]/g, (c) => `\\${c}`);

  // Limita la cantidad de resultados por entidad entre 1 y un máximo de 20 (por defecto 5)
  const l = Math.min(20, Math.max(1, parseInt(limit, 10) || 5));

  // Ejecución en paralelo de todas las consultas para optimizar los tiempos de respuesta
  const [companies, contacts, deals, tasks, orders] = await Promise.all([
    // 1. Búsqueda de Empresas (Razón Social, Nombre Fantasía o CUIT)
    Company.findAll({
      where: {
        [Op.or]: [
          { legalName: { [Op.like]: `%${q}%` } },
          { tradeName: { [Op.like]: `%${q}%` } },
          { cuit: { [Op.like]: `%${q}%` } },
        ],
      },
      include: [{ model: Locality, as: 'locality', attributes: ['id', 'name'] }],
      attributes: ['id', 'legalName', 'tradeName', 'cuit', 'level'],
      limit: l,
    }),

    // 2. Búsqueda de Contactos (Nombre Completo, Email o DNI)
    Contact.findAll({
      where: {
        [Op.or]: [
          { fullName: { [Op.like]: `%${q}%` } },
          { email: { [Op.like]: `%${q}%` } },
          { nationalId: { [Op.like]: `%${q}%` } },
        ],
      },
      attributes: ['id', 'fullName', 'email', 'nationalId'],
      limit: l,
    }),

    // 3. Búsqueda de Oportunidades comerciales / Deals (Título)
    // Si el usuario es vendedor, se restringe devolviendo arreglo vacío
    isSeller ? Promise.resolve([]) : Opportunity.findAll({
      where: {
        title: { [Op.like]: `%${q}%` },
      },
      include: [{ model: Company, as: 'company', attributes: ['id', 'legalName'], paranoid: false }],
      attributes: ['id', 'title', 'status'],
      limit: l,
    }),

    // 4. Búsqueda de Tareas pendientes o asignadas (Título o Descripción)
    Task.findAll({
      where: {
        [Op.or]: [
          { title: { [Op.like]: `%${q}%` } },
          { description: { [Op.like]: `%${q}%` } },
        ],
      },
      attributes: ['id', 'title', 'description', 'status'],
      limit: l,
    }),

    // 5. Búsqueda de Órdenes de Servicio (Número de Orden o Nombre del Cliente)
    // Si el usuario es vendedor, también se restringe
    isSeller ? Promise.resolve([]) : ServiceOrder.findAll({
      where: {
        [Op.or]: [
          { orderNumber: { [Op.like]: `%${q}%` } },
          { customerName: { [Op.like]: `%${q}%` } },
        ],
      },
      attributes: ['id', 'orderNumber', 'customerName', 'plantName', 'status'],
      limit: l,
    }),
  ]);

  // Transformación y normalización de los registros obtenidos a una estructura estándar para el frontend
  return {
    // Mapeo de Empresas
    companies: companies.map((c) => ({
      id: c.id,
      title: c.legalName || c.tradeName || 'Empresa',
      subtitle: [c.locality?.name, c.cuit].filter(Boolean).join(' · '),
      companyLevel: c.level,
    })),

    // Mapeo de Contactos
    contacts: contacts.map((c) => ({
      id: c.id,
      title: c.fullName || 'Contacto',
      subtitle: c.email || c.nationalId || '',
    })),

    // Mapeo de Oportunidades
    deals: deals.map((o) => ({
      id: o.id,
      title: o.title || 'Oportunidad',
      subtitle: [o.company?.legalName, o.status].filter(Boolean).join(' · '),
    })),

    // Mapeo de Tareas
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title || t.description || 'Tarea',
      subtitle: t.status,
    })),

    // Mapeo de Órdenes de Servicio
    orders: orders.map((o) => ({
      id: o.id,
      title: o.orderNumber || 'Orden de Servicio',
      subtitle: [o.customerName, o.plantName].filter(Boolean).join(' · '),
    })),
  };
};
