/**
 * @file googleAccount.service.js
 * @description Conexión de cada usuario con su Google Calendar (OAuth2): inicio, regreso desde
 * Google, estado y desconexión. El permiso se guarda cifrado y solo se descifra para llamar a Google.
 */
import jwt from 'jsonwebtoken';
import { env } from '../../shared/config/env.js';
import * as googleCalendarRepository from '../../shared/repositories/googleCalendar.repository.js';
import { AppError, badRequest } from '../../shared/utils/http.js';
import { open, parseKey, seal } from '../../shared/utils/secretBox.js';
import { createNotification } from '../notification/notification.service.js';
import * as taskCalendarService from '../task/taskCalendar.service.js';
import * as googleAccountRepository from './googleAccount.repository.js';

// Audiencia propia: este token no sirve como sesión del CRM, ni una sesión sirve como `state`.
const STATE = { issuer: env.jwt.issuer, audience: 'google-calendar-connect' };

const context = (userId) => `google:${userId}`;

const assertConfigured = () => {
  if (!googleCalendarRepository.isCalendarConfigured()) {
    throw new AppError(503, 'Google Calendar todavía no está configurado en el servidor', { code: 'GOOGLE_NOT_CONFIGURED' });
  }
};

/** Permiso de Google del usuario, o null si no está conectado (o no se puede descifrar). */
export const refreshTokenOf = (account) => {
  if (account?.status !== 'Conectada' || !account.refreshTokenEnc) return null;
  return open(account.refreshTokenEnc, parseKey(env.google.tokenKey), context(account.userId));
};

/** Google rechazó el permiso guardado: se le pide al usuario que vuelva a conectar. */
export const markForReconnect = async (userId, message) => {
  // Un solo aviso aunque fallen varias tareas a la vez.
  if (!(await googleAccountRepository.flagReconnect(userId, String(message || '').slice(0, 255)))) return;
  await createNotification(userId, 'google_reconectar', 'Volvé a conectar tu Google Calendar desde Mi perfil para seguir viendo tus tareas');
};

export const getStatus = async (userId) => {
  const account = await googleAccountRepository.findByUser(userId);
  return {
    configured: googleCalendarRepository.isCalendarConfigured(),
    status: account?.status ?? 'Desconectada',
    connectedAt: account?.status === 'Conectada' ? account.connectedAt : null,
  };
};

export const startConnection = (userId) => {
  assertConfigured();
  const state = jwt.sign({ sub: userId }, env.jwt.secret, { algorithm: 'HS256', expiresIn: '10m', ...STATE });
  return { url: googleCalendarRepository.consentUrl(state) };
};

/**
 * Termina la conexión con el código que devolvió Google. `state` prueba que el pedido lo inició
 * esta misma persona: si no, alguien podría enganchar su cuenta de Google al usuario de otro.
 */
export const finishConnection = async (userId, { code, state } = {}) => {
  assertConfigured();
  let sub = null;
  try {
    ({ sub } = jwt.verify(String(state || ''), env.jwt.secret, { algorithms: ['HS256'], ...STATE }));
  } catch { /* vencido o alterado */ }
  if (!code || sub !== userId) throw badRequest('La conexión con Google venció o no es válida. Empezá de nuevo desde Mi perfil.', { state: 'invalid' });

  try {
    const { refreshToken, granted } = await googleCalendarRepository.exchangeCode(String(code));
    if (!granted || !refreshToken) throw badRequest('Falta aceptar el permiso de Google Calendar. Probá de nuevo y dejá marcada la casilla.', { scope: 'missing' });

    // Si vuelve a conectar la misma cuenta, se sigue usando su calendario.
    const previous = await googleAccountRepository.findByUser(userId);
    let calendarId = previous?.calendarId ?? null;
    if (!calendarId || !(await googleCalendarRepository.calendarExists(refreshToken, calendarId))) {
      calendarId = await googleCalendarRepository.createCalendar(refreshToken);
      await taskCalendarService.forgetEvents(userId);
    }
    await googleAccountRepository.upsert({
      userId, calendarId, status: 'Conectada', connectedAt: new Date(), lastError: null,
      refreshTokenEnc: seal(refreshToken, parseKey(env.google.tokenKey), context(userId)),
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('[google] No se pudo completar la conexión:', err.message);
    throw new AppError(502, 'Google no respondió bien. Probá conectar de nuevo en unos minutos.', { code: 'GOOGLE_ERROR' });
  }
  // Las tareas pendientes se cargan en segundo plano: pueden ser varias.
  await taskCalendarService.queueUserTasks(userId);
  taskCalendarService.runInBackground(taskCalendarService.runCalendarSweep);
  return getStatus(userId);
};

export const disconnect = async (userId) => {
  const account = await googleAccountRepository.findByUser(userId);
  if (!account) return getStatus(userId);
  let refreshToken = null;
  try { refreshToken = refreshTokenOf(account); } catch { /* cambió la clave de cifrado: no hay nada que revocar */ }
  await googleAccountRepository.update(userId, { status: 'Desconectada', refreshTokenEnc: null, lastError: null });
  await taskCalendarService.unqueueUserTasks(userId);
  if (refreshToken) {
    await googleCalendarRepository.revoke(refreshToken).catch((err) => console.warn('[google] No se pudo revocar el permiso:', err.message));
  }
  return getStatus(userId);
};
