/**
 * Propósito general del módulo:
 * Capa de acceso a datos (Repositorio) para el módulo de Líneas de Producto (`ProductLine`).
 *
 * Responsabilidades:
 * - Aislar y centralizar las consultas y operaciones directas contra la base de datos mediante Sequelize.
 * - Proveer métodos para listar, consultar por ID, buscar o crear automáticamente por nombre, insertar,
 *   actualizar y eliminar instancias de `ProductLine`.
 * - Facilitar la verificación de dependencias e integridad referencial contabilizando productos asociados (`CatalogItem`).
 */

import { ProductLine, CatalogItem } from '../../shared/models/index.js';

/**
 * Obtiene todas las líneas de producto registradas, ordenadas alfabéticamente por su nombre en forma ascendente.
 *
 * @returns {Promise<Array<ProductLine>>} Lista de instancias de líneas de producto.
 */
export const findAll = () =>
  ProductLine.findAll({ order: [['name', 'ASC']] });

/**
 * Busca una línea de producto por su identificador primario (ID).
 * Opcionalmente puede incluir la relación con los productos del catálogo (`CatalogItem`) que pertenecen a la línea.
 *
 * @param {number|string} id - Identificador de la línea de producto.
 * @param {object} options - Opciones de consulta: { withItems: boolean }.
 * @returns {Promise<ProductLine|null>} Instancia encontrada o null si no existe.
 */
export const findById = (id, { withItems = false } = {}) =>
  ProductLine.findByPk(id, withItems ? { include: [{ model: CatalogItem, as: 'items' }] } : {});

/**
 * Busca una línea de producto por su nombre o la crea automáticamente con los valores por defecto si no existe.
 * Retorna una tupla [instancia, creadoBooleano] según la convención de Sequelize.
 *
 * @param {object} params - Objeto con { name, category }.
 * @returns {Promise<[ProductLine, boolean]>} Par con la instancia obtenida o creada y un indicador booleano.
 */
export const findOrCreateByName = ({ name, category }) =>
  ProductLine.findOrCreate({ where: { name }, defaults: { name, category } });

/**
 * Inserta un nuevo registro de línea de producto en la base de datos.
 *
 * @param {object} data - Datos de la línea a persistir (code, name, category).
 * @returns {Promise<ProductLine>} Instancia de la línea de producto creada.
 */
export const create = (data) =>
  ProductLine.create(data);

/**
 * Actualiza los atributos de una instancia existente de `ProductLine` y persiste los cambios.
 *
 * @param {ProductLine} line - Instancia del modelo a modificar.
 * @param {object} data - Atributos nuevos a actualizar.
 * @returns {Promise<ProductLine>} Instancia actualizada.
 */
export const update = (line, data) =>
  line.update(data);

/**
 * Elimina físicamente el registro de la línea de producto de la base de datos.
 *
 * @param {ProductLine} line - Instancia de la línea a eliminar.
 * @returns {Promise<void>}
 */
export const destroy = (line) =>
  line.destroy();

/**
 * Cuenta la cantidad de productos del catálogo asociados a una línea de producto específica.
 * Es utilizado para verificar que la línea no posea dependencias antes de proceder con su eliminación.
 *
 * @param {number|string} productLineId - Identificador de la línea de producto.
 * @returns {Promise<number>} Cantidad de ítems asociados.
 */
export const countItems = (productLineId) =>
  CatalogItem.count({ where: { productLineId } });
