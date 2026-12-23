/**
 * @file taskDates.js
 * @description Fechas de las tareas: vencimiento, momento de cada aviso y textos para los mails.
 * Las tareas guardan fecha y hora de Argentina; acá se convierten a un instante (UTC).
 */
const TZ = 'America/Argentina/Buenos_Aires';
const OFFSET_AR = '-03:00'; // Argentina no usa horario de verano desde 2009
const DAY_MS = 86400000;

/** Hora desde la que se cuentan los avisos cuando la tarea no tiene hora */
export const DEFAULT_TIME = '09:00';

/** Anticipaciones que se pueden elegir, en minutos */
export const REMINDER_OPTIONS = [10080, 4320, 2880, 1440, 120];

/** Aviso que se usa si no se eligió ninguno: 1 día antes */
export const DEFAULT_OFFSETS = [1440];

/** Indica si la tarea tiene una hora válida cargada */
export const hasTime = (task) => /^([01]\d|2[0-3]):[0-5]\d$/.test(task?.dueTime || '');

const at = (date, time) => {
  const d = new Date(`${date}T${time}:00${OFFSET_AR}`);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Momento desde el que se cuentan los avisos (sin hora: las 9:00 del día de vencimiento). */
export const reminderBase = (task) => (task?.dueDate ? at(task.dueDate, hasTime(task) ? task.dueTime : DEFAULT_TIME) : null);

/** Momento en que la tarea vence de verdad (sin hora: el final del día). */
export const deadline = (task) => (task?.dueDate ? at(task.dueDate, hasTime(task) ? task.dueTime : '23:59') : null);

/** Momento de envío de un aviso. */
export const remindAt = (task, offset) => new Date(reminderBase(task).getTime() - offset * 60000);

const dayAR = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

/**
 * Texto del vencimiento respecto de ahora: "mañana 10/12 a las 15:00", "el jueves 17/12".
 * @param {Object} task - Tarea con dueDate y dueTime.
 * @param {Date} [now] - Momento de referencia.
 */
export const dueText = (task, now = new Date()) => {
  if (!task?.dueDate) return 'sin fecha límite';
  const noon = new Date(`${task.dueDate}T12:00:00Z`);
  const days = Math.round((noon - new Date(`${dayAR(now)}T12:00:00Z`)) / DAY_MS);
  const [, m, d] = task.dueDate.split('-');
  const weekday = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'long' }).format(noon);
  const when = days === 0 ? 'hoy' : days === 1 ? 'mañana' : `el ${weekday}`;
  return `${when} ${d}/${m}${hasTime(task) ? ` a las ${task.dueTime}` : ''}`;
};
