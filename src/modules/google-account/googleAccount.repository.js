/**
 * @file googleAccount.repository.js
 * @description Acceso a las conexiones de los usuarios con Google (`user_google_accounts`).
 */
import { GoogleAccount } from '../../shared/models/index.js';

export const findByUser = (userId) => GoogleAccount.findByPk(userId);
export const upsert = (data) => GoogleAccount.upsert(data);

/** Pasa a «Reconectar» solo si estaba conectada. Devuelve true si cambió. */
export const flagReconnect = async (userId, lastError) => {
  const [n] = await GoogleAccount.update({ status: 'Reconectar', lastError }, { where: { userId, status: 'Conectada' } });
  return n === 1;
};

export const update = (userId, values) => GoogleAccount.update(values, { where: { userId } });
