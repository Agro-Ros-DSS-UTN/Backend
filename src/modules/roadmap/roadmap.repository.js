/**
 * @file roadmap.repository.js
 * @description Repositorio de acceso a datos para las hojas de ruta y sus paradas asociadas.
 * Gestiona todas las operaciones directas con la base de datos a través de modelos Sequelize,
 * incluyendo consultas complejas con relaciones anidadas, transacciones atómicas para eliminación
 * e inserción masiva de paradas, y operaciones auxiliares sobre usuarios y empresas.
 */

import { sequelize, Roadmap, RoadmapStop, User, Company, Activity, Locality, Contact, ContactPhone } from '../../shared/models/index.js';
import { applyPagination } from '../../shared/utils/pagination.js';

/**
 * Configuración estándar de carga de relaciones (eager loading) para las hojas de ruta.
 * Incluye:
 * - Paradas de la ruta (`stops`), con sus empresas (`company`), localidades (`locality`),
 *   contactos con teléfonos (`contacts` -> `phones`) y actividades vinculadas (`activity`).
 * - Usuario asignado a la ruta (`assigned`).
 * - Usuario creador de la ruta (`createdBy`).
 */
export const includeRoadmap = [
  {
    model: RoadmapStop,
    as: 'stops',
    include: [
      {
        model: Company,
        as: 'company',
        attributes: ['id', 'legalName', 'address', 'latitude', 'longitude'],
        paranoid: false, // Permite visualizar empresas incluso si sufrieron soft-delete
        include: [
          { model: Locality, as: 'locality', attributes: ['id', 'name', 'latitude', 'longitude'] },
          // Contacto de la parada (para el botón de WhatsApp del vendedor). Consulta aparte para no multiplicar filas.
          {
            model: Contact, as: 'contacts', attributes: ['id', 'fullName', 'isPrimary', 'companyId'], separate: true,
            include: [{ model: ContactPhone, as: 'phones', attributes: ['number'] }],
          },
        ],
      },
      { model: Activity, as: 'activity', attributes: ['id', 'contactType', 'occurredAt'] },
    ],
  },
  { model: User, as: 'assigned', attributes: ['idUser', 'fullName', 'role'] },
  { model: User, as: 'createdBy', attributes: ['idUser', 'fullName'] },
];

/**
 * Criterio de ordenamiento predeterminado para las consultas de hojas de ruta:
 * 1. Fecha de la hoja de ruta en orden descendente (más recientes primero).
 * 2. Paradas ordenadas ascendentemente por su número de orden (`sortOrder`).
 */
export const orderRoadmap = [['date', 'DESC'], [{ model: RoadmapStop, as: 'stops' }, 'sortOrder', 'ASC']];

/**
 * Consulta todas las hojas de ruta que cumplan con los filtros indicados, aplicando paginación.
 * 
 * @param {Object} filters - Filtros de consulta.
 * @param {string} [filters.userId] - Filtrar por ID de usuario asignado.
 * @param {string} [filters.status] - Filtrar por estado de la hoja de ruta.
 * @param {number} [filters.page] - Número de página para paginación.
 * @param {number} [filters.limit] - Cantidad de registros por página.
 * @returns {Promise<Array<Roadmap>>} Lista de hojas de ruta con sus relaciones incluidas.
 */
export const findAll = ({ userId, status, page, limit }) => {
  // Construye la cláusula WHERE condicionalmente según los filtros provistos
  const where = {};
  if (userId) where.userId = userId;
  if (status) where.status = status;

  // Aplica cálculo de offset y limit para paginación sobre las opciones de consulta
  const queryOptions = applyPagination({
    where,
    include: includeRoadmap,
    order: orderRoadmap,
  }, { page, limit });

  return Roadmap.findAll(queryOptions);
};

/**
 * Busca una hoja de ruta por su ID primario, permitiendo pasar opciones adicionales de Sequelize.
 * 
 * @param {number|string} id - Identificador de la hoja de ruta.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize (transacción, attributes, etc.).
 * @returns {Promise<Roadmap|null>} Instancia de la hoja de ruta encontrada o null.
 */
export const findById = (id, options = {}) =>
  Roadmap.findByPk(id, options);

/**
 * Busca una hoja de ruta por su ID incluyendo todas sus relaciones (paradas, empresas, usuarios, etc.) y ordenamiento.
 * 
 * @param {number|string} id - Identificador de la hoja de ruta.
 * @returns {Promise<Roadmap|null>} Hoja de ruta completa con todas sus asociaciones.
 */
export const findByIdFull = (id) =>
  Roadmap.findByPk(id, { include: includeRoadmap, order: orderRoadmap });

/**
 * Inserta una nueva hoja de ruta en la base de datos.
 * 
 * @param {Object} data - Datos para la creación de la hoja de ruta.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize (ej. transacción).
 * @returns {Promise<Roadmap>} Instancia creada de la hoja de ruta.
 */
export const create = (data, options = {}) =>
  Roadmap.create(data, options);

/**
 * Actualiza los datos de una instancia existente de hoja de ruta.
 * 
 * @param {Roadmap} roadmap - Instancia del modelo Roadmap a actualizar.
 * @param {Object} data - Campos y valores a actualizar.
 * @param {Object} [options={}] - Opciones de Sequelize (ej. transacción).
 * @returns {Promise<Roadmap>} Instancia actualizada.
 */
export const update = (roadmap, data, options = {}) =>
  roadmap.update(data, options);

/**
 * Elimina atómicamente una hoja de ruta y todas sus paradas asociadas dentro de una transacción.
 * Si existieran actividades comerciales vinculadas a las paradas, desvincula las referencias (`roadmapStopId: null`)
 * para evitar violaciones de clave foránea o pérdida de histórico de actividades.
 * 
 * @param {Roadmap} roadmap - Instancia de la hoja de ruta a eliminar.
 * @returns {Promise<void>}
 */
export const destroyWithStops = (roadmap) =>
  sequelize.transaction(async (transaction) => {
    // 1. Obtiene los IDs de todas las paradas pertenecientes a la ruta
    const stops = await RoadmapStop.findAll({ where: { roadmapId: roadmap.id }, attributes: ['id'], transaction });
    // 2. Si hay paradas, desvincula las actividades registradas en ellas
    if (stops.length) {
      await Activity.update({ roadmapStopId: null }, { where: { roadmapStopId: stops.map((p) => p.id) }, transaction });
    }
    // 3. Elimina físicamente las paradas asociadas
    await RoadmapStop.destroy({ where: { roadmapId: roadmap.id }, transaction });
    // 4. Elimina la hoja de ruta
    await roadmap.destroy({ transaction });
  });

/**
 * Busca una parada específica por su ID incluyendo la hoja de ruta a la que pertenece.
 * 
 * @param {number|string} id - Identificador de la parada.
 * @returns {Promise<RoadmapStop|null>} Instancia de la parada con su hoja de ruta asociada.
 */
export const findStopWithRoadmap = (id) =>
  RoadmapStop.findByPk(id, { include: [{ model: Roadmap, as: 'roadmap' }] });

/**
 * Crea una nueva parada de hoja de ruta de forma individual.
 * 
 * @param {Object} data - Datos de la parada a crear.
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<RoadmapStop>} Instancia creada de la parada.
 */
export const createStop = (data, options = {}) =>
  RoadmapStop.create(data, options);

/**
 * Actualiza los datos de una instancia existente de parada.
 * 
 * @param {RoadmapStop} stop - Instancia del modelo RoadmapStop a actualizar.
 * @param {Object} data - Campos a modificar.
 * @param {Object} [options={}] - Opciones de Sequelize.
 * @returns {Promise<RoadmapStop>} Instancia actualizada de la parada.
 */
export const updateStop = (stop, data, options = {}) =>
  stop.update(data, options);

/**
 * Reemplaza todas las paradas de una hoja de ruta: elimina las existentes e inserta las nuevas en una sola transacción.
 * 
 * @param {number|string} roadmapId - ID de la hoja de ruta cuyas paradas se van a reemplazar.
 * @param {Array<Object>} stops - Lista de nuevas paradas a asociar.
 * @param {import('sequelize').Transaction} transaction - Objeto de transacción activa.
 * @returns {Promise<void>}
 */
export const replaceStops = async (roadmapId, stops, transaction) => {
  // Elimina las paradas anteriores de la ruta
  await RoadmapStop.destroy({ where: { roadmapId }, transaction });
  // Inserta el nuevo conjunto de paradas vinculadas al roadmapId
  if (stops.length) {
    await RoadmapStop.bulkCreate(stops.map((p) => ({ ...p, roadmapId })), { transaction });
  }
};

/**
 * Inserta un lote de paradas de forma masiva (bulk insert) dentro de una transacción.
 * 
 * @param {Array<Object>} rows - Arreglo de datos de paradas a crear.
 * @param {import('sequelize').Transaction} transaction - Objeto de transacción activa.
 * @returns {Promise<Array<RoadmapStop>>} Lista de paradas creadas.
 */
export const bulkCreateStops = (rows, transaction) =>
  RoadmapStop.bulkCreate(rows, { transaction });

/**
 * Busca un usuario por su identificador primario (`idUser`).
 * 
 * @param {string} userId - Identificador único del usuario.
 * @returns {Promise<User|null>} Usuario encontrado o null.
 */
export const findUserById = (userId) =>
  User.findByPk(userId);

/**
 * Busca una empresa cliente por su ID primario.
 * 
 * @param {number|string} companyId - Identificador de la empresa.
 * @returns {Promise<Company|null>} Empresa encontrada o null.
 */
export const findCompanyById = (companyId) =>
  Company.findByPk(companyId);

/**
 * Cuenta la cantidad de empresas existentes que coincidan con un conjunto de IDs dados.
 * Útil para validar en una sola consulta que todas las empresas indicadas existan en la base de datos.
 * 
 * @param {Array<number|string>} ids - Arreglo de IDs de empresas a verificar.
 * @param {import('sequelize').Transaction} [transaction] - Objeto de transacción activa opcional.
 * @returns {Promise<number>} Cantidad de empresas encontradas.
 */
export const countCompaniesByIds = (ids, transaction) =>
  Company.count({ where: { id: ids }, transaction });

/**
 * Ejecuta una función callback dentro de una transacción gestionada por Sequelize.
 * Si la función se resuelve con éxito, la transacción se commitea automáticamente; si lanza un error, hace rollback.
 * 
 * @param {Function} fn - Función asíncrona a ejecutar recibiendo el objeto de transacción.
 * @returns {Promise<any>} Resultado de la función ejecutada.
 */
export const runTransaction = (fn) =>
  sequelize.transaction(fn);

