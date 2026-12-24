/**
 * @file taskCalendar.repository.js
 * @description Datos que necesita la sincronización de tareas con Google Calendar: asignaciones
 * con su evento, y la cola de eventos por borrar.
 */
import { Op, literal } from 'sequelize';
import {
  TaskAssignee, Task, User, Company, Contact, GoogleAccount, CalendarEventDeletion,
} from '../../shared/models/index.js';

const connectedUser = {
  model: User, as: 'user', attributes: ['idUser', 'fullName', 'accountStatus'], required: true, where: { accountStatus: 'Activo' },
  include: [{ model: GoogleAccount, as: 'googleAccount', required: true, where: { status: 'Conectada' } }],
};

/** Asignación con todo lo que lleva el evento. Null si la persona no tiene Google conectado. */
export const findAssignmentForSync = (id) =>
  TaskAssignee.findByPk(id, {
    include: [
      connectedUser,
      {
        model: Task, as: 'task', required: true,
        include: [
          { model: Company, as: 'company', attributes: ['legalName'], paranoid: false },
          { model: Contact, as: 'contact', attributes: ['fullName'], paranoid: false },
          { model: TaskAssignee, as: 'assignments', attributes: ['id', 'userId'], include: [{ model: User, as: 'user', attributes: ['idUser', 'fullName'] }] },
        ],
      },
    ],
  });

export const findAssignmentsByTask = (taskId, options = {}) =>
  TaskAssignee.findAll({
    where: { taskId },
    include: [{ model: User, as: 'user', attributes: ['idUser', 'fullName', 'accountStatus'], include: [{ model: GoogleAccount, as: 'googleAccount' }] }],
    ...options,
  });

/** Asignaciones por sincronizar de personas conectadas. */
export const findPendingAssignmentIds = async (limit) =>
  (await TaskAssignee.findAll({
    where: { calendarSyncStatus: 'Pendiente' }, attributes: ['id'], include: [connectedUser], order: [['id', 'DESC']], limit,
  })).map((a) => a.id);

export const updateAssignments = (values, ids, options = {}) =>
  (ids.length ? TaskAssignee.update(values, { where: { id: { [Op.in]: ids } }, ...options }) : null);

/** Reserva el ID del evento antes de crearlo. Solo un proceso lo consigue. */
export const claimEventId = async (id, previous, next) => {
  const [n] = await TaskAssignee.update({ calendarEventId: next }, { where: { id, calendarEventId: previous } });
  return n === 1;
};

export const findActiveAssignmentIdsByUser = async (userId) =>
  (await TaskAssignee.findAll({
    where: { userId }, attributes: ['id'],
    include: [{ model: Task, as: 'task', attributes: ['id'], required: true, where: { status: 'Pendiente', dueDate: { [Op.ne]: null } } }],
  })).map((a) => a.id);

export const updateByUser = (userId, values, extraWhere = {}) => TaskAssignee.update(values, { where: { userId, ...extraWhere } });

// ── Eventos por borrar ──
export const queueDeletions = (rows, options = {}) => (rows.length ? CalendarEventDeletion.bulkCreate(rows, options) : null);
export const findDeletions = (limit, maxAttempts) =>
  CalendarEventDeletion.findAll({ where: { attempts: { [Op.lt]: maxAttempts } }, order: [['attempts', 'ASC'], ['id', 'ASC']], limit });
export const removeDeletion = (row) => row.destroy();
export const failDeletion = (row) => row.update({ attempts: literal('attempts + 1') });
export const removeDeletionsByUser = (userId) => CalendarEventDeletion.destroy({ where: { userId } });
