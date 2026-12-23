/**
 * @file googleAccount.controller.js
 * @description Endpoints de la conexión con Google Calendar. Cada usuario maneja solo la suya:
 * el usuario sale siempre de la sesión, nunca del pedido.
 */
import { asyncHandler } from '../../shared/utils/http.js';
import * as googleAccountService from './googleAccount.service.js';

/** GET /google-account — Estado de la conexión. */
export const status = asyncHandler(async (req, res) => {
  res.json({ data: await googleAccountService.getStatus(req.user.idUser) });
});

/** POST /google-account/connect — Dirección de Google para aceptar el permiso. */
export const connect = asyncHandler(async (req, res) => {
  res.json({ data: googleAccountService.startConnection(req.user.idUser) });
});

/** POST /google-account/callback — Completa la conexión con lo que devolvió Google. */
export const callback = asyncHandler(async (req, res) => {
  res.json({ message: 'Google Calendar conectado', data: await googleAccountService.finishConnection(req.user.idUser, req.body) });
});

/** DELETE /google-account — Desconecta y revoca el permiso. */
export const disconnect = asyncHandler(async (req, res) => {
  res.json({ message: 'Google Calendar desconectado', data: await googleAccountService.disconnect(req.user.idUser) });
});
