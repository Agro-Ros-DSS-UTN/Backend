/**
 * @file googleCalendar.repository.js
 * @description Repository de Google Calendar: acceso a una API externa, igual que los repositories
 * de cada entidad acceden a la base.
 *
 * Usa OAuth2 por usuario: cada persona conecta su cuenta desde «Mi perfil» y el CRM trabaja sobre
 * un calendario propio («Tareas CRM») creado en esa cuenta. El permiso pedido (calendar.app.created)
 * solo alcanza a los calendarios creados por el CRM: no puede leer la agenda personal.
 *
 * Variables: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI y
 * GOOGLE_TOKEN_KEY (ver README, «Google Calendar»).
 */
import { google } from 'googleapis';
import { env } from '../config/env.js';
import { parseKey } from '../utils/secretBox.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const TIME_ZONE = 'America/Argentina/Buenos_Aires';
export const CALENDAR_NAME = 'Tareas CRM';
/** Tiempo máximo de cada llamada a Google */
const TIMEOUT_MS = 5000;

// Solo para las pruebas: apuntan el cliente a un Google simulado.
let clientOverrides = {};
export const setClientOverridesForTests = (overrides) => { clientOverrides = overrides; };

/** Indica si están las credenciales de OAuth2 y una clave de cifrado válida. */
export const isCalendarConfigured = () =>
  Boolean(env.google.clientId && env.google.clientSecret && env.google.redirectUri && parseKey(env.google.tokenKey));

const oauthClient = (refreshToken) => {
  const client = new google.auth.OAuth2({
    clientId: env.google.clientId,
    clientSecret: env.google.clientSecret,
    redirectUri: env.google.redirectUri,
    transporterOptions: { timeout: TIMEOUT_MS },
    ...clientOverrides.auth,
  });
  if (refreshToken) client.setCredentials({ refresh_token: refreshToken });
  return client;
};

const calendarApi = (refreshToken) =>
  google.calendar({ version: 'v3', auth: oauthClient(refreshToken), timeout: TIMEOUT_MS, retry: false, ...clientOverrides.calendar });

/** Código HTTP del error de Google (0 si no hubo respuesta). */
export const errorStatus = (err) => Number(err?.response?.status ?? err?.status ?? err?.code) || 0;

/** El usuario quitó el permiso, o Google lo venció: tiene que volver a conectar. */
export const isAuthError = (err) =>
  err?.response?.data?.error === 'invalid_grant' || /invalid_grant/.test(err?.message || '') || errorStatus(err) === 401;

/** Errores que no se arreglan reintentando (datos rechazados por Google). */
export const isPermanentError = (err) => errorStatus(err) === 400;

/** Dirección de Google donde el usuario acepta el permiso. */
export const consentUrl = (state) =>
  oauthClient().generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: [SCOPE], state });

/**
 * Cambia el código que devolvió Google por el permiso permanente.
 * @returns {Promise<{ refreshToken: string|null, granted: boolean }>}
 */
export const exchangeCode = async (code) => {
  const { tokens } = await oauthClient().getToken(code);
  return { refreshToken: tokens.refresh_token || null, granted: String(tokens.scope || '').split(' ').includes(SCOPE) };
};

/** Le devuelve el permiso a Google. */
export const revoke = (refreshToken) => oauthClient().revokeToken(refreshToken);

export const createCalendar = async (refreshToken) => {
  const { data } = await calendarApi(refreshToken).calendars.insert({
    requestBody: { summary: CALENDAR_NAME, description: 'Tareas asignadas en el CRM de Agroquímica Rosario.', timeZone: TIME_ZONE },
  });
  return data.id;
};

/** Comprueba si el calendario sigue existiendo en la cuenta conectada. */
export const calendarExists = async (refreshToken, calendarId) => {
  try {
    await calendarApi(refreshToken).calendars.get({ calendarId });
    return true;
  } catch (err) {
    if ([403, 404, 410].includes(errorStatus(err))) return false;
    throw err;
  }
};

export const insertEvent = (refreshToken, calendarId, id, event) =>
  calendarApi(refreshToken).events.insert({ calendarId, requestBody: { ...event, id } });

export const patchEvent = (refreshToken, calendarId, eventId, event) =>
  calendarApi(refreshToken).events.patch({ calendarId, eventId, requestBody: event });

/** Borra un evento. Que ya no exista también cuenta como borrado. */
export const deleteEvent = async (refreshToken, calendarId, eventId) => {
  try {
    await calendarApi(refreshToken).events.delete({ calendarId, eventId });
  } catch (err) {
    if (![404, 410].includes(errorStatus(err))) throw err;
  }
};
