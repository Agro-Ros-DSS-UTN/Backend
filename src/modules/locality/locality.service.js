/**
 * Servicio de Localidades (Locality).
 * 
 * Este módulo contiene la lógica de negocio, validaciones y transformaciones
 * para las localidades. Gestiona la serialización estandarizada de datos,
 * validación de coordenadas y referencias a provincias, consultas con límites
 * seguros, comprobaciones de restricciones referenciales antes de eliminar,
 * y resolución automática de localidades a partir de datos de formularios.
 */

import * as localityRepository from './locality.repository.js';
import { provinceExists } from '../province/province.service.js';
import { badRequest, conflict, notFound, pick, toInt } from '../../shared/utils/http.js';
import { number, required, text } from '../../shared/utils/validation.js';

/**
 * Transforma una instancia de localidad o registro plano en un formato estándar para la API.
 * Realiza conversiones numéricas para latitud y longitud, formatea la relación con Province
 * y mantiene propiedades de compatibilidad con la versión anterior de la interfaz (v1).
 * 
 * @param {Object} l - Instancia de Sequelize o registro de localidad.
 * @returns {Object|null} Objeto estructurado con la información de la localidad o null.
 */
export const serializeLocality = (l) => {
  if (!l) return null;
  const j = typeof l.toJSON === 'function' ? l.toJSON() : l;
  return {
    id: j.id,
    name: j.name,
    postalCode: j.postalCode ?? null,
    latitude: j.latitude !== null && j.latitude !== undefined ? Number(j.latitude) : null,
    longitude: j.longitude !== null && j.longitude !== undefined ? Number(j.longitude) : null,
    provinceId: j.provinceId ?? null,
    province: j.province ? { id: j.province.id, name: j.province.name } : null,
    // compatibilidad con las pantallas que usan la forma v1
    localityName: j.name,
    Province: j.province ? { provinceName: j.province.name } : null,
  };
};

/**
 * Extrae, sanea y valida los campos permitidos del cuerpo de una petición para una localidad.
 * Valida longitud máxima de texto, números enteros para provincia y rangos geográficos
 * válidos para latitud (-90 a 90) y longitud (-180 a 180).
 * 
 * @param {Object} b - Objeto con los datos de entrada (body).
 * @returns {Object} Objeto con las propiedades saneadas y validadas.
 */
const localityData = (b) => {
  // Filtra únicamente los campos permitidos para la entidad
  const d = pick(b, ['name', 'postalCode', 'provinceId', 'latitude', 'longitude']);

  // Validaciones y conversiones individuales de campos
  if (d.name !== undefined) d.name = text(d.name, 'name', 100);
  if (d.postalCode !== undefined) d.postalCode = text(d.postalCode, 'postalCode', 10);
  if (d.provinceId !== undefined) d.provinceId = number(d.provinceId, 'provinceId', { integer: true });
  if (d.latitude !== undefined) d.latitude = number(d.latitude, 'latitude', { min: -90, max: 90 });
  if (d.longitude !== undefined) d.longitude = number(d.longitude, 'longitude', { min: -180, max: 180 });

  return d;
};

// Búsqueda para el selector: ?q=texto&provinceId=82&limit=20
/**
 * Lista localidades aplicando filtros de búsqueda para selectores de la interfaz.
 * Determina el límite de resultados adecuado (por defecto 30 con búsqueda de texto o 500 sin ella,
 * con un tope máximo de 2000) y retorna las localidades serializadas.
 * 
 * @param {Object} [query={}] - Parámetros de consulta (q, provinceId, limit).
 * @returns {Promise<Array>} Lista de localidades serializadas.
 */
export const listLocalities = async (query = {}) => {
  const q = String(query.q || '').trim();
  const provinceId = toInt(query.provinceId);
  const limit = Math.min(Number(query.limit) || (q ? 30 : 500), 2000);
  const localities = await localityRepository.findAll({ q, provinceId, limit });
  return localities.map(serializeLocality);
};

/**
 * Obtiene los detalles de una localidad por su identificador único,
 * incluyendo su provincia asociada. Lanza error 404 si no existe.
 * 
 * @param {string} id - Identificador de la localidad.
 * @returns {Promise<Object>} Localidad serializada.
 */
export const getLocality = async (id) => {
  const l = await localityRepository.findByIdWithProvince(id);
  if (!l) throw notFound('Localidad');
  return serializeLocality(l);
};

/**
 * Registra una nueva localidad en el sistema.
 * Valida los datos requeridos (nombre), verifica la existencia de la provincia
 * asignada, genera o valida el identificador único y persiste el registro.
 * 
 * @param {Object} [body={}] - Datos de la nueva localidad.
 * @returns {Promise<Object>} Localidad creada y serializada.
 */
export const createLocality = async (body = {}) => {
  const d = localityData(body);
  // El nombre de la localidad es estrictamente obligatorio
  required(d, ['name']);

  // Si se vincula a una provincia, se valida que dicha provincia exista
  if (d.provinceId && !(await provinceExists(d.provinceId))) throw badRequest('La provincia no existe');

  // Si no se proveyó un ID explícito, se genera uno sintético con prefijo 'm-' (manual) y base36
  const id = String(body.id || `m-${Date.now().toString(36)}`).slice(0, 20);

  // Verificación de colisión de identificadores
  if (await localityRepository.findById(id)) throw conflict('Ya existe una localidad con ese id');

  const l = await localityRepository.create({ ...d, id });
  return serializeLocality(l);
};

/**
 * Modifica los datos de una localidad existente identificada por su ID.
 * Valida la existencia previa de la localidad y actualiza solo los campos especificados.
 * 
 * @param {string} id - Identificador de la localidad a modificar.
 * @param {Object} [body={}] - Datos actualizados.
 * @returns {Promise<Object>} Localidad actualizada y serializada.
 */
export const updateLocality = async (id, body = {}) => {
  const l = await localityRepository.findById(id);
  if (!l) throw notFound('Localidad');
  await localityRepository.update(l, localityData(body));
  return serializeLocality(l);
};

/**
 * Elimina una localidad verificando previamente que no existan empresas asociadas.
 * Si existen empresas vinculadas (incluso eliminadas por soft-delete), bloquea
 * la operación con error 409 (Conflict) para preservar la integridad de datos.
 * 
 * @param {string} id - Identificador de la localidad a eliminar.
 * @returns {Promise<Object>} Objeto con mensaje de éxito de la eliminación.
 */
export const removeLocality = async (id) => {
  const l = await localityRepository.findById(id);
  if (!l) throw notFound('Localidad');

  // Comprobación de integridad referencial con el modelo Company
  const used = await localityRepository.countCompanies(l.id);
  if (used) throw conflict(`No se puede eliminar: ${used} empresas están en esta localidad.`);

  await localityRepository.destroy(l);
  return { message: 'Localidad eliminada' };
};

// Resuelve la localidad de un formulario: id explícito, o nombre (+ código postal)
// para las pantallas que todavía mandan texto. Si no existe, se crea como
// localidad manual (luego seed-localities la une con la oficial).
/**
 * Resuelve y devuelve el identificador de una localidad para operaciones de creación o edición.
 * Soporta múltiples vías de resolución:
 * 1. Si se envía `localityId` explícito, valida que exista en la base de datos.
 * 2. Si se envían `locality` (nombre) y/o `postalCode`:
 *    - Busca una localidad existente que coincida por nombre y código postal, o solo por nombre.
 *    - Si ya existe, retorna su ID.
 *    - Si no existe pero hay nombre, crea un nuevo registro con ID sintético ('cp-<código postal>' o 'm-<timestamp>')
 *      y retorna el nuevo ID creado.
 * Admite contexto transaccional para operaciones atómicas.
 * 
 * @param {Object} params - Parámetros de resolución de la localidad.
 * @param {string|number} [params.localityId] - ID directo de la localidad si fue seleccionada.
 * @param {string} [params.locality] - Nombre de la localidad en texto libre.
 * @param {string} [params.postalCode] - Código postal en texto libre.
 * @param {Object} [options={}] - Opciones adicionales de Sequelize (ej: transaction).
 * @returns {Promise<string|undefined>} Identificador de la localidad resuelta o undefined si no se enviaron datos.
 */
export const resolveLocality = async ({ localityId, locality, postalCode }, { transaction } = {}) => {
  // Caso 1: Se proporcionó un ID directo de localidad
  if (localityId) {
    const l = await localityRepository.findById(String(localityId), { transaction });
    if (!l) throw badRequest('La localidad indicada no existe', { localityId: 'missing' });
    return l.id;
  }

  // Caso 2: Se proporcionó texto libre (nombre y/o código postal)
  const name = text(locality, 'locality', 100);
  const cp = text(postalCode, 'postalCode', 10);
  if (!name && !cp) return undefined;

  // Armado de condiciones de búsqueda por coincidencia exacta
  const where = {};
  if (name) where.name = name;
  if (cp) where.postalCode = cp;

  // Intento de búsqueda coincidente por ambos criterios
  let l = await localityRepository.findOne(where, { transaction });

  // Si no se halló y se tiene el nombre, se intenta buscar solo por nombre
  if (!l && name) l = await localityRepository.findOne({ name }, { transaction });
  if (l) return l.id;

  // Si no existía, el nombre es indispensable para registrar una nueva
  if (!name) throw badRequest('Indicá el nombre de la localidad', { locality: 'required' });

  // Generación del ID sintético: si tiene código postal y no existe 'cp-<cp>', se usa ese prefijo; caso contrario 'm-<timestamp>'
  const id = cp && !(await localityRepository.findById(`cp-${cp}`, { transaction })) ? `cp-${cp}` : `m-${Date.now().toString(36)}`;

  // Creación de la localidad manual en la base de datos
  l = await localityRepository.create({ id, name, postalCode: cp || null }, { transaction });
  return l.id;
};
