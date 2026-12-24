/**
 * @file taskReminder.service.js
 * @description Recordatorios de tareas por mail: qué avisos corresponden a cada tarea, cómo se
 * programan en la cola (`task_reminders`) y el barrido que los envía.
 *
 * El barrido lo disparan el cron de Hostinger (POST /api/jobs/task-reminders) y, mientras la app
 * está despierta, node-cron. Pueden coincidir sin duplicar envíos: cada fila se reserva antes.
 */
import { randomUUID } from 'node:crypto';
import { env } from '../../shared/config/env.js';
import * as mailRepository from '../../shared/repositories/mail.repository.js';
import { assignedEmail, reminderEmail } from '../../shared/templates/taskEmails.js';
import { badRequest } from '../../shared/utils/http.js';
import { createNotification } from '../notification/notification.service.js';
import * as reminderRepository from './taskReminder.repository.js';
import { DEFAULT_OFFSETS, REMINDER_OPTIONS, deadline, dueText, hasTime, remindAt } from './taskDates.js';

/** Espera antes de cada reintento, en minutos */
const RETRY_MINUTES = [5, 15, 60, 60];
const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;
/** Una fila reservada hace más de esto quedó de un proceso que se cortó */
const STALE_MS = 10 * 60000;
const BATCH = 100;

/**
 * Valida los avisos que llegan del formulario.
 * @param {*} value - Lista de minutos, [] (sin aviso) o undefined/null (no se eligió).
 * @returns {string|null|undefined} Texto para `tasks.reminder_offsets`; undefined = no tocar.
 */
export const parseOffsets = (value) => {
  if (value === undefined || value === null) return undefined;
  const list = Array.isArray(value) ? [...new Set(value.map(Number))] : null;
  if (!list || list.some((n) => !REMINDER_OPTIONS.includes(n))) {
    throw badRequest('Los recordatorios elegidos no son válidos', { reminderOffsets: 'notAllowed' });
  }
  return list.sort((a, b) => b - a).join(',');
};

/** Avisos de una tarea, en minutos. */
export const offsetsOf = (task) => {
  if (task.reminderOffsets === null || task.reminderOffsets === undefined) return DEFAULT_OFFSETS;
  return task.reminderOffsets.split(',').filter(Boolean).map(Number);
};

/** Identifica un aviso: misma persona, misma anticipación y mismo vencimiento. */
const keyOf = (task, userId, offset) => `R:${task.id}:${userId}:${offset}:${remindAt(task, offset).toISOString().slice(0, 16)}`;

/**
 * Deja la cola de acuerdo con la tarea: programa lo que falta y cancela lo que ya no corresponde.
 * Se puede llamar las veces que haga falta con el mismo resultado.
 *
 * @param {Object} task - Tarea ya guardada.
 * @param {Object} transaction - Transacción en curso.
 * @returns {Promise<{ scheduled: number[], omitted: Array<{ offset: number, reason: string }> }>}
 */
const reconcile = async (task, transaction) => {
  const now = new Date();
  const active = task.status === 'Pendiente' && Boolean(task.dueDate);
  const usable = active ? offsetsOf(task).filter((o) => o >= 1440 || hasTime(task)) : [];
  const omitted = active ? offsetsOf(task).filter((o) => !usable.includes(o)).map((offset) => ({ offset, reason: 'needsTime' })) : [];
  const assignees = await reminderRepository.findAssignees(task.id, { transaction });
  const users = assignees.filter((a) => a.user?.accountStatus === 'Activo').map((a) => a.userId);

  const wanted = new Map();
  for (const userId of users) for (const offset of usable) wanted.set(keyOf(task, userId, offset), { userId, offset });

  const existing = await reminderRepository.findByTask(task.id, { transaction });
  const obsolete = existing.filter((r) => r.status === 'Pendiente'
    && (r.kind === 'Asignacion' ? task.status !== 'Pendiente' || !users.includes(r.userId) : !wanted.has(r.dedupeKey)));
  await reminderRepository.updateMany({ status: 'Cancelado', nextAttemptAt: null }, obsolete.map((r) => r.id), { transaction });

  const byKey = new Map(existing.map((r) => [r.dedupeKey, r]));
  const future = ({ offset }) => remindAt(task, offset) > now;
  const revive = [];
  const create = [];
  for (const [dedupeKey, w] of wanted) {
    if (!future(w)) continue;
    const row = byKey.get(dedupeKey);
    if (!row) create.push({ taskId: task.id, userId: w.userId, kind: 'Recordatorio', offsetMinutes: w.offset, remindAt: remindAt(task, w.offset), dedupeKey });
    // Volvió a corresponder (por ejemplo, se reabrió la tarea).
    else if (['Cancelado', 'Omitido', 'Fallido'].includes(row.status)) revive.push(row.id);
  }
  await reminderRepository.updateMany({ status: 'Pendiente', attempts: 0, nextAttemptAt: null, lastError: null }, revive, { transaction });
  if (create.length) await reminderRepository.createMany(create, { transaction });

  // Un aviso cuya hora ya pasó no se programa. No se informa si ya se había enviado.
  const handled = new Set(existing.filter((r) => ['Enviado', 'Enviando'].includes(r.status)).map((r) => r.dedupeKey));
  for (const offset of usable) {
    if (!future({ offset }) && !users.some((u) => handled.has(keyOf(task, u, offset)))) omitted.push({ offset, reason: 'past' });
  }
  return { scheduled: usable.filter((offset) => future({ offset })), omitted };
};

/**
 * Programa los avisos dentro de la transacción de la tarea. Si algo falla, la tarea se guarda
 * igual y el resultado lo indica con `error: true`.
 *
 * @param {Object} task - Tarea.
 * @param {Object} transaction - Transacción en curso.
 * @param {{ assigned?: string[] }} [options] - Personas a las que mandar el mail de asignación.
 */
export const scheduleReminders = async (task, transaction, { assigned = [] } = {}) => {
  try {
    return await reminderRepository.runSavepoint(transaction, async (t) => {
      const result = await reconcile(task, t);
      if (env.taskAssignedEmail && assigned.length && task.status === 'Pendiente') {
        await reminderRepository.createMany(assigned.map((userId) => ({
          taskId: task.id, userId, kind: 'Asignacion', remindAt: new Date(Date.now() - 1000), dedupeKey: `A:${task.id}:${userId}:${randomUUID()}`,
        })), { transaction: t });
      }
      return result;
    });
  } catch (err) {
    console.error(`[recordatorios] No se pudieron programar los avisos de la tarea ${task.id}:`, err.message);
    return { scheduled: [], omitted: [], error: true };
  }
};

/** Avisa dentro del CRM cuando el mail no puede salir. */
const notifyInApp = (row) =>
  createNotification(row.userId, 'tarea_recordatorio', `Vence ${dueText(row.task)}: ${row.task.title || 'Tarea'}`, 'tarea', row.taskId);

/** Envía una fila ya reservada. Devuelve el estado en el que quedó. */
const deliver = async (row) => {
  const { task, user } = row;
  const isReminder = row.kind === 'Recordatorio';
  const finish = async (status, lastError = null) => {
    await reminderRepository.update(row, { status, lastError, lockedAt: null, nextAttemptAt: null, ...(status === 'Enviado' ? { sentAt: new Date() } : {}) });
    return status;
  };

  // Se vuelve a mirar todo: la tarea pudo cambiar después de programar el aviso.
  if (!task || task.status !== 'Pendiente' || user?.accountStatus !== 'Activo' || !(await reminderRepository.isAssigned(row.taskId, row.userId))) {
    return finish('Cancelado');
  }
  if (isReminder && !(deadline(task) > new Date())) return finish('Omitido', 'La tarea ya venció');

  if (!user.email || !mailRepository.isEmailConfigured()) {
    if (isReminder) await notifyInApp(row);
    return finish('Omitido', user.email ? 'SMTP sin configurar' : 'El usuario no tiene email');
  }

  const build = isReminder ? reminderEmail : assignedEmail;
  const result = await mailRepository.sendMail({
    to: user.email,
    ...build(task, user, { addToCalendar: user.googleAccount?.status !== 'Conectada' }),
  });
  if (result.success) return finish('Enviado');

  const lastError = String(result.error || result.reason).slice(0, 255);
  if (row.attempts >= MAX_ATTEMPTS) {
    if (isReminder) await notifyInApp(row);
    return finish('Fallido', lastError);
  }
  await reminderRepository.update(row, {
    status: 'Pendiente', lastError, lockedAt: null, nextAttemptAt: new Date(Date.now() + RETRY_MINUTES[row.attempts - 1] * 60000),
  });
  return 'Pendiente';
};

let running = false;

/**
 * Envía los mails cuyo momento llegó.
 * @returns {Promise<Object>} Cantidad de filas por estado final.
 */
export const runReminderSweep = async () => {
  if (!env.taskIntegrations) return { disabled: true };
  if (running) return { running: true };
  running = true;
  const summary = {};
  const add = (status) => { summary[status] = (summary[status] || 0) + 1; };
  try {
    const now = new Date();
    await reminderRepository.releaseStale(new Date(now.getTime() - STALE_MS));
    // Si se juntaron varios avisos de la misma tarea (la app estuvo caída), sale solo el último.
    const seen = new Set();
    for (const candidate of await reminderRepository.findDue(now, BATCH)) {
      if (!(await reminderRepository.claim(candidate.id, now))) continue;
      const row = await reminderRepository.findFull(candidate.id);
      if (!row) continue;
      const group = `${row.taskId}:${row.userId}`;
      if (row.kind === 'Recordatorio' && seen.has(group)) {
        await reminderRepository.update(row, { status: 'Omitido', lastError: 'Reemplazado por un aviso posterior', lockedAt: null, nextAttemptAt: null });
        add('Omitido');
        continue;
      }
      if (row.kind === 'Recordatorio') seen.add(group);
      try {
        add(await deliver(row));
      } catch (err) {
        // La fila queda reservada y vuelve a la cola a los 10 minutos.
        console.error(`[recordatorios] Error con el aviso ${row.id}:`, err.message);
        add('Error');
      }
    }
  } finally {
    running = false;
  }
  if (Object.keys(summary).length) console.log('[recordatorios]', JSON.stringify(summary));
  return summary;
};
