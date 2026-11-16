/**
 * @file serviceEvaluation.entity.js
 * @description Definición del modelo Sequelize para la entidad ServiceEvaluation (Evaluación de Servicio).
 * Representa la inspección o evaluación posterior a la ejecución de una orden de servicio para determinar
 * la eficacia del tratamiento, medir niveles residuales de gas (PH3/fosfina), verificar la presencia de plagas,
 * y recabar firmas y nivel de satisfacción del cliente.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Resultados permitidos de la evaluación del tratamiento:
 * - 'Sin insectos vivos': Tratamiento completamente exitoso.
 * - 'Con insectos vivos': Se detectaron plagas activas.
 * - 'Seguimiento': Requiere nueva inspección o monitoreo continuo.
 * - 'Refumigación': Requiere repetir el tratamiento químico.
 */
export const EVALUATION_RESULTS = ['Sin insectos vivos', 'Con insectos vivos', 'Seguimiento', 'Refumigación'];

// Evaluación posterior de una orden de servicio (1:1). Tabla de detalle: la maneja
// el repository de órdenes de servicio. La eficacia (efectiva, parcial o ineficaz)
// es una regla de negocio: la calcula serviceOrder.service (efficacyOf).
// Clave primaria: (orden, número de evaluación). El número lo carga el usuario (es
// el de la planilla) y no se repite; el id autoincremental queda como columna única.
/**
 * Modelo Sequelize para la tabla 'service_evaluations'.
 */
export const ServiceEvaluation = sequelize.define('ServiceEvaluation', {
  // ID de la orden de servicio asociada (Parte 1 de la clave primaria compuesta)
  serviceOrderId: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },

  // Número identificador de la planilla de evaluación cargado por el usuario (Parte 2 de la clave primaria compuesta)
  evaluationNumber: { type: DataTypes.STRING(30), allowNull: false, primaryKey: true, defaultValue: '' },

  // Identificador autoincremental único auxiliar
  id: { type: DataTypes.INTEGER, allowNull: false, autoIncrement: true, unique: 'ux_service_evaluations_id' },

  // Fecha en que se llevó a cabo la evaluación en campo
  evaluationDate: { type: DataTypes.DATEONLY, allowNull: false, defaultValue: DataTypes.NOW },

  // Estado o calidad del grano al momento de evaluar (por ejemplo: grado 'A')
  grainCondition: { type: DataTypes.STRING(5), allowNull: false, defaultValue: 'A' },

  // Punto o sector de donde se extrajo la muestra (por ejemplo: 'Superficie', 'Fondo', 'Cono')
  samplingPoint: { type: DataTypes.STRING(150), allowNull: false, defaultValue: 'Superficie' },

  // Resultado técnico de la inspección, validado contra EVALUATION_RESULTS
  result: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'Sin insectos vivos', validate: { isIn: [EVALUATION_RESULTS] } },

  // Medición de concentración de gas fosfina (Fosfuro de Hidrógeno - PH3) en partes por millón
  ppmPH3: { type: DataTypes.DECIMAL(10, 2), allowNull: true, field: 'ppm_ph3' },

  // Observaciones y comentarios generales de la inspección
  notes: { type: DataTypes.TEXT, allowNull: true },

  // Recomendaciones técnicas y operativas para el cliente (hermeticidad, ventilación, etc.)
  recommendations: { type: DataTypes.TEXT, allowNull: true },

  // Información extendida o datos adicionales del detalle de la evaluación
  details: { type: DataTypes.TEXT('long'), allowNull: true },

  // Registro fotográfico o enlaces a imágenes de evidencia en campo
  photos: { type: DataTypes.TEXT('long'), allowNull: true },

  // Firma digitalizada del cliente o encargado de planta que recibe el servicio
  customerSignature: { type: DataTypes.TEXT('long'), allowNull: true },

  // Firma digitalizada del técnico o aplicador responsable
  technicianSignature: { type: DataTypes.TEXT('long'), allowNull: true },

  // Calificación del cliente sobre el servicio recibido (escala de 1 a 5 estrellas)
  customerSatisfaction: { type: DataTypes.INTEGER, allowNull: true, validate: { min: 1, max: 5 } },

  // Comentario o testimonio brindado por el cliente
  customerComment: { type: DataTypes.TEXT, allowNull: true },
}, { 
  // Nombre físico de la tabla en base de datos
  tableName: 'service_evaluations' 
});
