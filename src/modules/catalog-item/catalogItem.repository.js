/**
 * @file catalogItem.repository.js
 * @description Capa de acceso a datos (repositorio) para los ítems del catálogo.
 * Encapsula todas las operaciones de consulta, creación, actualización y verificación
 * de dependencias de productos y servicios con la base de datos mediante Sequelize.
 */

import { Op } from 'sequelize';
import { ProductLine, CatalogItem, ServiceOrder, AppliedProduct } from '../../shared/models/index.js';

/**
 * Obtiene la lista de ítems del catálogo aplicando filtros dinámicos.
 * 
 * @param {Object} filters - Filtros de búsqueda
 * @param {string} [filters.type] - Tipo de ítem ('producto' o 'servicio')
 * @param {boolean} [filters.active] - Si es true, filtra solo los ítems activos
 * @param {number} [filters.productLineId] - Filtra por ID de línea de producto
 * @param {string} [filters.q] - Texto de búsqueda por coincidencia parcial en nombre, código o principio activo
 * @param {boolean} [filters.withoutImage=false] - Si es true, usa defaultScope (excluye imagen); si es false, incluye la imagen
 * @returns {Promise<CatalogItem[]>} Lista de ítems coincidentes ordenados alfabéticamente por nombre
 */
export const findAll = ({ type, active, productLineId, q, withoutImage = false }) => {
  const where = {};
  // Filtrado por tipo de ítem
  if (type) where.type = type;
  // Filtrado por estado activo
  if (active) where.active = true;
  // Filtrado por línea de producto
  if (productLineId) where.productLineId = productLineId;
  // Búsqueda textual en múltiples campos mediante OR
  if (q) {
    where[Op.or] = [
      { name: { [Op.like]: `%${q}%` } },
      { code: { [Op.like]: `%${q}%` } },
      { activeIngredient: { [Op.like]: `%${q}%` } },
    ];
  }
  // Selección de ámbito (scope) según si se requiere o no la carga pesada de la imagen
  const scope = withoutImage ? 'defaultScope' : 'withImage';
  return CatalogItem.scope(scope).findAll({
    where,
    include: [{ model: ProductLine, as: 'productLine' }],
    order: [['name', 'ASC']],
  });
};

/**
 * Busca un ítem del catálogo por su ID primario.
 * 
 * @param {number|string} id - Identificador del ítem
 * @param {Object} [options={}] - Opciones de consulta
 * @param {boolean} [options.withImage=false] - Indica si debe traer la imagen completa
 * @param {boolean} [options.withProductLine=false] - Indica si debe incluir los datos de la línea de producto
 * @returns {Promise<CatalogItem|null>} Instancia encontrada o null si no existe
 */
export const findById = (id, { withImage = false, withProductLine = false } = {}) =>
  (withImage ? CatalogItem.scope('withImage') : CatalogItem).findByPk(
    id,
    withProductLine ? { include: [{ model: ProductLine, as: 'productLine' }] } : {}
  );

/**
 * Inserta un nuevo ítem de catálogo en la base de datos.
 * 
 * @param {Object} data - Datos del producto o servicio a registrar
 * @returns {Promise<CatalogItem>} Instancia creada
 */
export const create = (data) =>
  CatalogItem.create(data);

/**
 * Actualiza los campos de una instancia existente de CatalogItem.
 * 
 * @param {CatalogItem} item - Instancia del modelo a modificar
 * @param {Object} data - Nuevos valores a asignar
 * @returns {Promise<CatalogItem>} Instancia actualizada
 */
export const update = (item, data) =>
  item.update(data);

/**
 * Elimina físicamente un ítem del catálogo de la base de datos.
 * 
 * @param {CatalogItem} item - Instancia del modelo a eliminar
 * @returns {Promise<void>}
 */
export const destroy = (item) =>
  item.destroy();

/**
 * Cuenta la cantidad de veces que un ítem está referenciado en órdenes de servicio.
 * Verifica tanto si fue prestado como servicio principal (`serviceId` en ServiceOrder)
 * como si fue consumido como insumo o producto aplicado (`itemId` en AppliedProduct).
 * 
 * @param {number|string} itemId - Identificador del ítem a verificar
 * @returns {Promise<number>} Cantidad total de usos encontrados
 */
export const countUsageInOrders = async (itemId) => {
  const [inOrders, inApplied] = await Promise.all([
    // Contar órdenes donde figure como servicio prestado (incluyendo registros eliminados lógicamente)
    ServiceOrder.count({ where: { serviceId: itemId }, paranoid: false }),
    // Contar registros donde figure como producto químico o insumo aplicado
    AppliedProduct.count({ where: { itemId } }),
  ]);
  return inOrders + inApplied;
};
