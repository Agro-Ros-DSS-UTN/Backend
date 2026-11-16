/**
 * @file taskReminders.job.js
 * @description Módulo de punto de entrada para el trabajo programado (Cron Job / Background Task)
 * de recordatorios de tareas.
 * 
 * Expone la función de barrido periódico `runTaskReminderSweep` implementada en el servicio de tareas,
 * permitiendo que schedulers del sistema o scripts CLI ejecuten la verificación y despacho de
 * notificaciones de correo para tareas próximas a vencer (48h y 24h antes) sin acoplarse
 * a la lógica interna de los controladores HTTP.
 */

// Reexporta la rutina de barrido de recordatorios desde el servicio de tareas
export { runTaskReminderSweep } from './task.service.js';
