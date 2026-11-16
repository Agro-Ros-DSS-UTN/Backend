/**
 * Servicio de Órdenes de Servicio.
 * Capa de lógica de negocio que gestiona la validación de reglas de negocio,
 * cálculo de eficacia del servicio, serialización estandarizada para clientes (incluyendo retrocompatibilidad),
 * sanitización de datos de entrada, transacciones de base de datos compuestas para la creación
 * y modificación de órdenes, gestión de técnicos asignados, productos aplicados y evaluaciones técnicas.
 */
import { SERVICE_ORDER_STATUSES } from './serviceOrder.entity.js';
import { EVALUATION_RESULTS } from './serviceEvaluation.entity.js';
import * as serviceOrderRepository from './serviceOrder.repository.js';
import { badRequest, conflict, notFound, toInt } from '../../shared/utils/http.js';
import { dataUrl, number, parseDate, text, oneOf, todayAR } from '../../shared/utils/validation.js';

// Eficacia de un servicio según el resultado de la evaluación (para el tablero por
// empresa y la respuesta de cada orden): sin insectos vivos = efectivo,
// seguimiento = parcial, cualquier otro resultado = ineficaz.
export const efficacyOf = (result) => {
  if (result === 'Sin insectos vivos') return 'effective';
  if (result === 'Seguimiento') return 'partial';
  if (result) return 'ineffective';
  return null;
};

/**
 * Serializa y normaliza un objeto o modelo de orden de servicio a un formato JSON estructurado.
 * Prepara los técnicos asignados, la evaluación técnica (calculando la eficacia y formateando ppmPH3),
 * las entidades asociadas (empresa, servicio de catálogo) y campos de compatibilidad con versiones previas (v1).
 * 
 * @param {Object|null} o - Instancia de ServiceOrder de Sequelize o plain object.
 * @returns {Object|null} Objeto serializado listo para enviar al cliente.
 */
export const serializeServiceOrder = (o) => {
  if (!o) return null;
  // Convierte el modelo de Sequelize a objeto plano si cuenta con toJSON()
  const j = typeof o.toJSON === 'function' ? o.toJSON() : o;
  // Extrae y estructura los técnicos asignados
  const technicians = (j.technicians || []).map((t) => ({ id: t.id, fullName: t.fullName, licenseNumber: t.licenseNumber }));
  // `efficacy` va primero, como cuando era un campo calculado del modelo.
  const ev = j.evaluation
    ? { efficacy: efficacyOf(j.evaluation.result), ...j.evaluation, ppmPH3: j.evaluation.ppmPH3 !== null && j.evaluation.ppmPH3 !== undefined ? Number(j.evaluation.ppmPH3) : null }
    : null;
  return {
    ...j,
    technicians,
    technicianIds: technicians.map((t) => t.id),
    evaluation: ev,
    company: j.company ? { id: j.company.id, legalName: j.company.legalName, cuit: j.company.cuit } : null,
    service: j.service ? { id: j.service.id, name: j.service.name, serviceType: j.service.serviceType } : null,
    // compatibilidad v1
    date: j.scheduledDate,
    orderNotes: j.notes ?? null,
    technicianName: technicians.map((t) => t.fullName).join(', ') || null,
  };
};

/**
 * Valida, limpia y normaliza una fila de producto aplicado durante la ejecución del servicio.
 * 
 * @param {Object} p - Datos crudos del producto aplicado.
 * @param {number} i - Índice de la fila en el arreglo (para reportar errores de validación).
 * @returns {Object} Fila normalizada con campos validados y tipos correctos.
 */
const detailRow = (p, i) => {
  const t = (k, max = 150) => text(p[k], `appliedProducts[${i}].${k}`, max) ?? null;
  const itemId = toInt(p.itemId);
  return {
    itemId: itemId && !Number.isNaN(itemId) ? itemId : null,
    facilityType: t('facilityType', 40), number: t('number', 20), capacityTn: t('capacityTn', 20), grain: t('grain', 60),
    quantityTn: t('quantityTn', 20), grainCondition: t('grainCondition', 10), facilityCondition: t('facilityCondition', 10),
    infestationLevel: t('infestationLevel', 10), product: t('product'), activeIngredient: t('activeIngredient'),
    dose: t('dose', 100), batch: t('batch', 100), withdrawalPeriod: t('withdrawalPeriod', 100), totalQuantity: t('totalQuantity', 100),
  };
};

/**
 * Valida y procesa un campo de imagen o archivo en formato Data URL Base64.
 * Admite únicamente imágenes o documentos en formato PDF de hasta 8MB.
 * 
 * @param {string|undefined|null} v - Cadena Data URL o indefinido.
 * @param {string} field - Nombre del campo a validar.
 * @returns {string|null|undefined} Cadena Data URL validada, null o undefined.
 */
const image = (v, field) => {
  if (v === undefined) return undefined;
  if (!v) return null;
  const s = dataUrl(v, field, 8);
  if (!/^data:(image\/|application\/pdf)/i.test(s)) throw badRequest(`${field}: solo se aceptan imágenes o PDF`, { [field]: 'typeNotAllowed' });
  return s;
};

/**
 * Extrae, valida y formatea los datos principales del cuerpo de la petición de una orden de servicio.
 * 
 * @param {Object} b - Cuerpo de la petición (body).
 * @returns {Object} Objeto con campos validados listos para persistir.
 */
const orderData = (b) => {
  const d = {};
  const set = (k, v) => { if (v !== undefined) d[k] = v; };
  set('orderNumber', text(b.orderNumber, 'orderNumber', 50));
  // Admite scheduledDate o su alias v1 date
  const fp = b.scheduledDate !== undefined ? b.scheduledDate : b.date;
  set('scheduledDate', fp !== undefined ? parseDate(fp, 'scheduledDate') : undefined);
  set('completedDate', b.completedDate !== undefined ? parseDate(b.completedDate, 'completedDate') : undefined);
  set('status', b.status !== undefined ? oneOf(b.status, SERVICE_ORDER_STATUSES, 'status') : undefined);
  // Validación de campos de texto identificadores del cliente, centro de acopio y planta
  for (const [k, max] of [['customerCode', 50], ['customerName', 150], ['centerCode', 50], ['centerName', 150], ['plantCode', 50], ['plantName', 150], ['silo', 200], ['address', 255], ['locality', 100], ['province', 100], ['workType', 100]]) {
    if (b[k] !== undefined) d[k] = text(b[k] === null ? null : String(b[k]), k, max);
  }
  // Notas y observaciones con soporte para retrocompatibilidad
  set('notes', text(b.notes !== undefined ? b.notes : b.orderNotes, 'notes', 10000));
  set('recommendations', text(b.recommendations, 'recommendations', 10000));
  // Firmas digitales y adjunto de la orden original escaneada
  set('technicianSignature', image(b.technicianSignature, 'technicianSignature'));
  set('customerSignature', image(b.customerSignature, 'customerSignature'));
  set('originalOrderImage', image(b.originalOrderImage, 'originalOrderImage'));
  return d;
};

// Vincula empresa, servicio, oportunidad y técnicos. Acepta ids o (pantalla v1) nombres.
const resolveReferences = async (b, d, transaction) => {
  // Validación de la empresa / cliente
  if (b.companyId !== undefined) {
    d.companyId = b.companyId ? toInt(b.companyId) : null;
    if (d.companyId && !(await serviceOrderRepository.findCompanyById(d.companyId, transaction))) {
      throw badRequest('La empresa indicada no existe', { companyId: 'missing' });
    }
  } else if (d.customerName) {
    // Modo compatibilidad v1: busca la empresa por la razón social / nombre del cliente
    const e = await serviceOrderRepository.findCompanyByLegalName(d.customerName, transaction);
    if (e) d.companyId = e.id;
  }
  // Validación del servicio de catálogo
  if (b.serviceId !== undefined) {
    d.serviceId = b.serviceId ? toInt(b.serviceId) : null;
    if (d.serviceId) {
      const s = await serviceOrderRepository.findServiceItemById(d.serviceId, transaction);
      if (!s || s.type !== 'servicio') throw badRequest('El servicio indicado no existe en el catálogo', { serviceId: 'missing' });
      if (!d.workType) d.workType = s.name;
    }
  } else if (d.workType) {
    // Modo compatibilidad v1: busca el servicio por nombre de tipo de trabajo
    const s = await serviceOrderRepository.findServiceItemByName(d.workType, transaction);
    if (s) d.serviceId = s.id;
  }
  // Validación de la oportunidad comercial asociada
  if (b.opportunityId !== undefined) {
    d.opportunityId = b.opportunityId ? toInt(b.opportunityId) : null;
    if (d.opportunityId && !(await serviceOrderRepository.findOpportunityById(d.opportunityId, transaction))) {
      throw badRequest('La oportunidad indicada no existe', { opportunityId: 'missing' });
    }
  }
  // Técnicos: solo empleados activos con rol técnico o supervisor.
  let technicianIds;
  if (Array.isArray(b.technicianIds)) technicianIds = [...new Set(b.technicianIds.map((x) => toInt(x)).filter(Boolean))];
  else if (typeof b.technicianName === 'string') {
    // Parsea cadenas de nombres separadas por comas, puntos y comas o " y "
    const names = b.technicianName.split(/[,;/]| y /).map((s) => s.trim()).filter(Boolean);
    technicianIds = [];
    for (const n of names) {
      const employee = await serviceOrderRepository.findExecutorEmployeeByName(n, transaction);
      if (!employee) throw badRequest(`"${n}" no está registrado como técnico. Cargalo en Empleados con rol Técnico.`, { technicianName: 'notTechnician' });
      technicianIds.push(employee.id);
    }
  }
  // Verifica que todos los IDs correspondan a empleados activos con rol de ejecutor
  if (technicianIds?.length) {
    const valid = await serviceOrderRepository.findActiveExecutorEmployeesByIds(technicianIds, transaction);
    if (valid.length !== technicianIds.length) {
      throw badRequest('Solo se pueden asignar empleados activos con rol Técnico o Supervisor', { technicianIds: 'notTechnician' });
    }
  }
  return technicianIds;
};

/**
 * Obtiene el listado de órdenes de servicio aplicando filtros validados y serializando el resultado.
 * 
 * @param {Object} [query={}] - Parámetros de consulta (filtros y paginación).
 * @returns {Promise<Array>} Lista de órdenes de servicio serializadas.
 */
export const listServiceOrders = async (query = {}) => {
  const status = query.status ? oneOf(String(query.status), SERVICE_ORDER_STATUSES, 'status') : undefined;
  const companyId = query.companyId ? toInt(query.companyId) : undefined;
  const from = parseDate(query.from, 'from');
  const to = parseDate(query.to, 'to');
  const paranoid = query.includeDeleted !== '1';
  const orders = await serviceOrderRepository.findAll({
    status,
    companyId,
    from,
    to,
    paranoid,
    page: query.page,
    limit: query.limit,
  });
  return orders.map(serializeServiceOrder);
};

/**
 * Obtiene una orden de servicio por ID con todas sus relaciones y visitas técnicas.
 * 
 * @param {number} id - Identificador de la orden.
 * @throws {NotFoundError} Si no se encuentra la orden.
 * @returns {Promise<Object>} Orden de servicio serializada.
 */
export const getServiceOrder = async (id) => {
  const o = await serviceOrderRepository.findByIdFull(id, { withTechnicalVisits: true });
  if (!o) throw notFound('Orden de servicio');
  return serializeServiceOrder(o);
};

/**
 * Crea una nueva orden de servicio dentro de una transacción atómica.
 * Valida la unicidad del número de orden, resuelve referencias de entidades,
 * asigna técnicos y registra los productos aplicados en bloque.
 * 
 * @param {Object} [body={}] - Datos de la orden a crear.
 * @param {Object} context - Contexto del usuario autenticado.
 * @param {string|number} context.currentUserId - ID del usuario creador.
 * @throws {BadRequestError} Si faltan campos requeridos o hay datos inválidos.
 * @throws {ConflictError} Si el número de orden ya existe.
 * @returns {Promise<Object>} Orden de servicio creada y serializada.
 */
export const createServiceOrder = async (body = {}, { currentUserId }) => {
  const d = orderData(body);
  if (!d.orderNumber) throw badRequest('El número de orden es obligatorio', { orderNumber: 'required' });
  // Comprueba que no exista previamente una orden con el mismo número
  if (await serviceOrderRepository.findByOrderNumber(d.orderNumber)) {
    throw conflict(`Ya existe la orden N° ${d.orderNumber}`);
  }
  const id = await serviceOrderRepository.runTransaction(async (transaction) => {
    // Resuelve las relaciones con empresa, servicio, oportunidad y técnicos
    const technicianIds = await resolveReferences(body, d, transaction);
    if (!d.customerName && d.companyId) {
      d.customerName = (await serviceOrderRepository.findCompanyById(d.companyId, transaction)).legalName;
    }
    if (!d.customerName) throw badRequest('Indicá la empresa o el nombre del cliente', { customerName: 'required' });
    // Crea el registro principal de la orden de servicio
    const o = await serviceOrderRepository.create({
      ...d,
      scheduledDate: d.scheduledDate || todayAR(),
      workType: d.workType || 'Fumigación de Silo',
      status: d.status || 'Programada',
      createdById: currentUserId,
    }, { transaction });
    // Asocia los técnicos a través de la tabla intermedia
    if (technicianIds?.length) await serviceOrderRepository.setTechnicians(o, technicianIds, transaction);
    // Inserta los productos aplicados si fueron provistos
    if (Array.isArray(body.appliedProducts) && body.appliedProducts.length) {
      await serviceOrderRepository.bulkCreateAppliedProducts(
        body.appliedProducts.map(detailRow).map((p) => ({ ...p, serviceOrderId: o.id })),
        transaction
      );
    }
    return o.id;
  });
  // Retorna la orden recién creada con todas sus relaciones cargadas
  return serializeServiceOrder(await serviceOrderRepository.findByIdFull(id));
};

/**
 * Actualiza los datos de una orden de servicio existente dentro de una transacción.
 * Verifica unicidad del número de orden, actualiza la fecha de completado si corresponde,
 * reasigna técnicos y reemplaza los productos aplicados.
 * 
 * @param {number} id - ID de la orden a actualizar.
 * @param {Object} [body={}] - Datos con las modificaciones.
 * @throws {NotFoundError} Si la orden no existe.
 * @throws {ConflictError} Si el nuevo número de orden ya está en uso.
 * @returns {Promise<Object>} Orden de servicio actualizada y serializada.
 */
export const updateServiceOrder = async (id, body = {}) => {
  const o = await serviceOrderRepository.findById(id);
  if (!o) throw notFound('Orden de servicio');
  const d = orderData(body);
  if (d.orderNumber === null || d.customerName === null) {
    throw badRequest('El número de orden y el cliente no pueden quedar vacíos');
  }
  // Valida unicidad si se modificó el número de orden
  if (d.orderNumber && d.orderNumber !== o.orderNumber && (await serviceOrderRepository.findByOrderNumber(d.orderNumber))) {
    throw conflict(`Ya existe la orden N° ${d.orderNumber}`);
  }
  // Si cambia el estado a Completada y no tenía fecha de finalización, se asigna la fecha actual
  if (d.status === 'Completada' && !o.completedDate && d.completedDate === undefined) {
    d.completedDate = todayAR();
  }
  await serviceOrderRepository.runTransaction(async (transaction) => {
    const technicianIds = await resolveReferences(body, d, transaction);
    await serviceOrderRepository.update(o, d, { transaction });
    if (technicianIds) await serviceOrderRepository.setTechnicians(o, technicianIds, transaction);
    // Reemplaza la lista completa de productos aplicados si se envió en el cuerpo
    if (Array.isArray(body.appliedProducts)) {
      await serviceOrderRepository.replaceAppliedProducts(o.id, body.appliedProducts.map(detailRow), transaction);
    }
  });
  return serializeServiceOrder(await serviceOrderRepository.findByIdFull(o.id));
};

// Planilla de evaluación post-tratamiento + satisfacción del cliente (para el tablero CUU06).
export const saveServiceOrderEvaluation = async (id, body = {}) => {
  const o = await serviceOrderRepository.findById(id);
  if (!o) throw notFound('Orden de servicio');
  // Procesa hasta un máximo de 10 fotografías adjuntas
  const photos = Array.isArray(body.photos)
    ? body.photos.slice(0, 10).map((f, i) => image(typeof f === 'object' ? f?.url ?? f?.data : f, `photos[${i}]`))
    : undefined;
  // Número propio de la evaluación (el de la planilla): obligatorio y único.
  const evaluationNumber = text(body.evaluationNumber, 'evaluationNumber', 30);
  if (!evaluationNumber) throw badRequest('Ingresá el número de evaluación', { evaluationNumber: 'required' });
  // Construcción del payload de la evaluación con validaciones de tipos y rangos
  const payload = {
    serviceOrderId: o.id,
    evaluationNumber,
    evaluationDate: parseDate(body.evaluationDate, 'evaluationDate') || todayAR(),
    grainCondition: text(body.grainCondition, 'grainCondition', 5) || 'A',
    samplingPoint: text(body.samplingPoint, 'samplingPoint', 150) || 'Superficie',
    result: oneOf(body.result || 'Sin insectos vivos', EVALUATION_RESULTS, 'result'),
    ppmPH3: number(body.ppmPH3, 'ppmPH3', { min: 0 }),
    notes: text(body.notes, 'notes', 10000) ?? null,
    recommendations: text(body.recommendations, 'recommendations', 10000) ?? null,
    details: Array.isArray(body.details) ? JSON.stringify(body.details).slice(0, 2_000_000) : text(body.details, 'details', 2_000_000) ?? null,
    photos: photos ? JSON.stringify(photos.filter(Boolean)) : null,
    customerSignature: image(body.customerSignature, 'customerSignature') ?? null,
    technicianSignature: image(body.technicianSignature, 'technicianSignature') ?? null,
    customerSatisfaction: number(body.customerSatisfaction, 'customerSatisfaction', { integer: true, min: 1, max: 5 }),
    customerComment: text(body.customerComment, 'customerComment', 2000) ?? null,
  };
  await serviceOrderRepository.runTransaction(async (transaction) => {
    // Comprueba que no haya otra orden usando el mismo número de evaluación
    if (await serviceOrderRepository.findEvaluationByNumber(evaluationNumber, o.id, transaction)) {
      throw conflict(`Ya existe otra evaluación con el número ${evaluationNumber}`, { fields: { evaluationNumber: 'duplicate' } });
    }
    // Si ya existía evaluación se actualiza; de lo contrario se crea una nueva
    const ev = await serviceOrderRepository.findEvaluationByOrderId(o.id, transaction);
    if (ev) await serviceOrderRepository.updateEvaluationByOrderId(o.id, payload, transaction);
    else await serviceOrderRepository.createEvaluation(payload, transaction);
    // Si la orden estaba pendiente o en ejecución, se transiciona automáticamente a Completada
    if (o.status === 'Programada' || o.status === 'En Ejecución') {
      await serviceOrderRepository.update(o, { status: 'Completada', completedDate: o.completedDate || payload.evaluationDate }, { transaction });
    }
  });
  return serializeServiceOrder(await serviceOrderRepository.findByIdFull(o.id));
};

// Baja lógica: la orden deja de verse (y de contar en el tablero) pero se puede restaurar.
export const removeServiceOrder = async (id) => {
  const o = await serviceOrderRepository.findById(id);
  if (!o) throw notFound('Orden de servicio');
  await serviceOrderRepository.destroy(o);
  return { message: 'Orden de servicio dada de baja' };
};

/**
 * Restaura una orden de servicio previamente dada de baja de manera lógica.
 * 
 * @param {number} id - ID de la orden a restaurar.
 * @throws {NotFoundError} Si no se encuentra la orden.
 * @returns {Promise<Object>} Orden de servicio restaurada y serializada.
 */
export const restoreServiceOrder = async (id) => {
  const o = await serviceOrderRepository.findById(id, { paranoid: false });
  if (!o) throw notFound('Orden de servicio');
  await serviceOrderRepository.restore(o);
  return serializeServiceOrder(o);
};
