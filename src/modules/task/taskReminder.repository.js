/**
 * @file taskReminder.repository.js
 * @description Acceso a la cola de mails de tareas (`task_reminders`).
 */
import { Op, col, fn, literal, where } from 'sequelize';
import {
  sequelize, TaskReminder, Task, TaskAssignee, User, Company, Contact, GoogleAccount,
} from '../../shared/models/index.js';

export const findByTask = (taskId, options = {}) => TaskReminder.findAll({ where: { taskId }, ...options });

export const createMany = (rows, options = {}) => TaskReminder.bulkCreate(rows, { ignoreDuplicates: true, ...options });

export const updateMany = (values, ids, options = {}) =>
  (ids.length ? TaskReminder.update(values, { where: { id: { [Op.in]: ids } }, ...options }) : null);

export const update = (row, values) => row.update(values);

/** Personas asignadas a la tarea, con los datos que hacen falta para avisarles. */
export const findAssignees = (taskId, options = {}) =>
  TaskAssignee.findAll({
    where: { taskId },
    include: [{ model: User, as: 'user', attributes: ['idUser', 'fullName', 'email', 'accountStatus'] }],
    ...options,
  });

/** Filas pendientes cuyo momento de envío (o de reintento) ya llegó, las más nuevas primero. */
export const findDue = (now, limit) =>
  TaskReminder.findAll({
    where: { [Op.and]: [{ status: 'Pendiente' }, where(fn('COALESCE', col('next_attempt_at'), col('remind_at')), Op.lte, now)] },
    order: [['remindAt', 'DESC'], ['id', 'DESC']],
    limit,
  });

/**
 * Reserva una fila para enviarla. El UPDATE está condicionado al estado: si dos procesos la
 * quieren a la vez, solo uno la obtiene.
 * @returns {Promise<boolean>} True si la reservó este proceso.
 */
export const claim = async (id, now) => {
  const [n] = await TaskReminder.update(
    { status: 'Enviando', lockedAt: now, attempts: literal('attempts + 1') },
    { where: { id, status: 'Pendiente' } }
  );
  return n === 1;
};

/** Devuelve a la cola las filas que quedaron reservadas por un proceso que se cortó. */
export const releaseStale = (before) =>
  TaskReminder.update({ status: 'Pendiente', lockedAt: null }, { where: { status: 'Enviando', lockedAt: { [Op.lt]: before } } });

/** Fila con la tarea y la persona, leídas en el momento del envío. */
export const findFull = (id) =>
  TaskReminder.findByPk(id, {
    include: [
      {
        model: Task, as: 'task',
        include: [
          { model: Company, as: 'company', attributes: ['legalName'], paranoid: false },
          { model: Contact, as: 'contact', attributes: ['fullName'], paranoid: false },
          { model: User, as: 'createdBy', attributes: ['idUser', 'fullName'] },
        ],
      },
      {
        model: User, as: 'user', attributes: ['idUser', 'fullName', 'email', 'role', 'accountStatus'],
        include: [{ model: GoogleAccount, as: 'googleAccount', attributes: ['userId', 'status'] }],
      },
    ],
  });

export const isAssigned = async (taskId, userId) => (await TaskAssignee.count({ where: { taskId, userId } })) > 0;

/** Ejecuta `fn` en un punto de guardado: si falla, se deshace solo eso y no la tarea. */
export const runSavepoint = (transaction, work) => sequelize.transaction({ transaction }, work);
