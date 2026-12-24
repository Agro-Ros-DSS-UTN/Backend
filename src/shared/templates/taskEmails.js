/**
 * @file taskEmails.js
 * @description Plantillas de los mails de tareas, en HTML y texto plano.
 * Todo lo que cargaron los usuarios se escapa antes de entrar al HTML.
 */
import { env } from '../config/env.js';
import { escapeHtml as h } from '../utils/validation.js';
import { dueText, hasTime, reminderBase } from '../../modules/task/taskDates.js';

const TZ = 'America/Argentina/Buenos_Aires';

/** Pantalla de tareas del CRM según el rol de quien recibe el mail. */
const tasksUrl = (user) => `${env.appUrl}/${user?.role === 'administrador' ? 'admin' : 'seller'}/tasks`;

/** Enlace "Agregar a Google Calendar", para quien no conectó su cuenta. */
const calendarTemplateUrl = (task) => {
  const day = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
  const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  let dates;
  if (hasTime(task)) {
    const start = reminderBase(task);
    dates = `${stamp(start)}/${stamp(new Date(start.getTime() + 3600000))}`;
  } else {
    const start = new Date(`${task.dueDate}T00:00:00Z`);
    dates = `${day(start)}/${day(new Date(start.getTime() + 86400000))}`;
  }
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: task.title || 'Tarea del CRM', dates, ctz: TZ })}`;
};

const layout = ({ intro, task, user, addToCalendar }) => {
  const due = dueText(task);
  // La pantalla actual guarda el título también como descripción: no se repite.
  const description = task.description && task.description !== task.title ? task.description : null;
  const rows = [
    ['Vence', due],
    ['Prioridad', task.priority],
    ['Empresa', task.company?.legalName],
    ['Contacto', task.contact?.fullName],
    ['Descripción', description],
    ['Notas', task.notes],
  ].filter(([, v]) => v);
  const url = tasksUrl(user);
  const calendarUrl = addToCalendar && task.dueDate ? calendarTemplateUrl(task) : null;

  const html = `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px;">
<p style="margin:0 0 12px;">Hola ${h(user?.fullName)},</p>
<p style="margin:0 0 16px;">${h(intro)}</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${h(task.title || 'Tarea sin título')}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;">
${rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#64748b;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:6px 0;white-space:pre-line;">${h(v)}</td></tr>`).join('\n')}
</table>
<p style="margin:24px 0 0;"><a href="${h(url)}" style="display:inline-block;background:#166534;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold;">Ver en el CRM</a></p>
${calendarUrl ? `<p style="margin:16px 0 0;font-size:14px;"><a href="${h(calendarUrl)}" style="color:#166534;">Agregar a mi Google Calendar</a></p>` : ''}
<p style="margin:24px 0 0;color:#64748b;font-size:12px;">Mensaje automático del CRM de Agroquímica Rosario.</p>
</div></body></html>`;

  const text = [
    `Hola ${user?.fullName || ''},`, '', intro, '', task.title || 'Tarea sin título', '',
    ...rows.map(([k, v]) => `${k}: ${v}`), '', `Ver en el CRM: ${url}`,
    ...(calendarUrl ? [`Agregar a mi Google Calendar: ${calendarUrl}`] : []),
    '', 'Mensaje automático del CRM de Agroquímica Rosario.',
  ].join('\n');
  return { html, text };
};

/** Recordatorio previo al vencimiento. */
export const reminderEmail = (task, user, options = {}) => ({
  subject: `Vence ${dueText(task)}: ${task.title || 'Tarea'}`,
  ...layout({ intro: `Te recordamos que esta tarea vence ${dueText(task)}.`, task, user, ...options }),
});

/** Aviso de tarea asignada. */
export const assignedEmail = (task, user, options = {}) => ({
  subject: `Te asignaron una tarea: ${task.title || 'Tarea'}`,
  ...layout({ intro: `${task.createdBy?.fullName || 'La administración'} te asignó esta tarea.`, task, user, ...options }),
});
