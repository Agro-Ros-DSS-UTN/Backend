/**
 * @file taskReminders.job.js
 * @description Trabajo periódico de tareas: envía los mails que corresponden y reintenta lo
 * pendiente con Google Calendar. Lo llaman el cron de Hostinger (POST /api/jobs/task-reminders,
 * que además despierta la app si estaba apagada) y node-cron mientras la app está despierta.
 */
import { runCalendarSweep } from './taskCalendar.service.js';
import { runReminderSweep } from './taskReminder.service.js';

/** Corre los dos barridos; un error en uno no frena al otro. */
export const runTaskJobs = async () => {
  const [reminders, calendar] = await Promise.allSettled([runReminderSweep(), runCalendarSweep()]);
  const result = (name, r) => {
    if (r.status === 'fulfilled') return r.value;
    console.error(`[tareas] Falló el barrido de ${name}:`, r.reason?.message);
    return { error: true };
  };
  return { reminders: result('recordatorios', reminders), calendar: result('calendario', calendar) };
};
