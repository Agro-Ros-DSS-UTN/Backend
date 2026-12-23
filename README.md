# AgroRosario

**Aplicación web de comunicación interna para Agroquímica Rosario**
Trabajo Práctico — UTN FRRo, Ingeniería en Sistemas de Información

---

## Descripción

AgroRosario digitaliza la comunicación entre los vendedores y la administración de una empresa agroquímica, reemplazando la gestión manual (llamadas telefónicas y mensajes de WhatsApp) por una plataforma centralizada. Permite planificar objetivos comerciales, organizar hojas de ruta, registrar el resultado de cada visita o llamada, y hacer seguimiento del proceso de ventas de punta a punta.

## Objetivo

Optimizar la operativa comercial de la empresa mediante:

- La asignación de objetivos semanales de visitas y ventas a cada vendedor.
- La organización de hojas de ruta.
- El registro estructurado de actividades en campo (visitas, llamadas, adjuntos).
- El seguimiento del proceso comercial de cada cliente, desde el primer contacto hasta el cierre de la venta.
- La generación de tareas de seguimiento y reportes para la administración.

## Roles de usuario

| Rol | Permisos principales |
|---|---|
| **Administración** | Asigna objetivos y hojas de ruta a los vendedores, crea tareas de seguimiento, gestiona promociones, visualiza reportes y estadísticas de todo el equipo. |
| **Vendedor** | Consulta sus objetivos y hoja de ruta asignados, registra actividades (visitas/llamadas) con adjuntos, hace seguimiento de sus clientes y oportunidades. |

## Funcionalidades principales

- **Gestión de usuarios**: registro, login y permisos diferenciados por rol (JWT).
- **Objetivos y hoja de ruta**: la administración define metas semanales (clientes a visitar, productos a ofrecer, promociones vigentes) y arma rutas para cada vendedor.
- **Registro de actividades**: formulario de carga de visitas/llamadas, con adjuntos (fotos, documentos, audios) y generación automática de tareas de seguimiento.
- **Seguimiento comercial (pipeline)**: cada relación comercial se rastrea como una oportunidad, con su propio estado (Prospecto → Contactado → Cotizado → Ganada / Perdida), volumen potencial y facturado.
- **Panel de administración**: visualización del progreso del equipo, reportes semanales/mensuales y alertas (clientes sin contacto, oportunidades estancadas).
- **Órdenes de servicio**: fumigaciones con técnicos asignados, productos aplicados y evaluación; tablero de servicios por empresa.

## Arquitectura y stack tecnológico

| Parte | Tecnología |
|---|---|
| Frontend | React 18 + Vite + React Router (JavaScript), Leaflet para los mapas — repositorio aparte |
| Backend | Node.js + Express 5 + Sequelize 6 (JavaScript, módulos ES), API REST |
| Base de datos | MariaDB 11 (compatible con MySQL) en Hostinger; el esquema lo manejan migraciones versionadas |
| Autenticación | JWT con permisos por rol (administrador / vendedor) |
| Servicios externos | Correo SMTP (recordatorios de tareas) y Google Calendar (opcionales) |
| Despliegue | Hostinger publica la rama `main` de cada repositorio |

### Backend en capas

Cada entidad del modelo de dominio tiene su carpeta en `src/modules/<entidad>/` con estas capas:

| Capa | Archivo | Qué hace | Qué **no** hace |
|---|---|---|---|
| Rutas | `xxx.routes.js` | Dice qué método y dirección llama a qué controlador, y qué middlewares pasan antes (rol de administrador, límite de intentos). | No tiene lógica. |
| Controller | `xxx.controller.js` | Recibe la request, toma los datos (`req.body`, `req.params`, el usuario del token) y devuelve la response con su código HTTP. | No decide reglas de negocio ni toca la base. |
| Service | `xxx.service.js` | La **lógica de negocio**: validaciones, permisos de propiedad (un vendedor solo ve lo suyo), cálculos, transacciones y cómo se arma el JSON de respuesta. | No escribe consultas: le pide los datos al repository. |
| Repository | `xxx.repository.js` | Todo el **acceso a datos**: consultas Sequelize a la base. Las APIs externas también son repositories (`src/shared/repositories/mail.repository.js`, `googleCalendar.repository.js`). | No decide reglas. |
| Entity | `xxx.entity.js` | El modelo Sequelize de **una tabla**: columnas, tipos y valores permitidos. | No tiene lógica de negocio. |

Las tablas de detalle o intermedias (por ejemplo `opportunityItem`, `roadmapStop`, `taskAssignee`) tienen solo su
entity, en la carpeta de su entidad principal, y las maneja el repository de esa entidad. Las relaciones entre
entities están todas juntas en `src/shared/models/index.js`.

**Ejemplo: `POST /opportunities` (crear una oportunidad)**

1. `server.js` aplica lo común a toda la API: cabeceras de seguridad, CORS, límite de pedidos y
   `authenticateAll`, que verifica el token y deja el usuario en `req.user`.
2. **Rutas** — `src/shared/routes/index.js` monta `opportunity.routes.js`, que tiene
   `router.post('/opportunities', opportunities.create)`.
3. **Controller** — `opportunity.controller.create` le pasa a la capa de servicio el body y quién es el usuario
   (`admin`, `currentUserId`) y responde `201 { message: 'Oportunidad creada', data }`.
4. **Service** — `opportunity.service.createNewOpportunity` abre una transacción y aplica las reglas: título por
   defecto, empresa obligatoria, un vendedor solo puede crearla a su nombre, la empresa, el contacto y el responsable
   tienen que existir, estado inicial `Prospecto`, y guarda los productos/servicios ofrecidos.
5. **Repository** — `opportunity.repository` hace las consultas: `findCompanyById`, `create`, `replaceItems`,
   `findByIdWithSummary`.
6. **Entity** — `Opportunity` (`opportunity.entity.js`) y `OpportunityItem` (`opportunityItem.entity.js`).
7. **Base** — se insertan filas en `opportunities` y `opportunity_items`.

Si algo falla, el service lanza un error (`badRequest`, `forbidden`…) y `errorHandler.middleware.js` lo
convierte en `{ message, code, fields }` con el código HTTP correspondiente.

### Carpetas del backend

```text
server.js                      Arranque: seguridad, autenticación, rutas, verificación de migraciones
src/
├── modules/                   Una carpeta por entidad
│   ├── activity/              activity.{routes,controller,service,repository,entity}.js + attachment.entity.js
│   ├── catalog-item/          catalogItem.* (productos y servicios: /catalog, /products, /services)
│   ├── company/               company.* + companyCrop.entity.js
│   ├── contact/               contact.* + contactPhone.entity.js
│   ├── crop/                  crop.*
│   ├── dashboard/             dashboard.{routes,controller,service,repository}.js (tablero general, sin tabla propia)
│   ├── employee/              employee.*
│   ├── internal-note/         internalNote.*
│   ├── locality/              locality.*
│   ├── notification/          notification.*
│   ├── objective/             objective.* + objectiveCompany/objectiveItem/objectivePromotion.entity.js
│   ├── opportunity/           opportunity.* + opportunityItem.entity.js
│   ├── product-line/          productLine.*
│   ├── promotion/             promotion.* + promotionItem.entity.js
│   ├── province/              province.*
│   ├── roadmap/               roadmap.* + roadmapStop.entity.js
│   ├── service-order/         serviceOrder.* + serviceOrderEmployee/appliedProduct/serviceEvaluation.entity.js
│   ├── task/                  task.* + taskAssignee.entity.js + taskReminders.job.js
│   └── user/                  user.* (incluye /auth) + userLocality.entity.js (zona del vendedor)
└── shared/                    Lo que usan todos los módulos
    ├── config/                Variables de entorno validadas (env.js) y conexión a la base (database.js)
    ├── db/                    Motor de migraciones (migrator.js, schema.js); las migraciones quedan solo en la PC
    ├── middlewares/           Autenticación y roles, seguridad (CORS, límites), manejo de errores
    ├── models/index.js        Importa cada entity y declara las relaciones entre tablas
    ├── repositories/          APIs externas: mail.repository.js (SMTP), googleCalendar.repository.js
    ├── routes/index.js        Monta los xxx.routes.js de cada entidad
    └── utils/                 Respuestas y errores HTTP (http.js), validación de datos (validation.js)
```

`xxx.*` indica los cinco archivos de la entidad: `routes`, `controller`, `service`, `repository` y `entity`.

## Modelo de dominio (resumen)

Entidades principales del sistema:

- **Usuario** (`User`, rol administrador o vendedor) con su zona de trabajo (`UserLocality`)
- **Empresa** (`Company`: CUIT, tipo, superficie, jerarquía madre → región → subsede) y **Contacto** (`Contact`)
- **Oportunidad** (`Opportunity`): negociación entre un vendedor y una empresa, con estado y productos/servicios ofrecidos
- **Actividad** (`Activity`): cada visita, llamada o mensaje, con adjuntos (`Attachment`)
- **Tarea** (`Task`), **Objetivo** (`Objective`) y **Hoja de ruta** con paradas (`Roadmap`, `RoadmapStop`)
- **Catálogo**: líneas de producto (`ProductLine`) e ítems producto/servicio (`CatalogItem`); **Cultivo** (`Crop`)
- **Promoción** (`Promotion`), **Nota interna** (`InternalNote`) y **Notificación** (`Notification`)
- **Empleado** (`Employee`) y **Orden de servicio** (`ServiceOrder`) con productos aplicados y evaluación
- **Provincia / Localidad**: ubicación de las empresas

El modelo completo, con atributos y multiplicidades, está en el repositorio [Proposal](https://github.com/Agro-Ros-DSS-UTN/Proposal) (`MD-DSW.drawio.png`).

## Metodología de trabajo

El proyecto sigue un enfoque en **cascada**, con documentación formal versionada en cada etapa (minutas de reunión, especificación de requerimientos, modelo de dominio). Cada entregable queda registrado con su fecha, versión y autor para mantener trazabilidad de los cambios.

## Repositorios

- **Backend**: [Agro-Ros-DSS-UTN/Backend](https://github.com/Agro-Ros-DSS-UTN/Backend)
- **Frontend**: [Agro-Ros-DSS-UTN/Frontend](https://github.com/Agro-Ros-DSS-UTN/Frontend)

## Integrantes

| Legajo | Nombre |
|---|---|
| 54756 | Jager, Mateo |
| 54508 | Torrezan, Marco |
| 54162 | Oertlin Merini, María Victoria |
| 54400 | Fernández González, Manuel |

## Instalación y ejecución

**Requisitos:** Node.js 22 o superior, npm y un servidor MySQL 8 / MariaDB 11 (local o en la nube).

1. Clonar e instalar las dependencias:
   ```bash
   git clone https://github.com/Agro-Ros-DSS-UTN/Backend.git
   cd Backend
   npm install
   ```
2. Crear una base **vacía** en MySQL/MariaDB, por ejemplo `crm_test`:
   ```sql
   CREATE DATABASE crm_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. Copiar `.env.example` como `.env` y completar `DB_HOST`, `DB_PORT`, `DB_NAME=crm_test`, `DB_USER`, `DB_PASS`,
   `DB_SSL=false` (base local) y un `JWT_SECRET` de 32 caracteres o más.
4. Crear las tablas y los datos de prueba (solo funciona con bases cuyo nombre termina en `_test` o `_ci`):
   ```bash
   node test/setup-db.mjs
   ```
   Crea 3 usuarios con la clave `Prueba#2026`: `admin1` (administrador), `vend1` y `vend2` (vendedores),
   10 empresas y 5 contactos.
5. Levantar la API:
   ```bash
   npm run dev      # ambiente de desarrollo, http://localhost:3000
   npm start        # ambiente de producción (NODE_ENV=production)
   ```
   `GET http://localhost:3000/api/health` responde `{ "status": "ok" }` si la API y la base funcionan.
6. Levantar el frontend (repositorio [Frontend](https://github.com/Agro-Ros-DSS-UTN/Frontend)) con `VITE_API_URL=http://localhost:3000`.

### Ambientes

| Ambiente | Cómo se activa | Base de datos |
|---|---|---|
| Desarrollo | `npm run dev` con `NODE_ENV=development` en `.env` | Local o de desarrollo |
| Prueba | `npm test` en la PC o en GitHub Actions (`.github/workflows/ci.yml`) | Vacía, nombre terminado en `_test` / `_ci` |
| Producción | `npm start` (`NODE_ENV=production`) en Hostinger | MariaDB de producción (variables cargadas en el panel del hosting) |

## Tests

```bash
npm test
```

Ejecuta `test/setup-db.mjs` (recrea las tablas de la base de prueba) y después todos los `test/*.test.mjs` con el
runner nativo de Node (`node --test`). Se ejecutan también en cada push y pull request (GitHub Actions, con una
MariaDB temporal).

| Archivo | Tipo | Qué prueba |
|---|---|---|
| `test/api.test.mjs` | Integración | Levanta el servidor real y prueba 10 flujos: listados, permisos admin/vendedor, oportunidades ajenas, zona del vendedor, costo del catálogo, archivos, búsqueda, sesión y límite de intentos |
| `test/roles.test.mjs` | Unitario | Niveles de acceso: `normalizeRole`, `requireAdmin`, `requireRole` y el rol dentro del token |
| `test/validation.test.mjs` | Unitario | Validación de datos: CUIT, fechas, campos obligatorios, números, listas de valores y textos |

Los tests unitarios no necesitan base: se pueden correr solos con `node --test test/roles.test.mjs test/validation.test.mjs`.

## Documentación

- **API:** [API.md](API.md): endpoints, permisos por rol, formato de errores y ejemplos de los casos de uso.
- **Propuesta, casos de uso (CUU01, CUU02, CUU06), minuta y modelo de dominio:** repositorio [Proposal](https://github.com/Agro-Ros-DSS-UTN/Proposal).

## Deploy

- **Aplicación:** https://portal.agroquimicarosario.com (Hostinger publica automáticamente la rama `main` de cada repositorio).
- **Credenciales de prueba y contacto:** se envían con el formulario de entrega de la cátedra (no se publican en el repositorio).

---

## Backend v2: puesta en marcha

### Variables de entorno 

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` | sí | Conexión a MySQL/MariaDB |
| `DB_SSL` | no (`true`) | Conexión cifrada |
| `DB_SSL_CA` | recomendada | Certificado de la base para verificar el servidor |
| `JWT_SECRET` | sí | 32+ caracteres aleatorios. Sin esto el servidor no arranca |
| `FRONTEND_URL` | sí | Dominio(s) del frontend separados por coma (CORS) |
| `JWT_EXPIRES_IN` / `JWT_LONG_EXPIRES_IN` | no (`8h` / `3d`) | Duración de la sesión normal y de "mantener sesión" |
| `DB_AUTO_MIGRATE` | no (`false`) | Aplicar migraciones al arrancar. En producción, dejar apagado |
| `TRUST_PROXY` | no | Saltos de proxy (Hostinger: `1`) para ver la IP real en el límite de intentos |
| `TASK_INTEGRATIONS_ENABLED` | no (`false`) | Envía los mails de tareas y sincroniza Google Calendar. `true` solo en producción |
| `TASK_ASSIGNED_EMAIL` | no (`true`) | Mail a la persona cuando le asignan una tarea |
| `APP_URL` | no | Dirección pública del CRM, para los links de los mails (si falta, la primera de `FRONTEND_URL`) |
| `CRON_SECRET` | para el cron | Clave del encabezado `X-Cron-Key`, mínimo 32 caracteres. Sin ella el endpoint responde 404 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | no | Casilla que envía los mails |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_TOKEN_KEY` | no | Google Calendar de cada usuario (OAuth2) |

### Recordatorios de tareas y Google Calendar

- Al guardar una tarea se programa una fila por persona y por aviso en `task_reminders`. Un barrido cada 5 minutos envía lo
  que corresponde. Si SMTP falla, reintenta hasta 5 veces; si la persona no tiene email, le avisa dentro del CRM.
- El barrido lo dispara el **cron de Hostinger**, porque Hostinger apaga la app cuando pasa un tiempo sin visitas:
  `curl -fsS -m 120 -X POST -H "X-Cron-Key: CLAVE" https://URL-DEL-API/api/jobs/task-reminders`, con `*/5 * * * *`.
  `node-cron` hace lo mismo mientras la app está despierta; pueden coincidir sin duplicar mails.
- Cada usuario conecta su cuenta en **Mi perfil → Google Calendar**. El CRM crea ahí el calendario «Tareas CRM» y lleva solo
  las tareas asignadas a esa persona. Pide el permiso `calendar.app.created`, que no alcanza a la agenda personal. El
  permiso se guarda cifrado con `GOOGLE_TOKEN_KEY`.
- En Google Cloud: habilitar Google Calendar API, pantalla de consentimiento externa **en producción** (en prueba, el permiso
  vence a los 7 días) y un ID de cliente OAuth de aplicación web con la misma dirección de `GOOGLE_OAUTH_REDIRECT_URI`.
| `REHEARSAL_DB_NAME`, `REHEARSAL_DB_USER`, `REHEARSAL_DB_PASS` | no | Base de ensayo para `db:rehearse` y `dev:rehearsal` (solo en tu PC; antes `ENSAYO_DB_*`) |

### Comandos

```bash
npm run db:audit          # auditoría de solo lectura (sirve contra producción)
npm run db:backup         # respaldo completo en backups/*.sql (solo lectura)
npm run db:restore -- <archivo.sql> --target=<base>   # deja la base igual al respaldo (--replace si no está vacía)
npm run db:rehearse       # copia producción a la base de ensayo, la migra y verifica (no toca producción)
npm run dev:rehearsal     # API local contra la base de ensayo, sin mails ni calendario
npm run seed:localities:rehearsal  # localidades oficiales en la base de ensayo
npm run localities:resolve         # une las localidades manuales que quedaron sueltas (--apply)
npm run companies:afa              # ordena AFA en regiones y sedes con datos de afascl.coop (--apply)
npm run companies:cleanup          # duplicados, registros de prueba, empresas con sedes y localidades (--apply)
npm run companies:cuit             # CUIT reales (con fuente) donde había uno inventado (--apply)
npm run companies:geocode          # direcciones faltantes (con fuente) y coordenadas validadas con OpenStreetMap (--apply)
npm run db:status         # migraciones aplicadas / pendientes
npm run db:migrate        # aplica las pendientes (hace respaldo _bak_v1_* la primera vez)
npm run seed:localities   # provincias + localidades de las 7 provincias de trabajo (Georef); --all, --dry-run
npm run db:create-admin -- <id> "<Nombre>"   # crea o reactiva un administrador
npm run test:security     # pruebas de seguridad (solo contra una base de prueba)
npm start
```

### Nombres en inglés

Clases, archivos, variables, rutas de la API, campos JSON, tablas y columnas están en inglés; los mensajes al
usuario, los comentarios y los valores guardados (estados, tipos, roles) siguen en español. La equivalencia con
los nombres anteriores y con el diagrama está en [`docs/GLOSSARY.md`](docs/GLOSSARY.md).

### Qué no se sube a GitHub

`docs/`, `scripts/` y `src/shared/db/migrations/` quedan **solo en la PC** (están en `.gitignore`): son la documentación,
los comandos de mantenimiento (`npm run db:*`, `seed:*`, `test:security`) y las migraciones de la base, que se
corren a mano desde la PC. El servidor no los necesita: al arrancar solo verifica que la base tenga aplicada la
última migración que conoce el código (`LATEST_MIGRATION` en `src/shared/db/migrator.js`, que se actualiza al agregar una).
Quien clone el repositorio necesita una copia de esas carpetas para migrar o mantener la base.
