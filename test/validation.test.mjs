// Pruebas unitarias de la validación de datos de entrada (src/shared/utils/validation.js).
// No usan base de datos: cada función recibe un valor y devuelve el dato limpio o lanza un error 400.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidCuit, formatCuit, parseDate, required, oneOf, number, text } from '../src/shared/utils/validation.js';

// Verifica que la función lance un AppError 400 de validación para el campo indicado
const assertBadRequest = (fn, field) => {
  assert.throws(fn, (err) => err.status === 400 && err.code === 'VALIDATION' && field in (err.fields || {}));
};

test('isValidCuit controla el dígito verificador de AFIP', () => {
  assert.equal(isValidCuit('20-12345678-6'), true);
  assert.equal(isValidCuit('20123456786'), true);
  assert.equal(isValidCuit('20-12345678-5'), false); // dígito verificador incorrecto
  assert.equal(isValidCuit('20-1234567-6'), false); // le falta un dígito
  assert.equal(isValidCuit(''), false);
});

test('formatCuit deja el CUIT como XX-XXXXXXXX-X', () => {
  assert.equal(formatCuit('20123456786'), '20-12345678-6');
  assert.equal(formatCuit(' 123 '), '123'); // si no tiene 11 dígitos lo deja como vino
});

test('parseDate acepta AAAA-MM-DD y rechaza fechas inválidas', () => {
  assert.equal(parseDate('2026-12-08'), '2026-12-08');
  assert.equal(parseDate('2026-12-08T15:30:00Z'), '2026-12-08');
  assert.equal(parseDate(''), null);
  assertBadRequest(() => parseDate('08/12/2026', 'startDate'), 'startDate');
});

test('required informa todos los campos obligatorios que faltan', () => {
  assert.doesNotThrow(() => required({ title: 'Fumigación silo 3', companyId: 4 }, ['title', 'companyId']));
  try {
    required({ title: '   ' }, ['title', 'companyId']);
    assert.fail('tenía que lanzar error');
  } catch (err) {
    assert.equal(err.status, 400);
    assert.deepEqual(err.fields, { title: 'required', companyId: 'required' });
  }
});

test('oneOf, number y text limitan los valores aceptados', () => {
  assert.equal(oneOf('visita', ['visita', 'llamada'], 'type'), 'visita');
  assertBadRequest(() => oneOf('fiesta', ['visita', 'llamada'], 'type'), 'type');

  assert.equal(number('15', 'quantity', { min: 1, integer: true }), 15);
  assertBadRequest(() => number('0', 'quantity', { min: 1 }), 'quantity');
  assertBadRequest(() => number('1.5', 'quantity', { integer: true }), 'quantity');

  assert.equal(text('  Silo bolsa  ', 'name'), 'Silo bolsa');
  assert.equal(text('   ', 'name'), null);
  assertBadRequest(() => text('x'.repeat(11), 'name', 10), 'name');
});
