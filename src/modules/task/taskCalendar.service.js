/**
 * @file taskCalendar.service.js
 * @description Lleva las tareas al Google Calendar de cada persona asignada.
 *
 * Cada asignación tiene su evento en el calendario «Tareas CRM» de esa persona. Al guardar una
 * tarea, sus asignaciones quedan «Pendiente» en la misma transacción; después se sincronizan. Si
 * Google no responde, la tarea ya está guardada y el barrido lo reintenta.
 */
import { randomBytes } from 'node:crypto';
import { env } from '../../shared/config/env.js';
import * as googleCalendarRepository from '../../shared/repositories/googleCalendar.repository.js';
import * as googleAccountRepository from '../google-account/googleAccount.repository.js';
import { markForReconnect, refreshTokenOf } from '../google-account/googleAccount.service.js';
import * as taskCalendarRepository from './taskCalendar.repository.js';
import { hasTime, reminderBase } from './taskDates.js';
import { offsetsOf } from './taskReminder.service.js';

const TIME_ZONE = 'America/Argentina/Buenos_Aires';
/** Lo máximo que el alta de una tarea espera a Google */
const REQUEST_WAIT_MS = 5000;
const BATCH = 50;
const MAX_DELETE_ATTEMPTS = 20;

const enabled = () => env.taskIntegrations && googleCalendarRepository.isCalendarConfigured();

/** Ejecuta algo después de responder, sin que un error tire el servidor. */
export const runInBackground = (fn) => {
  setImmediate(() => Promise.resolve().then(fn).catch((err) => console.error('[calendar]', err.message)));
};

/** Los IDs de evento admiten solo a-v y 0-9: el hexadecimal entra. */
const newEventId = () => `crm${randomBytes(16).toString('hex')}`;

/** Arma el evento de Google para una tarea. */
export const buildEvent = (task) => {
  const done = task.status === 'Finalizada';
  const timed = hasTime(task);
  let start;
  let end;
  if (timed) {
    const from = reminderBase(task);
    start = { dateTime: from.toISOString(), date: null, timeZone: TIME_ZONE };
    end = { dateTime: new Date(from.getTime() + 3600000).toISOString(), date: null, timeZone: TIME_ZONE };
  } else {
    // Día completo. El fin es exclusivo.
    const next = new Date(new Date(`${task.dueDate}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
    start = { date: task.dueDate, dateTime: null };
    end = { date: next, dateTime: null };
  }
  const people = (task.assignments || []).map((a) => a.user?.fullName).filter(Boolean).join(', ');
  const description = [
    task.description && task.description !== task.title ? task.description : null,
    task.notes,
    [
      task.company?.legalName && `Empresa: ${task.company.legalName}`,
      task.contact?.fullName && `Contacto: ${task.contact.fullName}`,
      people && `Responsables: ${people}`,
      `Prioridad: ${task.priority}`,
    ].filter(Boolean).join('\n'),
    `Ver en el CRM: ${env.appUrl}/`,
  ].filter(Boolean).join('\n\n');

  // En un evento de día completo Google cuenta desde las 00:00: se descuentan 9 h para que suene a las 9:00.
  const minutes = done ? [] : offsetsOf(task).filter((o) => timed || o >= 1440).map((o) => (timed ? o : o - 540));
  return {
    summary: `${done ? '✓ ' : ''}${task.title || 'Tarea del CRM'}`,
    description,
    location: task.company?.legalName || '',
    start,
    end,
    // Si la persona lo había borrado de su calendario, vuelve a aparecer.
    status: 'confirmed',
    transparency: done || !timed ? 'transparent' : 'opaque',
    reminders: { useDefault: false, overrides: minutes.map((m) => ({ method: 'popup', minutes: m })) },
  };
};

/** Anota para borrar los eventos de unas asignaciones que se van a quitar. */
export const queueEventDeletions = async (assignments, transaction) => {
  const rows = [];
  for (const a of assignments.filter((x) => x.calendarEventId)) {
    const account = await googleAccountRepository.findByUser(a.userId);
    if (account?.calendarId) rows.push({ userId: a.userId, calendarId: account.calendarId, eventId: a.calendarEventId });
  }
  await taskCalendarRepository.queueDeletions(rows, { transaction });
};

/** Marca como pendientes las asignaciones de una tarea que tienen (o tuvieron) lugar en un calendario. */
export const markTaskPending = async (task, transaction) => {
  const assignments = await taskCalendarRepository.findAssignmentsByTask(task.id, { transaction });
  const wantsEvent = Boolean(task.dueDate) && task.status === 'Pendiente';
  const ids = assignments
    .filter((a) => ['Conectada', 'Reconectar'].includes(a.user?.googleAccount?.status))
    .filter((a) => wantsEvent || a.calendarEventId)
    .map((a) => a.id);
  await taskCalendarRepository.updateAssignments({ calendarSyncStatus: 'Pendiente', calendarSyncError: null }, ids, { transaction });
};

/** Crea o actualiza el evento. El ID se reserva en la base antes de crearlo para no duplicarlo. */
const upsertEvent = async (token, calendarId, assignment, event) => {
  if (assignment.calendarEventId) {
    try {
      await googleCalendarRepository.patchEvent(token, calendarId, assignment.calendarEventId, event);
      return true;
    } catch (err) {
      if (![404, 410].includes(googleCalendarRepository.errorStatus(err))) throw err;
    }
  }
  const id = newEventId();
  // Otro proceso está creando el evento de esta misma asignación: queda pendiente y se repasa después.
  if (!(await taskCalendarRepository.claimEventId(assignment.id, assignment.calendarEventId, id))) return false;
  await googleCalendarRepository.insertEvent(token, calendarId, id, event);
  return true;
};

/** Sincroniza una asignación. Devuelve su estado final. */
const syncAssignment = async (id) => {
  const a = await taskCalendarRepository.findAssignmentForSync(id);
  if (!a) return null;
  const { task } = a;
  const account = a.user.googleAccount;
  const save = async (calendarSyncStatus, calendarSyncError = null) => {
    await taskCalendarRepository.updateAssignments({ calendarSyncStatus, calendarSyncError }, [a.id]);
    return calendarSyncStatus;
  };
  try {
    const token = refreshTokenOf(account);
    if (!task.dueDate || task.status === 'Cancelada') {
      if (a.calendarEventId) {
        await googleCalendarRepository.deleteEvent(token, account.calendarId, a.calendarEventId);
        await taskCalendarRepository.claimEventId(a.id, a.calendarEventId, null);
      }
      return await save(null);
    }
    const event = buildEvent(task);
    try {
      return await save((await upsertEvent(token, account.calendarId, a, event)) ? 'Sincronizado' : 'Pendiente');
    } catch (err) {
      // Un 404 al crear significa que la persona borró el calendario «Tareas CRM»: se hace de nuevo.
      if (googleCalendarRepository.errorStatus(err) !== 404) throw err;
      const calendarId = await googleCalendarRepository.createCalendar(token);
      await googleAccountRepository.update(a.userId, { calendarId });
      await forgetEvents(a.userId);
      await queueUserTasks(a.userId);
      const eventId = newEventId();
      if (!(await taskCalendarRepository.claimEventId(a.id, null, eventId))) return 'Pendiente';
      await googleCalendarRepository.insertEvent(token, calendarId, eventId, event);
      return await save('Sincronizado');
    }
  } catch (err) {
    console.error(`[calendar] No se pudo sincronizar la asignación ${id}:`, err.message);
    if (googleCalendarRepository.isAuthError(err)) {
      await markForReconnect(a.userId, err.message);
      return save('Pendiente', 'Hay que volver a conectar Google Calendar');
    }
    return save(googleCalendarRepository.isPermanentError(err) ? 'Error' : 'Pendiente', String(err.message).slice(0, 255));
  }
};

/** Borra de los calendarios los eventos anotados. */
const processDeletions = async () => {
  for (const row of await taskCalendarRepository.findDeletions(BATCH, MAX_DELETE_ATTEMPTS)) {
    const account = await googleAccountRepository.findByUser(row.userId);
    // Desconectado: ya no hay permiso para tocar ese calendario. Reconectar: se espera a que vuelva.
    if (!account || account.status === 'Desconectada') { await taskCalendarRepository.removeDeletion(row); continue; }
    if (account.status !== 'Conectada') continue;
    try {
      await googleCalendarRepository.deleteEvent(refreshTokenOf(account), row.calendarId, row.eventId);
      await taskCalendarRepository.removeDeletion(row);
    } catch (err) {
      console.error(`[calendar] No se pudo borrar un evento de ${row.userId}:`, err.message);
      if (googleCalendarRepository.isAuthError(err)) await markForReconnect(row.userId, err.message);
      else await taskCalendarRepository.failDeletion(row);
    }
  }
};

/**
 * Sincroniza una tarea recién guardada y resume el resultado para mostrarlo en la pantalla.
 * Espera a Google como mucho 5 segundos; lo que falte sigue en segundo plano.
 */
export const syncTask = async (taskId) => {
  if (!enabled()) return { status: 'not_configured', withoutCalendar: [] };
  try {
    const before = await taskCalendarRepository.findAssignmentsByTask(taskId);
    const isConnected = (a) => a.user?.googleAccount?.status === 'Conectada';
    const withoutCalendar = before.filter((a) => a.user && !isConnected(a)).map((a) => a.user.fullName);
    const ids = before.filter((a) => isConnected(a) && a.calendarSyncStatus === 'Pendiente').map((a) => a.id);

    let timer;
    const work = Promise.all([...ids.map(syncAssignment), processDeletions()]).then(([...r]) => r.slice(0, -1));
    const results = await Promise.race([
      work, new Promise((resolve) => { timer = setTimeout(() => resolve(ids.map(() => 'Pendiente')), REQUEST_WAIT_MS); }),
    ]);
    clearTimeout(timer);
    work.catch(() => {});

    const status = !ids.length ? 'none' : results.includes('Error') ? 'error' : results.includes('Pendiente') ? 'pending' : 'synced';
    return { status, withoutCalendar };
  } catch (err) {
    console.error(`[calendar] No se pudo sincronizar la tarea ${taskId}:`, err.message);
    return { status: 'pending', withoutCalendar: [] };
  }
};

let running = false;

/** Reintenta lo que quedó pendiente: eventos por crear, actualizar o borrar. */
export const runCalendarSweep = async () => {
  if (!enabled()) return { disabled: true };
  if (running) return { running: true };
  running = true;
  try {
    const ids = await taskCalendarRepository.findPendingAssignmentIds(BATCH);
    // De a una: Google limita los pedidos simultáneos de una misma cuenta.
    let synced = 0;
    for (const id of ids) if ((await syncAssignment(id)) === 'Sincronizado') synced++;
    await processDeletions();
    return { pending: ids.length, synced };
  } finally {
    running = false;
  }
};

/** El calendario del usuario es nuevo: los eventos anteriores ya no existen ahí. */
export const forgetEvents = async (userId) => {
  await taskCalendarRepository.updateByUser(userId, { calendarEventId: null, calendarSyncStatus: null, calendarSyncError: null });
  await taskCalendarRepository.removeDeletionsByUser(userId);
};

/** Pone en cola todas las tareas pendientes de un usuario (al conectar su cuenta). */
export const queueUserTasks = async (userId) =>
  taskCalendarRepository.updateAssignments({ calendarSyncStatus: 'Pendiente', calendarSyncError: null }, await taskCalendarRepository.findActiveAssignmentIdsByUser(userId));

/** Al desconectar, nada queda esperando. */
export const unqueueUserTasks = (userId) => taskCalendarRepository.updateByUser(userId, { calendarSyncStatus: null, calendarSyncError: null });
