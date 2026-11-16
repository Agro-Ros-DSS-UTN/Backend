/**
 * @file pagination.js
 * @description Utilidad para la gestión y aplicación de paginación en consultas de base de datos con Sequelize.
 * 
 * Reglas de diseño y arquitectura:
 *  - Paginación estrictamente OPT-IN: Por defecto, las consultas NO aplican límites arbitrarios a menos
 *    que el cliente o la capa de servicio envíen explícitamente parámetros de paginación (`page` o `limit`).
 *    Esto garantiza que vistas con ordenamiento, filtrado en cliente, jerarquías de empresas o reportes
 *    reciban la totalidad de los datos necesarios sin recortes invisibles.
 *  - Soporte de banderas de desactivación: Permite cancelar explícitamente la paginación mediante banderas
 *    como `paginate: false`, `unlimited: true`, `limit: 'all'`, o `limit: -1`.
 *  - Sanitización de valores:
 *     * La página se fuerza a un valor entero mínimo de 1.
 *     * El límite por página se acota entre 1 y un tope máximo de seguridad de 1000 registros (por defecto 50).
 *     * Se calcula el desplazamiento `offset = (page - 1) * limit`.
 */

/**
 * Helper reutilizable para aplicar paginación en consultas Sequelize.
 * 
 * REGLA DE ARQUITECTURA FUNDAMENTAL:
 * La paginación es estrictamente OPT-IN. Solo se activa si el cliente solicita explícitamente
 * paginar enviando los parámetros 'page' o 'limit'.
 * 
 * Si el cliente no los envía (como ocurre en las páginas que realizan filtrado, ordenamiento,
 * jerarquías y paginación en memoria del navegador), se debe devolver la consulta COMPLETA
 * sin aplicar LIMIT ni OFFSET para evitar recortar la visibilidad de datos.
 * 
 * @param {Object} [queryOptions={}] - Opciones de consulta base de Sequelize (where, include, order, etc.).
 * @param {Object} [filters={}] - Parámetros de filtrado provenientes de query params o servicio.
 * @param {number|string} [filters.page] - Número de página solicitado (base 1).
 * @param {number|string} [filters.limit] - Cantidad de registros por página.
 * @param {boolean|string} [filters.paginate] - Si es false o 'false', omite paginar.
 * @param {boolean|string} [filters.unlimited] - Si es true o 'true', omite paginar.
 * @returns {Object} Opciones de consulta con `limit` y `offset` inyectados si aplica, o intactas si no.
 */
export const applyPagination = (queryOptions = {}, filters = {}) => {
  // 1. Desactivación explícita mediante flags (búsquedas sin límite o exportaciones masivas)
  if (
    filters.paginate === false ||
    filters.paginate === 'false' ||
    filters.unlimited === true ||
    filters.unlimited === 'true' ||
    filters.limit === 'all' ||
    filters.limit === -1 ||
    filters.limit === '-1'
  ) {
    return queryOptions;
  }

  // 2. Comprobar si el cliente solicitó paginación de forma explícita
  const hasPage = filters.page !== undefined && filters.page !== null && String(filters.page).trim() !== '';
  const hasLimit = filters.limit !== undefined && filters.limit !== null && String(filters.limit).trim() !== '';

  // 3. Si no se solicitó ni página ni límite, DEVOLVER TODO (sin recortar registros)
  if (!hasPage && !hasLimit) {
    return queryOptions;
  }

  // 4. Si se solicitó paginación explícita, sanitizar valores numéricos
  // La página siempre será como mínimo 1
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  // Tope por página: un pedido no puede traer más de 1000 registros de una vez.
  const limit = Math.min(1000, Math.max(1, parseInt(filters.limit, 10) || 50));

  // 5. Retorna las opciones de consulta combinadas con los límites calculados
  return {
    ...queryOptions,
    limit,
    offset: (page - 1) * limit,
  };
};

export default applyPagination;
