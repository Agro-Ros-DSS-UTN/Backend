// Recordatorios de tareas, mails y Google Calendar. Usa los servicios reales contra la base de
// prueba, con un SMTP y un Google simulados en este mismo proceso: no se envía nada afuera.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

// ── SMTP simulado ──
const mails = [];
let smtpDown = false;
const smtp = net.createServer((s) => {
  if (smtpDown) return s.end('421 fuera de servicio\r\n');
  let data = null; let to = '';
  s.write('220 prueba\r\n');
  let buf = '';
  s.on('error', () => {});
  s.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data !== null) {
        if (line === '.') { mails.push({ to, raw: data }); data = null; s.write('250 ok\r\n'); } else data += `${line}\n`;
      } else if (/^EHLO/i.test(line)) s.write('250-prueba\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH/i.test(line)) s.write('235 ok\r\n');
      else if (/^RCPT TO/i.test(line)) { to = line.match(/<(.+)>/)[1]; s.write('250 ok\r\n'); }
      else if (/^DATA/i.test(line)) { data = ''; s.write('354 ok\r\n'); }
      else if (/^QUIT/i.test(line)) s.end('221 chau\r\n');
      else s.write('250 ok\r\n');
    }
  });
});

// ── Google simulado ──
const g = { calendars: new Map(), down: false, revoked: false, slow: 0, scope: 'https://www.googleapis.com/auth/calendar.app.created', n: 0 };
const allEvents = () => [...g.calendars.values()].flatMap((c) => [...c.values()]);
const googleServer = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const send = (status, json) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(json ? JSON.stringify(json) : undefined); };
  const url = new URL(req.url, 'http://x');
  if (g.slow) await new Promise((r) => setTimeout(r, g.slow));
  if (g.down) return send(503, { error: { code: 503, message: 'caído' } });
  if (url.pathname === '/token') {
    if (g.revoked) return send(400, { error: 'invalid_grant' });
    return send(200, { access_token: 'acceso', expires_in: 3600, token_type: 'Bearer', scope: g.scope, ...(body.includes('authorization_code') ? { refresh_token: 'permiso-secreto' } : {}) });
  }
  if (url.pathname === '/revoke') return send(200, {});
  const [, calId, , eventId] = url.pathname.match(/^\/calendar\/v3\/calendars(?:\/([^/]+)(\/events(?:\/([^/]+))?)?)?$/) || [];
  if (!calId) { const id = `cal${++g.n}`; g.calendars.set(id, new Map()); return send(200, { id }); }
  const cal = g.calendars.get(calId);
  if (!cal) return send(404, { error: { code: 404, message: 'Not Found' } });
  if (!url.pathname.includes('/events')) return send(200, { id: calId });
  if (req.method === 'POST') { const e = JSON.parse(body); cal.set(e.id, e); return send(200, e); }
  if (!cal.has(eventId)) return send(404, { error: { code: 404, message: 'Not Found' } });
  if (req.method === 'DELETE') { cal.delete(eventId); return send(204); }
  const e = { ...cal.get(eventId), ...JSON.parse(body) }; cal.set(eventId, e); return send(200, e);
});

const listen = (s) => new Promise((r) => { s.listen(0, '127.0.0.1', () => r(s.address().port)); });
const CRON_SECRET = 'c'.repeat(48);

let m; let tasks; let reminders; let calendar; let account; let env;
const A = { admin: true, currentUserId: 'admin1', currentUserFullName: 'Admin Prueba' };

// Fecha y hora de Argentina dentro de `hours` horas
const inHours = (hours) => {
  const s = new Date(Date.now() + (hours - 3) * 3600000).toISOString();
  return { dueDate: s.slice(0, 10), dueTime: s.slice(11, 16) };
};
const queue = async (taskId, where = {}) => (await m.TaskReminder.findAll({ where: { taskId, ...where }, order: [['id', 'ASC']] }));
const pending = async (taskId) => (await queue(taskId, { status: 'Pendiente', kind: 'Recordatorio' })).map((r) => r.offsetMinutes).sort((a, b) => a - b);
const makeDue = (taskId, offsetMinutes) => m.TaskReminder.update({ remindAt: new Date(Date.now() - 60000) }, { where: { taskId, ...(offsetMinutes ? { offsetMinutes } : {}) } });
const mailsTo = (to, text) => mails.filter((x) => x.to === to && x.raw.includes(text));
const until = async (fn, what) => {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)); }
  assert.fail(`No ocurrió: ${what}`);
};
// Un barrido en segundo plano puede estar corriendo: se espera a que termine y se corre otro.
const sweep = async () => { let r; do { r = await reminders.runReminderSweep(); if (r.running) await new Promise((x) => setTimeout(x, 20)); } while (r.running); return r; };
const calSweep = async () => { let r; do { r = await calendar.runCalendarSweep(); if (r.running) await new Promise((x) => setTimeout(x, 20)); } while (r.running); return r; };
const connect = async (userId) => {
  const state = new URL((await account.startConnection(userId)).url).searchParams.get('state');
  return account.finishConnection(userId, { code: 'x', state });
};

before(async () => {
  const smtpPort = await listen(smtp); const googlePort = await listen(googleServer);
  Object.assign(process.env, {
    TASK_INTEGRATIONS_ENABLED: 'true', TASK_ASSIGNED_EMAIL: 'true', CRON_SECRET, APP_URL: 'https://crm.prueba',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), SMTP_SECURE: 'false', SMTP_USER: 'avisos@prueba.com', SMTP_PASS: 'x', SMTP_FROM: 'CRM <avisos@prueba.com>',
    GOOGLE_OAUTH_CLIENT_ID: 'id', GOOGLE_OAUTH_CLIENT_SECRET: 'secreto', GOOGLE_OAUTH_REDIRECT_URI: 'https://crm.prueba/google/callback', GOOGLE_TOKEN_KEY: randomBytes(32).toString('hex'),
  });
  ({ env } = await import('../src/shared/config/env.js'));
  m = await import('../src/shared/models/index.js');
  tasks = await import('../src/modules/task/task.service.js');
  reminders = await import('../src/modules/task/taskReminder.service.js');
  calendar = await import('../src/modules/task/taskCalendar.service.js');
  account = await import('../src/modules/google-account/googleAccount.service.js');
  const base = `http://127.0.0.1:${googlePort}`;
  (await import('../src/shared/repositories/googleCalendar.repository.js')).setClientOverridesForTests({
    auth: { endpoints: { oauth2TokenUrl: `${base}/token`, oauth2RevokeUrl: `${base}/revoke` } }, calendar: { rootUrl: `${base}/` },
  });
  // Usuarios propios: los otros archivos de prueba corren a la vez sobre la misma base.
  await m.User.bulkCreate(['ana', 'beto', 'caro', 'sinmail'].map((id) => ({
    idUser: id, fullName: `Persona ${id}`, email: id === 'sinmail' ? null : `${id}@prueba.com`, role: 'vendedor', accountStatus: 'Activo', passwordHash: 'x',
  })));
});
beforeEach(() => { Object.assign(g, { down: false, revoked: false, slow: 0 }); smtpDown = false; });
after(async () => { await new Promise((r) => setTimeout(r, 200)); smtp.close(); googleServer.closeAllConnections(); googleServer.close(); await m.sequelize.close(); });

test('programa los avisos elegidos en hora de Argentina y omite los que ya pasaron', async () => {
  const { data, sync } = await tasks.createTask({ title: 'Plazo corto', ...inHours(30), assigneeIds: ['ana'], reminderOffsets: [10080, 1440, 120] }, A);
  assert.deepEqual(sync.reminders, { scheduled: [1440, 120], omitted: [{ offset: 10080, reason: 'past' }] });
  assert.deepEqual(data.reminderOffsets, [10080, 1440, 120]);
  assert.deepEqual(await pending(data.id), [120, 1440]);

  const { data: d } = await tasks.createTask({ title: 'Con hora', dueDate: '2099-06-10', dueTime: '15:00', assigneeIds: ['ana'], reminderOffsets: [1440] }, A);
  assert.equal((await queue(d.id, { kind: 'Recordatorio' }))[0].remindAt.toISOString(), '2099-06-09T18:00:00.000Z');
  // Sin hora: a las 9:00, y el aviso de 2 horas no corresponde
  const { data: s, sync: ss } = await tasks.createTask({ title: 'Sin hora', dueDate: '2099-06-10', assigneeIds: ['ana'], reminderOffsets: [1440, 120] }, A);
  assert.equal((await queue(s.id, { kind: 'Recordatorio' }))[0].remindAt.toISOString(), '2099-06-09T12:00:00.000Z');
  assert.deepEqual(ss.reminders.omitted, [{ offset: 120, reason: 'needsTime' }]);
});

test('aviso por defecto, «sin aviso» y valores no permitidos', async () => {
  const mk = async (extra) => (await tasks.createTask({ title: 'T', dueDate: '2099-01-10', assigneeIds: ['ana'], ...extra }, A)).data.id;
  assert.deepEqual(await pending(await mk({})), [1440]);
  assert.deepEqual(await pending(await mk({ reminderOffsets: [] })), []);
  await assert.rejects(mk({ reminderOffsets: [7] }), /no son válidos/);
  await assert.rejects(mk({ reminderOffsets: 'x' }), /no son válidos/);
});

test('envía una sola vez, en HTML y texto, con los datos escapados', async () => {
  const { data } = await tasks.createTask({ title: 'Mail <b>1</b>', notes: '<script>x</script>', ...inHours(100), companyId: 1, assigneeIds: ['ana'], reminderOffsets: [4320, 1440] }, A);
  await until(() => mailsTo('ana@prueba.com', 'Te asignaron').some((x) => x.raw.includes('Mail')), 'mail de asignación');
  mails.length = 0;
  await makeDue(data.id, 4320);
  await Promise.all([sweep(), sweep()]);
  await sweep();
  const sent = mailsTo('ana@prueba.com', 'Te recordamos');
  assert.equal(sent.length, 1);
  assert.match(sent[0].raw, /text\/plain/); assert.match(sent[0].raw, /text\/html/);
  assert.match(sent[0].raw, /crm\.prueba\/seller\/tasks/);
  const html = sent[0].raw.slice(sent[0].raw.indexOf('text/html'));
  assert.doesNotMatch(html, /<script>/);
  assert.deepEqual(await pending(data.id), [1440]);
});

test('dos procesos no pueden reservar la misma fila', async () => {
  const repo = await import('../src/modules/task/taskReminder.repository.js');
  const { data } = await tasks.createTask({ title: 'Reserva', dueDate: '2099-01-10', assigneeIds: ['beto'] }, A);
  const [row] = await queue(data.id, { kind: 'Recordatorio' });
  const got = await Promise.all(Array.from({ length: 8 }, () => repo.claim(row.id, new Date())));
  assert.equal(got.filter(Boolean).length, 1);
});

test('si se juntaron varios avisos atrasados sale solo el último; vencida no sale ninguno', async () => {
  const { data } = await tasks.createTask({ title: 'Atrasados', ...inHours(100), assigneeIds: ['beto'], reminderOffsets: [4320, 1440] }, A);
  await makeDue(data.id); await sweep();
  assert.equal(mailsTo('beto@prueba.com', 'Te recordamos').filter((x) => x.raw.includes('Atrasados')).length, 1);
  const { data: v } = await tasks.createTask({ title: 'Yavencio', ...inHours(100), assigneeIds: ['beto'] }, A);
  await m.Task.update({ dueDate: '2020-01-01' }, { where: { id: v.id } });
  await makeDue(v.id, 1440); await sweep();
  assert.equal((await queue(v.id, { kind: 'Recordatorio' }))[0].status, 'Omitido');
});

test('SMTP caído: la tarea se crea igual y el aviso se reintenta', async () => {
  const { data } = await tasks.createTask({ title: 'Reintento', ...inHours(100), assigneeIds: ['caro'] }, A);
  await until(async () => (await queue(data.id, { kind: 'Asignacion', status: 'Enviado' })).length === 1, 'asignación enviada');
  smtpDown = true;
  await makeDue(data.id, 1440); await sweep();
  let [row] = await queue(data.id, { kind: 'Recordatorio' });
  assert.equal(row.status, 'Pendiente'); assert.equal(row.attempts, 1); assert.ok(row.nextAttemptAt > new Date()); assert.ok(row.lastError);
  smtpDown = false;
  await sweep();
  assert.equal((await queue(data.id, { kind: 'Recordatorio' }))[0].status, 'Pendiente', 'espera el próximo intento');
  await row.update({ nextAttemptAt: new Date(Date.now() - 1000) }); await sweep();
  [row] = await queue(data.id, { kind: 'Recordatorio' });
  assert.equal(row.status, 'Enviado');
  // Un proceso que se cortó a mitad de camino no pierde el aviso
  await row.update({ status: 'Enviando', lockedAt: new Date(Date.now() - 3600000) }); await sweep();
  assert.equal((await queue(data.id, { kind: 'Recordatorio' }))[0].status, 'Enviado');
});

test('sin email: se informa al crear y el recordatorio llega dentro del CRM', async () => {
  const { data, sync } = await tasks.createTask({ title: 'Sin correo', ...inHours(100), assigneeIds: ['sinmail'] }, A);
  assert.deepEqual(sync.withoutEmail, ['Persona sinmail']);
  await makeDue(data.id, 1440); await sweep();
  assert.equal(await m.Notification.count({ where: { userId: 'sinmail', type: 'tarea_recordatorio' } }), 1);
});

test('editar, reasignar, finalizar, reabrir, cancelar y eliminar ajustan los avisos', async () => {
  const { data: { id } } = await tasks.createTask({ title: 'Ciclo', dueDate: '2099-03-10', assigneeIds: ['ana'], reminderOffsets: [4320, 1440] }, A);
  const { sync } = await tasks.updateTask(id, { dueDate: '2099-04-10' }, A);
  assert.deepEqual(sync.reminders.scheduled, [4320, 1440]);
  assert.equal((await queue(id, { kind: 'Recordatorio', status: 'Cancelado' })).length, 2);
  assert.ok((await queue(id, { kind: 'Recordatorio', status: 'Pendiente' })).every((r) => r.remindAt > new Date('2099-04-01')));
  await tasks.updateTask(id, { title: 'Ciclo 2' }, A);
  assert.deepEqual(await pending(id), [1440, 4320]);
  await tasks.updateTask(id, { assigneeIds: ['beto'] }, A);
  assert.deepEqual([...new Set((await queue(id, { status: 'Pendiente', kind: 'Recordatorio' })).map((r) => r.userId))], ['beto']);
  await tasks.completeTask(id, A);
  assert.deepEqual(await pending(id), []);
  await tasks.changeTaskStatus(id, { status: 'Pendiente' }, A);
  assert.deepEqual(await pending(id), [1440, 4320]);
  await tasks.changeTaskStatus(id, { status: 'Cancelada' }, A);
  assert.deepEqual(await pending(id), []);
  await tasks.removeTask(id, A);
  assert.equal((await queue(id)).length, 0);
});

test('Google: el pedido solo lo puede terminar quien lo empezó, y el permiso queda cifrado', async () => {
  const { url } = account.startConnection('ana');
  const params = new URL(url).searchParams;
  assert.equal(params.get('scope'), 'https://www.googleapis.com/auth/calendar.app.created');
  const state = params.get('state');
  await assert.rejects(account.finishConnection('beto', { code: 'x', state }), /no es válida/);
  await assert.rejects(account.finishConnection('ana', { code: 'x', state: `${state}x` }), /no es válida/);
  const scope = g.scope; g.scope = 'otro';
  await assert.rejects(account.finishConnection('ana', { code: 'x', state }), /Falta aceptar/);
  g.scope = scope;
  assert.equal((await account.finishConnection('ana', { code: 'x', state })).status, 'Conectada');
  const row = await m.GoogleAccount.findByPk('ana');
  assert.doesNotMatch(row.refreshTokenEnc, /permiso-secreto/);
  assert.equal(account.refreshTokenOf(row), 'permiso-secreto');
  // El texto cifrado de una persona no sirve en la fila de otra
  assert.throws(() => account.refreshTokenOf({ userId: 'beto', status: 'Conectada', refreshTokenEnc: row.refreshTokenEnc }));
  await calSweep();
});

test('Google: cada persona ve solo lo suyo, con los avisos elegidos, y el evento sigue a la tarea', async () => {
  await connect('beto');
  await calSweep();
  const calOf = async (u) => g.calendars.get((await m.GoogleAccount.findByPk(u)).calendarId);
  const find = async (u, t) => [...(await calOf(u)).values()].filter((e) => e.summary.includes(t));

  const { data: { id }, sync } = await tasks.createTask({ title: 'Evento', dueDate: '2099-05-10', dueTime: '10:30', companyId: 1, assigneeIds: ['ana', 'caro'], reminderOffsets: [1440, 120] }, A);
  assert.deepEqual(sync.calendar, { status: 'synced', withoutCalendar: ['Persona caro'] });
  const [e] = await find('ana', 'Evento');
  assert.deepEqual(e.reminders.overrides.map((o) => o.minutes), [1440, 120]);
  assert.equal(e.start.dateTime, '2099-05-10T13:30:00.000Z');
  assert.match(e.description, /Empresa: Empresa 1/);
  assert.equal(e.attendees, undefined);
  assert.equal((await find('beto', 'Evento')).length, 0);

  // Pasa a día completo: 1 día antes suena a las 9:00 (900 minutos antes de las 00:00)
  await tasks.updateTask(id, { dueDate: '2099-05-12', dueTime: null }, A);
  const [e2] = await find('ana', 'Evento');
  assert.equal(e2.id, e.id); assert.equal(e2.start.date, '2099-05-12'); assert.equal(e2.end.date, '2099-05-13'); assert.equal(e2.start.dateTime, null);
  assert.deepEqual(e2.reminders.overrides.map((o) => o.minutes), [900]);

  await tasks.updateTask(id, { assigneeIds: ['beto'] }, A);
  assert.equal((await find('ana', 'Evento')).length, 0);
  assert.equal((await find('beto', 'Evento')).length, 1);
  await tasks.completeTask(id, A);
  await until(async () => (await find('beto', '✓ Evento')).length === 1, 'evento finalizado');
  await tasks.changeTaskStatus(id, { status: 'Cancelada' }, A);
  await until(async () => (await find('beto', 'Evento')).length === 0, 'evento borrado al cancelar');
});

test('Google caído o lento: la tarea se guarda y se sincroniza después, también el borrado', async () => {
  g.down = true;
  const { data, sync } = await tasks.createTask({ title: 'Caido', dueDate: '2099-05-10', assigneeIds: ['ana'] }, A);
  assert.equal(sync.calendar.status, 'pending'); assert.equal(data.calendarStatus, 'Pendiente');
  g.down = false; await calSweep();
  assert.equal(allEvents().filter((e) => e.summary === 'Caido').length, 1);
  g.down = true;
  await tasks.removeTask(data.id, A);
  await until(async () => (await m.CalendarEventDeletion.count({ where: { attempts: 1 } })) === 1, 'borrado anotado');
  g.down = false; await calSweep();
  assert.equal(allEvents().filter((e) => e.summary === 'Caido').length, 0);
  assert.equal(await m.CalendarEventDeletion.count(), 0);

  g.slow = 7000;
  const t0 = Date.now();
  const slow = await tasks.createTask({ title: 'Lento', dueDate: '2099-05-10', assigneeIds: ['ana'] }, A);
  assert.ok(Date.now() - t0 < 6500); assert.equal(slow.sync.calendar.status, 'pending');
  g.slow = 0;
  await until(async () => { await calSweep(); return allEvents().filter((e) => e.summary === 'Lento').length === 1; }, 'evento lento');
});

test('Google: permiso quitado pide reconectar una sola vez; calendario borrado se rehace', async () => {
  g.calendars.delete((await m.GoogleAccount.findByPk('ana')).calendarId);
  const { sync } = await tasks.createTask({ title: 'Rehecho', dueDate: '2099-05-10', assigneeIds: ['ana'] }, A);
  assert.equal(sync.calendar.status, 'synced');
  await calSweep();
  assert.equal(allEvents().filter((e) => e.summary === 'Rehecho').length, 1);
  assert.equal(allEvents().filter((e) => e.summary === 'Lento').length, 1, 'también vuelven las anteriores');

  g.revoked = true;
  await tasks.createTask({ title: 'Revocado', dueDate: '2099-05-10', assigneeIds: ['ana'] }, A);
  await tasks.createTask({ title: 'Revocado 2', dueDate: '2099-05-10', assigneeIds: ['ana'] }, A);
  assert.equal((await account.getStatus('ana')).status, 'Reconectar');
  assert.equal(await m.Notification.count({ where: { userId: 'ana', type: 'google_reconectar' } }), 1);
  g.revoked = false;
  await connect('ana'); await calSweep();
  await until(async () => { await calSweep(); return allEvents().filter((e) => e.summary.startsWith('Revocado')).length === 2; }, 'al reconectar se pone al día');
  assert.equal(allEvents().filter((e) => e.summary === 'Rehecho').length, 1, 'sin duplicar');

  assert.equal((await account.disconnect('ana')).status, 'Desconectada');
  assert.equal((await m.GoogleAccount.findByPk('ana')).refreshTokenEnc, null);
});

test('integraciones apagadas: queda todo en la cola y no se envía nada', async () => {
  env.taskIntegrations = false;
  const antes = mails.length;
  const { data, sync } = await tasks.createTask({ title: 'Apagado', ...inHours(100), assigneeIds: ['beto'] }, A);
  await makeDue(data.id);
  assert.deepEqual(await reminders.runReminderSweep(), { disabled: true });
  assert.equal(sync.calendar.status, 'not_configured');
  assert.equal(mails.length, antes);
  assert.equal((await queue(data.id, { status: 'Pendiente' })).length, 2);
  env.taskIntegrations = true;
});

test('endpoint del cron: exige la clave y no usa sesión; sin clave configurada no existe', async () => {
  const run = async (secret, port, fn) => {
    const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, TASK_INTEGRATIONS_ENABLED: 'false', CRON_SECRET: secret, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
    try {
      await new Promise((r) => { server.stdout.on('data', (d) => String(d).includes('puerto') && r()); });
      await fn((key, method = 'POST') => fetch(`http://127.0.0.1:${port}/api/jobs/task-reminders`, { method, headers: key ? { 'x-cron-key': key } : {} }).then((r) => r.status));
    } finally { server.kill(); }
  };
  await run(CRON_SECRET, 3971, async (call) => {
    assert.equal(await call(), 401); assert.equal(await call('mala'), 401); assert.equal(await call(CRON_SECRET), 200); assert.equal(await call(CRON_SECRET, 'GET'), 401);
  });
  await run('', 3972, async (call) => { assert.equal(await call(), 404); assert.equal(await call('x'), 404); });
});
