/**
 * @file server.js
 * @description Punto de entrada principal del servidor backend de la aplicación CRM AgroRos.
 * Configura la instancia de Express, middlewares globales de seguridad (CORS, Helmet/headers, rate limiting),
 * compresión de respuestas, parseo de cuerpos JSON con límites dinámicos, rutas públicas y autenticadas,
 * manejo centralizado de errores, conexión a la base de datos MySQL con migraciones automáticas
 * y ejecución de tareas programadas (cron jobs) para recordatorios de tareas.
 */

import express from 'express';
import cors from 'cors';
import compression from 'compression';
import cron from 'node-cron';
import { env, assertServerEnv } from './src/shared/config/env.js';
import { sequelize } from './src/shared/models/index.js';
import routes from './src/shared/routes/index.js';
import { authenticateAll } from './src/shared/middlewares/auth.middleware.js';
import { securityHeaders, apiLimiter } from './src/shared/middlewares/security.middleware.js';
import { errorHandler, notFoundHandler } from './src/shared/middlewares/errorHandler.middleware.js';
import { asyncHandler } from './src/shared/utils/http.js';
import { pendingMigrations, runMigrations } from './src/shared/db/migrator.js';
import { requireCronKey } from './src/shared/middlewares/cronAuth.middleware.js';
import { runTaskJobs } from './src/modules/task/taskReminders.job.js';

// Valida que todas las variables de entorno requeridas estén correctamente configuradas antes de iniciar.
assertServerEnv();

// Inicialización de la aplicación Express
const app = express();

// Deshabilita la cabecera 'X-Powered-By' para no revelar que el servidor corre sobre Express (buena práctica de seguridad).
app.disable('x-powered-by');

// Configuración de confianza en proxies reversos (por ejemplo, Nginx, Cloudflare o balanceadores de carga).
app.set('trust proxy', /^\d+$/.test(String(env.trustProxy)) ? Number(env.trustProxy) : env.trustProxy === 'true');

// Cabeceras de seguridad HTTP básicas (protección contra clickjacking, XSS, MIME sniffing, etc.)
app.use(securityHeaders);

// Configuración de CORS (Cross-Origin Resource Sharing)
app.use(cors({
  origin(origin, cb) {
    // Sin Origin: llamadas del mismo servidor, curl o apps nativas (igual pasan por el token).
    if (!origin || env.frontendOrigins.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600, // Cachea las respuestas preflight (OPTIONS) por 10 minutos
}));

// Respuestas comprimidas (gzip): las listas pesan hasta 8 veces menos, clave en el
// celular. Las de /auth no se comprimen porque llevan el token de sesión.
app.use(compression({
  threshold: 1024,
  filter: (req, res) => !req.path.startsWith('/auth/') && compression.filter(req, res),
}));

// Los dos lectores de JSON se crean una sola vez: 16 MB para las rutas con archivos
// (fotos, audios, firmas) y el límite general para el resto. 16 MB alcanza para una
// nota de voz de 6 MB + una foto de 5 MB, que en base64 pesan ~14,7 MB (con 10 MB
// esa combinación respondía 413 y la actividad no se guardaba).
const jsonUpload = express.json({ limit: '16mb' });
const jsonDefault = express.json({ limit: env.bodyLimit });

// Middleware para aplicar el parser de JSON adecuado según la ruta (archivos pesados vs solicitudes estándar)
app.use((req, res, next) => {
  const isUploadRoute = req.path.startsWith('/activities') ||
    req.path.includes('/evaluations') ||
    req.path.startsWith('/service-orders') ||
    /^\/users\/[^/]+\/image\/?$/.test(req.path) ||
    req.path.startsWith('/employees') ||
    req.path.startsWith('/catalog') || req.path.startsWith('/products');
  return (isUploadRoute ? jsonUpload : jsonDefault)(req, res, next);
});

// Limitador de tasa de solicitudes (Rate Limiting) para prevenir ataques de fuerza bruta o saturación
app.use(apiLimiter);

// La raíz responde sin sesión, para que abrir la dirección de la API en el
// navegador muestre que está andando en vez de un error de token.
app.get('/', (req, res) => {
  res.json({ name: 'API CRM AgroRos', status: 'ok', health: '/api/health' });
});

// Endpoint público para verificación del estado del servicio y conexión a la base de datos
app.get('/api/health', async (req, res) => {
  try {
    await sequelize.authenticate();
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'db_unavailable' });
  }
});

// Cron de Hostinger: envía los recordatorios de tareas. No usa sesión sino la clave X-Cron-Key;
// además despierta la app, que Hostinger apaga cuando pasa un tiempo sin visitas.
app.post('/api/jobs/task-reminders', requireCronKey, asyncHandler(async (req, res) => {
  res.json(await runTaskJobs());
}));

// Middleware global de autenticación: verifica tokens en las rutas de la API
app.use(authenticateAll);

// Registro del árbol completo de rutas de la aplicación
app.use(routes);

// Middleware para capturar y responder a rutas inexistentes (404 Not Found)
app.use(notFoundHandler);

// Middleware global para el manejo y formateo centralizado de errores
app.use(errorHandler);

/**
 * Función principal de arranque del servidor.
 * Conecta a la base de datos, ejecuta migraciones pendientes, levanta el puerto HTTP
 * y programa los jobs periódicos de recordatorios.
 */
const start = async () => {
  try {
    await sequelize.authenticate();
  } catch (error) {
    console.error('[db] No se pudo conectar a MySQL:', error.original?.code || error.message);
    process.exit(1);
  }

  // El esquema lo manejan las migraciones (src/db/migrations), nunca sequelize.sync().
  const pending = await pendingMigrations(sequelize);
  if (pending.length) {
    if (env.autoMigrate) {
      console.log(`[db] Aplicando ${pending.length} migraciones pendientes…`);
      await runMigrations(sequelize, { log: (m) => console.log(`[db] ${m}`) });
    } else {
      console.error(`[db] Hay ${pending.length} migraciones pendientes (${pending.map((m) => m.name).join(', ')}).`);
      console.error('[db] Ejecutá "npm run db:migrate" desde la PC (con un respaldo previo).');
      process.exit(1);
    }
  }

  // Inicia la escucha de conexiones entrantes en el puerto configurado
  app.listen(env.port, () => console.log(`API CRM AgroRos en el puerto ${env.port}`));

  // Recordatorios de tareas y Google Calendar. Respaldo del cron de Hostinger mientras la app está
  // despierta. Solo con TASK_INTEGRATIONS_ENABLED=true, para que una PC de desarrollo no envíe mails.
  if (env.taskIntegrations) {
    runTaskJobs(); // Al iniciar, lo que quedó atrasado
    cron.schedule('*/5 * * * *', runTaskJobs);
  }
};

// Disparo del proceso de inicio con captura de fallos críticos
start().catch((err) => {
  console.error("[arranque] Error:", err);
  process.exit(1);
});
