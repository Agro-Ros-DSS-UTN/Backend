/**
 * @file index.js (shared/models)
 * @description Punto central de definición y registro de asociaciones entre modelos de Sequelize.
 * 
 * Centraliza la inicialización de relaciones del Modelo de Dominio v2 (diagramado en docs/DiagramaMD-DSS-v2.1.drawio).
 * 
 * Reglas de arquitectura:
 *  - Cada entidad está definida y mapeada en su propio archivo dentro de `src/modules/<entidad>/<tabla>.entity.js`.
 *  - Todas las claves foráneas e integridad referencial (ON DELETE, ON UPDATE) son gestionadas
 *    directamente por la base de datos a través de migraciones SQL (ver migración 0009).
 *  - En Sequelize se utiliza `{ constraints: false }` (`nc`) para declarar relaciones puramente a nivel de ORM
 *    sin permitir que Sequelize altere o intente recrear las restricciones en la base de datos.
 *  - Se exportan la instancia de conexión `sequelize` y todos los modelos para su uso global en servicios y repositorios.
 */

// Modelo de dominio v2 (ver docs/DiagramaMD-DSS-v2.1.drawio).
// Las reglas ON DELETE de la base las define la migración 0009; acá se declaran
// las asociaciones con `constraints: false` para que Sequelize nunca intente
// crear o alterar FKs por su cuenta.
// Cada tabla tiene su propio archivo entity (src/modules/<entidad>/<tabla>.entity.js).
import sequelize from '../config/database.js';
import User from '../../modules/user/user.entity.js';
import { UserLocality } from '../../modules/user/userLocality.entity.js';
import { Province } from '../../modules/province/province.entity.js';
import { Locality } from '../../modules/locality/locality.entity.js';
import { Company } from '../../modules/company/company.entity.js';
import { CompanyCrop } from '../../modules/company/companyCrop.entity.js';
import { Crop } from '../../modules/crop/crop.entity.js';
import { Contact } from '../../modules/contact/contact.entity.js';
import { ContactPhone } from '../../modules/contact/contactPhone.entity.js';
import { Employee } from '../../modules/employee/employee.entity.js';
import { ProductLine } from '../../modules/product-line/productLine.entity.js';
import { CatalogItem } from '../../modules/catalog-item/catalogItem.entity.js';
import { Opportunity } from '../../modules/opportunity/opportunity.entity.js';
import { OpportunityItem } from '../../modules/opportunity/opportunityItem.entity.js';
import { Promotion } from '../../modules/promotion/promotion.entity.js';
import { PromotionItem } from '../../modules/promotion/promotionItem.entity.js';
import { Activity } from '../../modules/activity/activity.entity.js';
import { Attachment } from '../../modules/activity/attachment.entity.js';
import { Task } from '../../modules/task/task.entity.js';
import { TaskAssignee } from '../../modules/task/taskAssignee.entity.js';
import { TaskReminder } from '../../modules/task/taskReminder.entity.js';
import { CalendarEventDeletion } from '../../modules/task/calendarEventDeletion.entity.js';
import { GoogleAccount } from '../../modules/google-account/googleAccount.entity.js';
import { Roadmap } from '../../modules/roadmap/roadmap.entity.js';
import { RoadmapStop } from '../../modules/roadmap/roadmapStop.entity.js';
import { Objective } from '../../modules/objective/objective.entity.js';
import { ObjectiveCompany } from '../../modules/objective/objectiveCompany.entity.js';
import { ObjectiveItem } from '../../modules/objective/objectiveItem.entity.js';
import { ObjectivePromotion } from '../../modules/objective/objectivePromotion.entity.js';
import { InternalNote } from '../../modules/internal-note/internalNote.entity.js';
import { Notification } from '../../modules/notification/notification.entity.js';
import { ServiceOrder } from '../../modules/service-order/serviceOrder.entity.js';
import { ServiceOrderEmployee } from '../../modules/service-order/serviceOrderEmployee.entity.js';
import { AppliedProduct } from '../../modules/service-order/appliedProduct.entity.js';
import { ServiceEvaluation } from '../../modules/service-order/serviceEvaluation.entity.js';

/**
 * Configuración compartida para desactivar la creación de restricciones FK automáticas en Sequelize.
 */
const nc = { constraints: false };

// ── Territorio ──
// Relación 1:N entre Provincia y Localidades pertenecientes
Province.hasMany(Locality, { foreignKey: 'provinceId', as: 'localities', ...nc });
Locality.belongsTo(Province, { foreignKey: 'provinceId', as: 'province', ...nc });

// Relación N:M entre Vendedores (User) y Localidades asignadas a su zona de cobertura
User.belongsToMany(Locality, { through: UserLocality, foreignKey: 'userId', otherKey: 'localityId', as: 'zone', ...nc });
Locality.belongsToMany(User, { through: UserLocality, foreignKey: 'localityId', otherKey: 'userId', as: 'sellers', ...nc });

// ── Empresas y contactos ──
// Ubicación geográfica de la empresa/productor/cliente
Locality.hasMany(Company, { foreignKey: 'localityId', as: 'companies', ...nc });
Company.belongsTo(Locality, { foreignKey: 'localityId', as: 'locality', ...nc });

// Estructura jerárquica de empresas (casa central vs sucursales/filiales)
Company.hasMany(Company, { foreignKey: 'parentCompanyId', as: 'branches', ...nc });
Company.belongsTo(Company, { foreignKey: 'parentCompanyId', as: 'parentCompany', ...nc });

// Usuario que dio de alta la empresa en el sistema
Company.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy', ...nc });

// Tipos de cultivos que maneja la empresa (relación N:M)
Company.belongsToMany(Crop, { through: CompanyCrop, foreignKey: 'companyId', otherKey: 'cropId', as: 'crops', ...nc });
Crop.belongsToMany(Company, { through: CompanyCrop, foreignKey: 'cropId', otherKey: 'companyId', as: 'companies', ...nc });

// Contactos personales o comerciales asociados a una empresa
Company.hasMany(Contact, { foreignKey: 'companyId', as: 'contacts', ...nc });
Contact.belongsTo(Company, { foreignKey: 'companyId', as: 'company', ...nc });

// Números de teléfono asociados a un contacto puntual
Contact.hasMany(ContactPhone, { foreignKey: 'contactId', as: 'phones', ...nc });
ContactPhone.belongsTo(Contact, { foreignKey: 'contactId', ...nc });

// ── Catálogo ──
// Agrupación de productos y servicios por líneas comerciales (ej. Herbicidas, Fertilizantes, Servicios Urbanos)
ProductLine.hasMany(CatalogItem, { foreignKey: 'productLineId', as: 'items', ...nc });
CatalogItem.belongsTo(ProductLine, { foreignKey: 'productLineId', as: 'productLine', ...nc });

// ── Gestión comercial ──
// Oportunidades comerciales vinculadas a una empresa cliente
Company.hasMany(Opportunity, { foreignKey: 'companyId', as: 'opportunities', ...nc });
Opportunity.belongsTo(Company, { foreignKey: 'companyId', as: 'company', ...nc });

// Vendedor responsable/propietario de la oportunidad
Opportunity.belongsTo(User, { foreignKey: 'userId', as: 'owner', ...nc });
User.hasMany(Opportunity, { foreignKey: 'userId', as: 'opportunities', ...nc });

// Contacto principal de la empresa involucrado en la negociación
Opportunity.belongsTo(Contact, { foreignKey: 'contactId', as: 'contact', ...nc });

// Ítems del catálogo (productos o servicios cotizados) que componen la oportunidad
Opportunity.belongsToMany(CatalogItem, { through: OpportunityItem, foreignKey: 'opportunityId', otherKey: 'itemId', as: 'items', ...nc });
CatalogItem.belongsToMany(Opportunity, { through: OpportunityItem, foreignKey: 'itemId', otherKey: 'opportunityId', as: 'opportunities', ...nc });

// Actividades comerciales (llamadas, visitas, reuniones) registradas en el marco de una oportunidad
Opportunity.hasMany(Activity, { foreignKey: 'opportunityId', as: 'activities', ...nc });
Activity.belongsTo(Opportunity, { foreignKey: 'opportunityId', as: 'opportunity', ...nc });

// Usuario autor que registró la actividad comercial
Activity.belongsTo(User, { foreignKey: 'userId', as: 'author', ...nc });
User.hasMany(Activity, { foreignKey: 'userId', as: 'activities', ...nc });

// Archivos adjuntos (fotos, documentos, audios) vinculados a una actividad
Activity.hasMany(Attachment, { foreignKey: 'activityId', as: 'attachments', ...nc });
Attachment.belongsTo(Activity, { foreignKey: 'activityId', as: 'activity', ...nc });

// Tareas derivadas o coordinadas a partir de una actividad realizada
Activity.hasMany(Task, { foreignKey: 'activityId', as: 'tasks', ...nc });
Task.belongsTo(Activity, { foreignKey: 'activityId', as: 'activity', ...nc });

// Vinculación opcional directa de tareas a empresas o contactos específicos
Task.belongsTo(Company, { foreignKey: 'companyId', as: 'company', ...nc });
Task.belongsTo(Contact, { foreignKey: 'contactId', as: 'contact', ...nc });

// Auditoría de creación y completitud de tareas
Task.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy', ...nc });
Task.belongsTo(User, { foreignKey: 'completedById', as: 'completedBy', ...nc });

// Asignación de tareas a uno o múltiples usuarios responsables
Task.hasMany(TaskAssignee, { foreignKey: 'taskId', as: 'assignments', ...nc });
TaskAssignee.belongsTo(Task, { foreignKey: 'taskId', as: 'task', ...nc });
TaskAssignee.belongsTo(User, { foreignKey: 'userId', as: 'user', ...nc });
User.hasMany(TaskAssignee, { foreignKey: 'userId', as: 'assignments', ...nc });

// Cola de mails de tareas y conexión de cada usuario con su Google Calendar
Task.hasMany(TaskReminder, { foreignKey: 'taskId', as: 'reminders', ...nc });
TaskReminder.belongsTo(Task, { foreignKey: 'taskId', as: 'task', ...nc });
TaskReminder.belongsTo(User, { foreignKey: 'userId', as: 'user', ...nc });
User.hasOne(GoogleAccount, { foreignKey: 'userId', as: 'googleAccount', ...nc });
GoogleAccount.belongsTo(User, { foreignKey: 'userId', as: 'user', ...nc });

// ── Planificación ──
// Hojas de ruta / Itinerarios de visitas de vendedores
Roadmap.belongsTo(User, { foreignKey: 'userId', as: 'assigned', ...nc });
Roadmap.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy', ...nc });

// Paradas/visitas programadas dentro de una hoja de ruta
Roadmap.hasMany(RoadmapStop, { foreignKey: 'roadmapId', as: 'stops', ...nc });
RoadmapStop.belongsTo(Roadmap, { foreignKey: 'roadmapId', as: 'roadmap', ...nc });
RoadmapStop.belongsTo(Company, { foreignKey: 'companyId', as: 'company', ...nc });

// Actividad concreta realizada como cumplimiento de una parada de hoja de ruta
RoadmapStop.hasOne(Activity, { foreignKey: 'roadmapStopId', as: 'activity', ...nc });
Activity.belongsTo(RoadmapStop, { foreignKey: 'roadmapStopId', as: 'stop', ...nc });

// Objetivos comerciales asignados a vendedores
Objective.belongsTo(User, { foreignKey: 'userId', as: 'seller', ...nc });
Objective.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy', ...nc });
User.hasMany(Objective, { foreignKey: 'userId', as: 'objectives', ...nc });

// Empresas meta alcanzadas por un objetivo comercial
Objective.belongsToMany(Company, { through: ObjectiveCompany, foreignKey: 'objectiveId', otherKey: 'companyId', as: 'companies', ...nc });
Company.belongsToMany(Objective, { through: ObjectiveCompany, foreignKey: 'companyId', otherKey: 'objectiveId', as: 'objectives', ...nc });

// Ítems de catálogo meta involucrados en un objetivo comercial
Objective.belongsToMany(CatalogItem, { through: ObjectiveItem, foreignKey: 'objectiveId', otherKey: 'itemId', as: 'items', ...nc });

// Promociones comerciales vinculadas a un objetivo
Objective.belongsToMany(Promotion, { through: ObjectivePromotion, foreignKey: 'objectiveId', otherKey: 'promotionId', as: 'promotions', ...nc });
Promotion.belongsToMany(Objective, { through: ObjectivePromotion, foreignKey: 'promotionId', otherKey: 'objectiveId', as: 'objectives', ...nc });

// Artículos del catálogo bonificados o contemplados en promociones
Promotion.belongsToMany(CatalogItem, { through: PromotionItem, foreignKey: 'promotionId', otherKey: 'itemId', as: 'items', ...nc });
CatalogItem.belongsToMany(Promotion, { through: PromotionItem, foreignKey: 'itemId', otherKey: 'promotionId', as: 'promotions', ...nc });

// Notas internas del equipo y notificaciones del sistema asociadas a usuarios
InternalNote.belongsTo(User, { foreignKey: 'userId', as: 'author', ...nc });
Notification.belongsTo(User, { foreignKey: 'userId', as: 'user', ...nc });

// ── Servicios de control de plagas ──
// Órdenes de servicio técnico o desinfección solicitadas por clientes
Company.hasMany(ServiceOrder, { foreignKey: 'companyId', as: 'serviceOrders', ...nc });
ServiceOrder.belongsTo(Company, { foreignKey: 'companyId', as: 'company', ...nc });

// Tipo de servicio del catálogo a ejecutar (ej. Fumigación, Desratización)
ServiceOrder.belongsTo(CatalogItem, { foreignKey: 'serviceId', as: 'service', ...nc });

// Vinculación opcional con la oportunidad comercial que originó la contratación
ServiceOrder.belongsTo(Opportunity, { foreignKey: 'opportunityId', as: 'opportunity', ...nc });
Opportunity.hasMany(ServiceOrder, { foreignKey: 'opportunityId', as: 'serviceOrders', ...nc });

// Usuario administrativo o comercial que cargó la orden de servicio
ServiceOrder.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy', ...nc });

// Técnicos / empleados de campo asignados a la ejecución del servicio
ServiceOrder.belongsToMany(Employee, { through: ServiceOrderEmployee, foreignKey: 'serviceOrderId', otherKey: 'employeeId', as: 'technicians', ...nc });
Employee.belongsToMany(ServiceOrder, { through: ServiceOrderEmployee, foreignKey: 'employeeId', otherKey: 'serviceOrderId', as: 'orders', ...nc });

// Productos químicos o insumos consumidos/aplicados durante la ejecución
ServiceOrder.hasMany(AppliedProduct, { foreignKey: 'serviceOrderId', as: 'appliedProducts', ...nc });
AppliedProduct.belongsTo(ServiceOrder, { foreignKey: 'serviceOrderId', ...nc });
AppliedProduct.belongsTo(CatalogItem, { foreignKey: 'itemId', as: 'item', ...nc });

// Evaluación de satisfacción y calidad completada tras finalizar el servicio
ServiceOrder.hasOne(ServiceEvaluation, { foreignKey: 'serviceOrderId', as: 'evaluation', ...nc });
ServiceEvaluation.belongsTo(ServiceOrder, { foreignKey: 'serviceOrderId', ...nc });

// Visitas técnicas registradas en el historial de actividades asociadas a la orden
ServiceOrder.hasMany(Activity, { foreignKey: 'serviceOrderId', as: 'technicalVisits', ...nc });
Activity.belongsTo(ServiceOrder, { foreignKey: 'serviceOrderId', as: 'serviceOrder', ...nc });

// Documentación fotográfica o certificados adjuntos a la orden de servicio
ServiceOrder.hasMany(Attachment, { foreignKey: 'serviceOrderId', as: 'attachments', ...nc });
Attachment.belongsTo(ServiceOrder, { foreignKey: 'serviceOrderId', as: 'serviceOrder', ...nc });

// Exportación unificada de Sequelize y todas las entidades del modelo de datos
export {
  sequelize,
  User, Province, Locality, UserLocality,
  Company, Crop, CompanyCrop, Contact, ContactPhone,
  ProductLine, CatalogItem,
  Opportunity, OpportunityItem, Activity, Attachment, Task, TaskAssignee,
  TaskReminder, CalendarEventDeletion, GoogleAccount,
  Roadmap, RoadmapStop, Objective, ObjectiveCompany, ObjectiveItem, ObjectivePromotion,
  Promotion, PromotionItem, InternalNote, Notification,
  Employee, ServiceOrder, ServiceOrderEmployee, AppliedProduct, ServiceEvaluation,
};
