import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

// Configurar entorno mínimo antes de importar módulos que leen env.js
process.env.DB_NAME = process.env.DB_NAME || 'crm_test';
process.env.DB_USER = process.env.DB_USER || 'crm';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-0123456789abcdef0123456789abcdef';
process.env.CAPTCHA_ENABLED = 'true';

const { createCaptchaChallenge, verifyCaptchaToken, verifyCaptcha } = await import('../src/shared/middlewares/captcha.middleware.js');
const { authenticateAll } = await import('../src/shared/middlewares/auth.middleware.js');
const { noCache, captchaLimiter } = await import('../src/shared/middlewares/security.middleware.js');

const decodeSvgFromDataUrl = (dataUrl) => {
  const prefix = 'data:image/svg+xml;base64,';
  assert.ok(dataUrl.startsWith(prefix), 'captchaImage debe ser un data URL SVG en base64');
  return Buffer.from(dataUrl.slice(prefix.length), 'base64').toString('utf8');
};

const extractCodeFromSvg = (svg) => {
  const matches = [...svg.matchAll(/<text[^>]*>([A-Z0-9])<\/text>/g)];
  return matches.map((m) => m[1]).join('');
};

test('createCaptchaChallenge genera SVG válido y no filtra el código en el token', () => {
  const { captchaToken, captchaImage, expiresIn } = createCaptchaChallenge();
  assert.equal(typeof captchaToken, 'string');
  assert.ok(captchaToken.includes('.'));
  assert.ok(expiresIn >= 30);

  const svg = decodeSvgFromDataUrl(captchaImage);
  const code = extractCodeFromSvg(svg);
  assert.equal(code.length, 5);

  const [encoded] = captchaToken.split('.');
  const decodedPayload = Buffer.from(encoded, 'base64url').toString('utf8');
  assert.equal(decodedPayload.includes(code), false, 'el código en texto plano no debe estar en el token');
});

test('verifyCaptchaToken rechaza campos faltantes o token adulterado', () => {
  assert.deepEqual(verifyCaptchaToken('', ''), {
    ok: false,
    status: 400,
    code: 'CAPTCHA_REQUIRED',
    message: 'Completá el código de verificación.',
  });

  const { captchaToken, captchaImage } = createCaptchaChallenge();
  const code = extractCodeFromSvg(decodeSvgFromDataUrl(captchaImage));
  const [encoded, sig] = captchaToken.split('.');
  const tampered = `${encoded}.${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`;

  const res = verifyCaptchaToken(tampered, code);
  assert.equal(res.ok, false);
  assert.equal(res.status, 403);
  assert.equal(res.code, 'CAPTCHA_INVALID');
});

test('verifyCaptchaToken consume el desafío al primer intento (anti-replay y anti-fuerza bruta)', () => {
  // 1. Respuesta correcta: pasa la primera vez, falla si se reintenta (replay)
  const c1 = createCaptchaChallenge();
  const code1 = extractCodeFromSvg(decodeSvgFromDataUrl(c1.captchaImage));
  assert.deepEqual(verifyCaptchaToken(c1.captchaToken, `  ${code1.toLowerCase()}  `), { ok: true });

  const replay = verifyCaptchaToken(c1.captchaToken, code1);
  assert.equal(replay.ok, false);
  assert.equal(replay.status, 403);
  assert.equal(replay.code, 'CAPTCHA_EXPIRED');

  // 2. Respuesta incorrecta: también consume el token para impedir fuerza bruta sobre el mismo desafío
  const c2 = createCaptchaChallenge();
  const code2 = extractCodeFromSvg(decodeSvgFromDataUrl(c2.captchaImage));
  const wrong = verifyCaptchaToken(c2.captchaToken, 'ZZZZZ');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, 'CAPTCHA_INVALID');

  const retryWithRealCode = verifyCaptchaToken(c2.captchaToken, code2);
  assert.equal(retryWithRealCode.ok, false);
  assert.equal(retryWithRealCode.code, 'CAPTCHA_EXPIRED');
});

test('flujo HTTP completo de /auth/captcha y middleware verifyCaptcha detrás de authenticateAll', async () => {
  const app = express();
  app.use(express.json());
  app.use(authenticateAll);
  app.get('/auth/captcha', noCache, captchaLimiter, (req, res) => {
    res.json({ enabled: true, ...createCaptchaChallenge() });
  });
  app.post('/auth/login', verifyCaptcha, (req, res) => {
    res.json({ ok: true });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    // /auth/captcha debe responder 200 sin autenticación y con no-store
    const capRes = await fetch(`${base}/auth/captcha`);
    assert.equal(capRes.status, 200);
    assert.ok((capRes.headers.get('cache-control') || '').includes('no-store'));
    const capData = await capRes.json();
    assert.equal(capData.enabled, true);

    // Login sin CAPTCHA debe dar 400
    const missingRes = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idUser: 'admin1', password: 'x' }),
    });
    assert.equal(missingRes.status, 400);

    // Login con CAPTCHA válido debe pasar verifyCaptcha (200)
    const code = extractCodeFromSvg(decodeSvgFromDataUrl(capData.captchaImage));
    const okRes = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        idUser: 'admin1',
        password: 'x',
        captchaToken: capData.captchaToken,
        captchaAnswer: code,
      }),
    });
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), { ok: true });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
