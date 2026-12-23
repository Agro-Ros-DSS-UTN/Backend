/**
 * Rutas de la conexión con Google Calendar.
 * La sesión se exige para toda la API en server.js (authenticateAll). Google vuelve a una página
 * del frontend, que llama a /callback con la sesión del usuario: no hace falta una ruta pública.
 */
import { Router } from 'express';
import * as googleAccount from './googleAccount.controller.js';

const router = Router();

router.get('/google-account', googleAccount.status);
router.post('/google-account/connect', googleAccount.connect);
router.post('/google-account/callback', googleAccount.callback);
router.delete('/google-account', googleAccount.disconnect);

export default router;
