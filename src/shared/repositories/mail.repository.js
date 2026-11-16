/**
 * @file mail.repository.js
 * @description Repositorio de correo electrónico para el envío de notificaciones y recordatorios.
 * 
 * Gestiona el envío de correos salientes a través del protocolo SMTP estándar utilizando Nodemailer.
 * 
 * Características principales:
 *  - Envía avisos y recordatorios automáticos (ej. 24hs o 48hs previas al vencimiento de tareas).
 *  - Compatible con cualquier servidor o servicio de relay SMTP (Google Workspace / Gmail con contraseña de aplicación,
 *    SendGrid, Mailgun, Amazon SES, relays corporativos, etc.).
 *  - Seguridad contra inyecciones:
 *     * Limpieza de encabezados: el asunto remueve saltos de línea (\r, \n) para prevenir inyección de cabeceras HTTP/SMTP.
 *     * Sanitización HTML: todos los datos ingresados por usuarios se escapan con `escapeHtml` para evitar inyección de código.
 *  - Manejo tolerante a fallos: opera como un servicio no bloqueante que nunca interrumpe el flujo principal si el envío falla.
 */

/* eslint-disable */
import nodemailer from 'nodemailer';
import { escapeHtml as h } from '../utils/validation.js';

// Repository de correo: acceso a un servicio externo (SMTP), igual que los
// repositories de cada entidad acceden a la base.
// Envío de recordatorios por email 48hs/24hs antes del vencimiento de una
// tarea. Usa SMTP estándar (funciona con Gmail + "Contraseña de aplicación",
// Google Workspace, SendGrid, o cualquier proveedor que exponga un relay
// SMTP) para no atar el proyecto a un proveedor puntual.
//
// Requiere en el .env:
//   SMTP_HOST, SMTP_PORT, SMTP_SECURE ('true'|'false'), SMTP_USER, SMTP_PASS
//   SMTP_FROM   -> remitente que verán los destinatarios, ej. "CRM Agroquímica Rosario <no-reply@agroquimicarosario.com>"
//
// Mientras falten estas variables, send() es un no-op seguro (no rompe la
// creación/edición de tareas ni el barrido de recordatorios).

/**
 * Valida si las variables de entorno mínimas para conexión SMTP están configuradas.
 * 
 * @returns {boolean} Verdadero si HOST, USER y PASS están definidos.
 */
const isConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

/** Flag para controlar que la advertencia de falta de credenciales SMTP se emita una sola vez */
let warnedOnce = false;

/**
 * Emite una advertencia informativa en consola en caso de que no se hayan configurado las variables SMTP.
 */
const warnNotConfigured = () => {
  if (warnedOnce) return;
  warnedOnce = true;
  console.warn(
    '[mail] SMTP no está configurado (faltan SMTP_HOST / SMTP_USER / SMTP_PASS en el .env) — se omiten los recordatorios por mail.'
  );
};

/** Instancia en caché (singleton) del transportador de Nodemailer */
let cachedTransporter = null;

/**
 * Obtiene o crea la conexión reutilizable (transporter) hacia el servidor SMTP configurado.
 * 
 * @returns {import('nodemailer').Transporter} Instancia activa de transporte de Nodemailer.
 */
const getTransporter = () => {
  if (cachedTransporter) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return cachedTransporter;
};

/**
 * Construye y sanitiza la línea de asunto (Subject) del correo electrónico.
 * Elimina saltos de línea para prevenir ataques de CRLF Injection y trunca la longitud del título.
 * 
 * @param {Object} task - Datos de la tarea.
 * @param {number} hoursBefore - Cantidad de horas restantes antes del vencimiento.
 * @returns {string} Asunto formateado y seguro.
 */
const buildSubject = (task, hoursBefore) =>
  `Recordatorio: "${String(task.title || 'Tarea').replace(/[\r\n]+/g, ' ').slice(0, 120)}" vence en ${hoursBefore}hs`;

/**
 * Genera el cuerpo del mensaje en formato HTML con estilos en línea.
 * Aplica escape de entidades HTML sobre todas las propiedades para mitigar ataques XSS.
 * 
 * @param {Object} task - Datos de la tarea.
 * @param {Object} user - Datos del usuario destinatario.
 * @param {number} hoursBefore - Cantidad de horas previas.
 * @returns {string} Plantilla HTML segura para el cuerpo del correo.
 */
// Todo texto cargado por usuarios se escapa antes de ir al HTML del mail.
const buildHtml = (task, user, hoursBefore) => `
  <div style="font-family: Arial, sans-serif; color: #0f172a;">
    <p>Hola ${h(user?.fullName)},</p>
    <p>Te recordamos que la tarea <strong>"${h(task.title || 'Tarea sin título')}"</strong> vence en <strong>${hoursBefore} horas</strong> (${h(task.dueDate)} ${h(task.dueTime)}hs).</p>
    ${task.company?.legalName ? `<p><strong>Empresa/Cliente:</strong> ${h(task.company.legalName)}</p>` : ''}
    ${task.notes ? `<p><strong>Notas:</strong> ${h(task.notes)}</p>` : ''}
    <p style="color:#64748b; font-size: 12px;">CRM Agroquímica Rosario</p>
  </div>
`;

/**
 * Envía un correo electrónico de recordatorio de vencimiento de tarea al usuario asignado.
 * 
 * @param {Object} task - Tarea que está próxima a vencer.
 * @param {Object} user - Usuario al que se le enviará el recordatorio.
 * @param {string} user.email - Correo electrónico de destino.
 * @param {number} hoursBefore - Ventana de anticipación (ej. 24 o 48).
 * @returns {Promise<{ success: boolean, reason?: string, error?: string }>} Objeto indicando el estado del envío.
 */
// No lanza: devuelve { success, reason? } para que el caller decida qué hacer.
export const sendTaskReminder = async (task, user, hoursBefore) => {
  // Comprobación de disponibilidad del servicio SMTP
  if (!isConfigured()) {
    warnNotConfigured();
    return { success: false, reason: 'not_configured' };
  }
  // Si el usuario no tiene cargado un email, se aborta pacíficamente
  if (!user?.email) {
    return { success: false, reason: 'user_without_email' };
  }
  try {
    const transporter = getTransporter();
    // Envío del mensaje a través del relay SMTP
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: user.email,
      subject: buildSubject(task, hoursBefore),
      html: buildHtml(task, user, hoursBefore),
    });
    return { success: true };
  } catch (error) {
    console.error('[mail] Error enviando recordatorio por mail:', error.message);
    return { success: false, reason: 'smtp_error', error: error.message };
  }
};

/**
 * Consulta si el servicio de correo electrónico cuenta con configuración válida.
 */
export const isEmailConfigured = isConfigured;
