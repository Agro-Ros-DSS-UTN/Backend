// Pruebas unitarias de los niveles de acceso (admin / vendedor).
// No usan base de datos: prueban las funciones del middleware de autenticación por separado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

// Entorno mínimo antes de importar módulos que leen env.js
process.env.DB_NAME = process.env.DB_NAME || 'crm_test';
process.env.DB_USER = process.env.DB_USER || 'crm';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-0123456789abcdef0123456789abcdef';

const { normalizeRole, requireRole, requireAdmin, isAdmin, generateToken } = await import('../src/shared/middlewares/auth.middleware.js');

// Ejecuta un middleware con un req armado a mano y devuelve lo que recibió next()
const runMiddleware = (mw, user) => {
  let received = 'no-llamado';
  mw({ user }, {}, (err) => { received = err; });
  return received;
};

test('normalizeRole lleva los nombres de rol de la base a admin / vendedor', () => {
  assert.equal(normalizeRole('Administrador'), 'admin');
  assert.equal(normalizeRole('  administración '), 'admin');
  assert.equal(normalizeRole('ADMIN'), 'admin');
  assert.equal(normalizeRole('Vendedor'), 'vendedor');
  // Cualquier otro valor no da permisos
  assert.equal(normalizeRole('tecnico'), 'unknown');
  assert.equal(normalizeRole(undefined), 'unknown');
});

test('requireAdmin deja pasar al admin y rechaza al vendedor y a quien no inició sesión', () => {
  assert.equal(runMiddleware(requireAdmin, { id: 'admin1', role: 'admin' }), undefined);

  const vendedor = runMiddleware(requireAdmin, { id: 'vend1', role: 'vendedor' });
  assert.equal(vendedor.status, 403);
  assert.equal(vendedor.code, 'FORBIDDEN_ACTION');

  const sinSesion = runMiddleware(requireAdmin, undefined);
  assert.equal(sinSesion.status, 403);
});

test('requireRole acepta varios roles permitidos', () => {
  const ambos = requireRole('admin', 'vendedor');
  assert.equal(runMiddleware(ambos, { role: 'vendedor' }), undefined);
  assert.equal(runMiddleware(ambos, { role: 'admin' }), undefined);
  assert.equal(runMiddleware(ambos, { role: 'unknown' }).status, 403);
});

test('isAdmin y el token llevan el rol normalizado', () => {
  assert.equal(isAdmin({ user: { role: 'admin' } }), true);
  assert.equal(isAdmin({ user: { role: 'vendedor' } }), false);
  assert.equal(isAdmin({}), false);

  // El token guarda el rol ya normalizado: el resto de la API solo compara con 'admin' o 'vendedor'
  const token = generateToken({ idUser: 'admin1', role: 'Administrador', tokenVersion: 2 });
  const payload = jwt.decode(token);
  assert.equal(payload.sub, 'admin1');
  assert.equal(payload.role, 'admin');
  assert.equal(payload.tv, 2);
  assert.equal(payload.lng, 0);
});
