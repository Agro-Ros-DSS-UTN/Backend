/**
 * @file env.js
 * @description Módulo de configuración centralizada y validación del entorno de ejecución.
 * Carga las variables de entorno desde el archivo `.env` mediante `dotenv`, aplica valores
 * por defecto seguros, parsea tipos de datos (booleanos, números, listas) y valida la presencia
 * de variables críticas para evitar que el backend opere con configuraciones inseguras o incompletas.
 */

import 'dotenv/config';

// Configuración centralizada y validada al arrancar.
// Si falta algo crítico (por ejemplo JWT_SECRET) el servidor NO arranca:
// es preferible un error claro en el deploy a un backend que firma tokens
// con una clave conocida.

/** Determina si el entorno actual corresponde a producción */
const isProd = process.env.NODE_ENV === 'production';

/**
 * Muestra un mensaje de error crítico en la consola y termina de inmediato la ejecución del proceso.
 * @param {string} msg - Mensaje descriptivo del error de configuración.
 */
const fail = (msg) => {
  console.error(`\n[config] ${msg}\n`);
  process.exit(1);
};

/**
 * Obtiene el valor de una variable de entorno obligatoria.
 * Si la variable no existe o es una cadena vacía, aborta el inicio del servidor con un error explícito.
 * @param {string} name - Nombre de la variable de entorno.
 * @returns {string} Valor de la variable de entorno.
 */
const required = (name) => {
  const value = process.env[name];
  if (value === undefined || value === '') fail(`Falta la variable de entorno ${name}.`);
  return value;
};

/**
 * Parsea una variable de entorno como valor booleano.
 * Soporta representaciones afirmativas comunes ('1', 'true', 'si', 'sí', 'yes').
 * @param {string} name - Nombre de la variable de entorno.
 * @param {boolean} def - Valor por defecto si la variable no está configurada.
 * @returns {boolean} Valor booleano resultante.
 */
const bool = (name, def) => {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'si', 'sí', 'yes'].includes(String(v).toLowerCase());
};

/**
 * Transforma una cadena de texto separada por comas en un arreglo de cadenas sin espacios.
 * @param {string} value - Cadena con valores delimitados por coma.
 * @returns {string[]} Lista de valores filtrados y formateados.
 */
const list = (value) =>
  String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** Clave secreta para la firma y verificación de tokens JWT */
const jwtSecret = process.env.JWT_SECRET || '';

// Solo el servidor HTTP necesita la clave de firma; los scripts de base de datos no.
/**
 * Valida que las variables de entorno exclusivas y críticas para el servidor HTTP estén correctamente configuradas.
 * Verifica la existencia de `JWT_SECRET` y que cuente con al menos 32 caracteres para asegurar entropía suficiente.
 */
export const assertServerEnv = () => {
  if (!jwtSecret) fail('Falta la variable de entorno JWT_SECRET.');
  if (jwtSecret.length < 32) {
    fail('JWT_SECRET es demasiado corto: usá al menos 32 caracteres aleatorios (por ejemplo: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))").');
  }
};

/**
 * Objeto global de configuración con todas las propiedades de entorno estructuradas y tipadas.
 */
export const env = {
  /** Indica si se ejecuta en entorno de producción */
  isProd,
  /** Puerto HTTP en el que escuchará el servidor */
  port: Number(process.env.PORT) || 3000,
  /** Lista de orígenes frontend permitidos para CORS */
  frontendOrigins: list(process.env.FRONTEND_URL || 'http://localhost:5173'),
  /** Parámetros de autenticación y generación de tokens JWT */
  jwt: {
    secret: jwtSecret,
    /** Tiempo de vida de un token de sesión estándar */
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    // Sesión larga ("mantener sesión iniciada" en el celular del vendedor)
    // P-5: 3 días (antes 7). Al cambiar contraseña, rol o estado la sesión se corta igual.
    /** Tiempo de vida extendido para sesiones marcadas como permanentes */
    longExpiresIn: process.env.JWT_LONG_EXPIRES_IN || '3d',
    /** Emisor (issuer) esperado del token JWT */
    issuer: 'crm-agroros',
    /** Audiencia (audience) esperada del token JWT */
    audience: 'crm-agroros-web',
  },
  /** Parámetros de conexión a la base de datos MySQL */
  db: {
    /** Nombre de la base de datos relacional */
    name: required('DB_NAME'),
    /** Usuario con privilegios en la base de datos */
    user: required('DB_USER'),
    /** Contraseña del usuario de la base de datos */
    pass: process.env.DB_PASS || '',
    /** Dirección del host del servidor de base de datos */
    host: required('DB_HOST'),
    /** Puerto de escucha del motor MySQL */
    port: Number(process.env.DB_PORT) || 3306,
    /** Indicador de conexión segura mediante SSL/TLS */
    ssl: bool('DB_SSL', true),
    /** Ruta física o contenido del certificado CA */
    sslCa: process.env.DB_SSL_CA || '',
    // Sin certificado de la CA no se puede verificar el servidor. Se mantiene
    // compatible con la configuración actual, pero se avisa en el log.
    /** Rechazar o aceptar certificados de servidor no autorizados */
    sslRejectUnauthorized: bool('DB_SSL_REJECT_UNAUTHORIZED', Boolean(process.env.DB_SSL_CA)),
    /** Habilitar o deshabilitar logging de queries SQL */
    logging: bool('DB_LOGGING', false),
  },
  // Conexiones del pool para Sequelize
  /** Configuración del pool de conexiones para Sequelize */
  dbPool: {
    /** Cantidad máxima de conexiones simultáneas abiertas */
    max: Number(process.env.DB_POOL_MAX) || 10,
    /** Cantidad mínima de conexiones activas en espera */
    min: Number(process.env.DB_POOL_MIN) || 2,
    /** Tiempo máximo en milisegundos para adquirir una conexión antes de lanzar timeout */
    acquire: Number(process.env.DB_POOL_ACQUIRE) || 30_000,
    /** Tiempo máximo en milisegundos que una conexión puede estar ociosa antes de liberarse */
    idle: Number(process.env.DB_POOL_IDLE) || 30_000,
    /** Intervalo de chequeo en milisegundos para recolectar conexiones ociosas */
    evict: Number(process.env.DB_POOL_EVICT) || 30_000,
  },
  // Aplicar migraciones pendientes al arrancar. Apagado por defecto: se
  // ejecutan a mano (npm run db:migrate) después de un respaldo. Si quedan
  // pendientes, el servidor no arranca (evita correr código v2 sobre datos v1).
  /** Si debe ejecutar migraciones automáticamente al iniciar el servidor */
  autoMigrate: bool('DB_AUTO_MIGRATE', false),
  /** Límite de tamaño máximo del payload del cuerpo de las solicitudes HTTP */
  bodyLimit: process.env.BODY_LIMIT || '1mb',
  // Para que el rate limit vea la IP real detrás del proxy de Hostinger.
  /** Configuración de confianza en proxies inversos (ej. Hostinger/Nginx) para determinar la IP del cliente */
  trustProxy: process.env.TRUST_PROXY ?? (isProd ? '1' : 'false'),
  // Mails de tareas y Google Calendar. Apagado por defecto: así una PC de desarrollo
  // conectada a la base real no envía nada. Se prende solo en producción.
  /** Habilita el envío de mails de tareas y la sincronización con Google Calendar */
  taskIntegrations: bool('TASK_INTEGRATIONS_ENABLED', false),
  /** Enviar un mail a la persona cuando le asignan una tarea */
  taskAssignedEmail: bool('TASK_ASSIGNED_EMAIL', true),
  /** Dirección pública del CRM, para los links de los mails y del calendario */
  appUrl: (process.env.APP_URL || list(process.env.FRONTEND_URL)[0] || 'http://localhost:5173').replace(/\/+$/, ''),
  /** Clave que envía el cron de Hostinger (mínimo 32 caracteres) */
  cronSecret: process.env.CRON_SECRET || '',
  /** Casilla que envía los mails del CRM */
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    /** true con el puerto 465 (SSL); false con el 587 (STARTTLS) */
    secure: bool('SMTP_SECURE', (Number(process.env.SMTP_PORT) || 587) === 465),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  },
  /** Credenciales OAuth2 para que cada usuario conecte su Google Calendar */
  google: {
    clientId: process.env.GOOGLE_OAUTH_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_OAUTH_REDIRECT_URI || '',
    /** Clave de 32 bytes (hex o base64) que cifra los permisos guardados */
    tokenKey: process.env.GOOGLE_TOKEN_KEY || '',
  },
};
