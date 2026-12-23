/**
 * @file mail.repository.js
 * @description Repository de correo: acceso a un servicio externo (SMTP), igual que los
 * repositories de cada entidad acceden a la base. Usa SMTP estándar con Nodemailer; en producción
 * es la casilla del CRM en Hostinger (smtp.hostinger.com, puerto 465 con SSL).
 *
 * Variables: SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS y SMTP_FROM.
 * Hostinger exige que SMTP_FROM use la misma casilla que SMTP_USER.
 *
 * No lanza: devuelve { success, reason? } para que quien llama decida qué hacer.
 */
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/** Consulta si el correo tiene la configuración mínima. */
export const isEmailConfigured = () => Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);

/** Conexión reutilizable con el servidor SMTP */
let transporter = null;
const getTransporter = () => {
  transporter ??= nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: { user: env.smtp.user, pass: env.smtp.pass },
    // Los valores por defecto de Nodemailer llegan a varios minutos.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transporter;
};

/**
 * Envía un mail.
 * @param {{ to: string, subject: string, html: string, text: string }} message - Mensaje armado.
 * @returns {Promise<{ success: boolean, reason?: string, error?: string }>}
 */
export const sendMail = async ({ to, subject, html, text }) => {
  if (!isEmailConfigured()) return { success: false, reason: 'not_configured' };
  if (!to) return { success: false, reason: 'user_without_email' };
  try {
    await getTransporter().sendMail({
      from: env.smtp.from,
      to,
      // Sin saltos de línea: evita inyectar encabezados desde el título de una tarea.
      subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 180),
      html,
      text,
    });
    return { success: true };
  } catch (error) {
    console.error('[mail] No se pudo enviar:', error.code || '', error.message);
    return { success: false, reason: 'smtp_error', error: error.message };
  }
};
