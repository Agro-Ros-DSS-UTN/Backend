/**
 * @file googleCalendar.repository.js
 * @description Repositorio de integración con la API externa de Google Calendar.
 * 
 * Gestiona la sincronización de tareas asignadas en el CRM con un calendario compartido en Google Calendar.
 * 
 * Arquitectura y funcionamiento:
 *  - Utiliza una cuenta de servicio (Google Service Account) mediante autenticación JWT, evitando
 *    la complejidad de flujos OAuth individuales para cada vendedor o usuario.
 *  - Se sincroniza contra un único calendario central compartido (especificado por `GOOGLE_CALENDAR_ID`).
 *  - Al crear un evento para un usuario asignado, este es incluido en la lista de asistentes (`attendees`)
 *    con su correo electrónico, lo que hace que Google Calendar le envíe una invitación y agregue el
 *    evento a su agenda personal si la acepta.
 *  - Degradación elegante (fail-safe): si las variables de entorno de Google no están definidas,
 *    las operaciones devuelven objetos de estado `{ success: false, reason: 'not_configured' }`
 *    en lugar de lanzar errores, garantizando que el flujo principal de tareas nunca se interrumpa.
 */

/* eslint-disable */
import { google } from 'googleapis';

// Repository de Google Calendar: acceso a una API externa, igual que los repositories
// de cada entidad acceden a la base. Usa una Service Account (no OAuth por usuario):
// un único calendario compartido ("Tareas CRM Agroquímica Rosario" o el que
// se elija) donde se crea un evento por cada (tarea, usuario asignado), con
// el usuario invitado como "guest" por su email real — así también le llega
// a su Google Calendar personal si acepta la invitación, sin que cada
// vendedor/admin tenga que loguearse con Google individualmente.
//
// Requiere en el .env:
//   GOOGLE_CALENDAR_ID                   -> el calendario compartido (su "Calendar ID", visible en
//                                            Configuración del calendario > Integrar calendario)
//   GOOGLE_SERVICE_ACCOUNT_EMAIL         -> el client_email del JSON de la Service Account
//   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY   -> el private_key del JSON (con los \n escapados tal cual vienen)
//
// Pasos para obtenerlos (cuando se decida activarlo):
//   1. Google Cloud Console -> crear/usar un proyecto -> habilitar "Google Calendar API".
//   2. IAM & Admin -> Service Accounts -> crear una, generar una clave JSON.
//   3. En Google Calendar (con la cuenta que va a ser el calendario compartido del equipo),
//      crear/elegir un calendario -> Configuración y uso compartido -> "Compartir con
//      determinadas personas" -> agregar el email de la Service Account (termina en
//      ...iam.gserviceaccount.com) con permiso "Hacer cambios en los eventos".
//   4. Copiar el Calendar ID de ese calendario (si es el calendario principal de una cuenta,
//      es su email; si es uno secundario, Google le asigna uno propio terminado en
//      @group.calendar.google.com).
//   5. Cargar las 3 variables en el .env del backend (nunca en el repo).
//
// Mientras falten estas variables, todas las funciones de acá son no-ops seguros
// (no rompen la creación/edición de tareas, solo quedan sin evento de calendario).

/**
 * Verifica si todas las credenciales de entorno necesarias para Google Calendar están presentes.
 * 
 * @returns {boolean} Verdadero si las 3 variables de entorno requeridas están definidas.
 */
const isConfigured = () =>
  Boolean(
    process.env.GOOGLE_CALENDAR_ID &&
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
  );

/** Flag para asegurar que la advertencia de falta de configuración en consola se imprima una sola vez */
let warnedOnce = false;

/**
 * Muestra una advertencia en la consola la primera vez que se intente usar el servicio sin configuración previa.
 */
const warnNotConfigured = () => {
  if (warnedOnce) return;
  warnedOnce = true;
  console.warn(
    '[googleCalendar] Google Calendar no está configurado (faltan GOOGLE_CALENDAR_ID / GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY en el .env) — se omiten los eventos de calendario.'
  );
};

/**
 * Crea e inicializa el cliente de Google Calendar v3 autenticado mediante JWT con la Service Account.
 * 
 * @returns {import('googleapis').calendar_v3.Calendar} Cliente listo para realizar llamadas a la API de Calendar.
 */
const getCalendarClient = () => {
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    // Restaura los saltos de línea reales de la clave privada que vienen escapados en el .env
    key: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });
  return google.calendar({ version: 'v3', auth });
};

/**
 * Construye las marcas de tiempo de inicio y fin en formato ISO para el evento.
 * Aplica por defecto una duración de 1 hora y el huso horario de Argentina (UTC-3).
 * 
 * @param {Object} task - Datos de la tarea.
 * @param {string} task.dueDate - Fecha de vencimiento (formato YYYY-MM-DD).
 * @param {string} [task.dueTime] - Hora de vencimiento (formato HH:MM, por defecto '09:00').
 * @returns {{ startISO: string, endISO: string }} Fechas ISO de inicio y fin del evento.
 */
// Arma fecha/hora ISO a partir de fechaVencimiento (DATEONLY) + horaVencimiento ('HH:MM'),
// con 1h de duración por defecto. Si no hay hora, usa un bloque de 09:00 a 10:00.
const buildEventTimes = (task) => {
  const date = task.dueDate;
  const time = task.dueTime || '09:00';
  const start = new Date(`${date}T${time}:00-03:00`); // hora de Argentina (UTC-3)
  const end = new Date(start.getTime() + 60 * 60 * 1000); // Duración de 1 hora
  return { startISO: start.toISOString(), endISO: end.toISOString() };
};

/**
 * Crea un evento en el calendario de Google para un usuario asignado a una tarea.
 * Si el usuario posee dirección de correo electrónico, se lo incluye como asistente para notificarlo.
 * 
 * @param {Object} task - Entidad o datos de la tarea a agendar.
 * @param {string} task.dueDate - Fecha límite de la tarea.
 * @param {string} [task.dueTime] - Hora límite.
 * @param {string} [task.title] - Título o asunto.
 * @param {string} [task.description] - Descripción detallada.
 * @param {string} [task.notes] - Notas adicionales.
 * @param {Object} user - Usuario asignado al que se le enviará la invitación.
 * @param {string} [user.email] - Correo electrónico del usuario asignado.
 * @returns {Promise<{ success: boolean, eventId?: string, reason?: string, error?: string }>} Resultado de la creación.
 */
// Crea un evento para un asignado puntual de la tarea. No lanza: devuelve
// { success, eventId? , reason? } para que el caller decida qué hacer.
export const createEventForAssignee = async (task, user) => {
  // Verificación de configuración del servicio
  if (!isConfigured()) {
    warnNotConfigured();
    return { success: false, reason: 'not_configured' };
  }
  // No se puede programar un evento de calendario sin fecha de vencimiento
  if (!task?.dueDate) {
    return { success: false, reason: 'task_without_due_date' };
  }
  try {
    const calendar = getCalendarClient();
    const { startISO, endISO } = buildEventTimes(task);
    // Configura la lista de invitados: si el usuario tiene email, se le enviará la notificación de Google
    const attendees = user?.email ? [{ email: user.email }] : [];

    const event = await calendar.events.insert({
      calendarId: process.env.GOOGLE_CALENDAR_ID,
      // 'all' envía invitaciones por mail a los invitados a través de la infraestructura de Google
      sendUpdates: attendees.length > 0 ? 'all' : 'none',
      requestBody: {
        summary: task.title || 'Tarea CRM Agroquímica Rosario',
        description: [task.description, task.notes].filter(Boolean).join('\n\n') || undefined,
        start: { dateTime: startISO, timeZone: 'America/Argentina/Buenos_Aires' },
        end: { dateTime: endISO, timeZone: 'America/Argentina/Buenos_Aires' },
        attendees,
      },
    });

    return { success: true, eventId: event.data.id };
  } catch (error) {
    console.error('[googleCalendar] Error creando evento de Calendar:', error.message);
    return { success: false, reason: 'google_api_error', error: error.message };
  }
};

/**
 * Elimina un evento previamente programado en el calendario de Google a partir de su ID.
 * 
 * @param {string} eventId - Identificador único del evento en Google Calendar.
 * @returns {Promise<{ success: boolean, reason?: string, error?: string }>} Resultado de la eliminación.
 */
export const deleteEvent = async (eventId) => {
  if (!isConfigured() || !eventId) return { success: false, reason: 'not_configured' };
  try {
    const calendar = getCalendarClient();
    await calendar.events.delete({ calendarId: process.env.GOOGLE_CALENDAR_ID, eventId });
    return { success: true };
  } catch (error) {
    console.error('[googleCalendar] Error eliminando evento de Calendar:', error.message);
    return { success: false, reason: 'google_api_error', error: error.message };
  }
};

/**
 * Exporta el estado de configuración de Google Calendar para consultas externas.
 */
export const isCalendarConfigured = isConfigured;
