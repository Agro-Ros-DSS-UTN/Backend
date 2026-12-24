# Documentación de la API — CRM AgroRos

API REST del backend (Node.js + Express 5). El frontend la consume con `axios` (`src/api/apiClient.js`).

- **URL base local:** `http://localhost:3000` (variable `PORT`, ver `.env.example`).
- **Formato:** JSON en el cuerpo (`Content-Type: application/json`). Las rutas **no** llevan prefijo `/api`, salvo `GET /api/health`.
- **Respuestas correctas:** `{ "data": ... }` (a veces con `message`). Los listados aceptan `?page=` y `?limit=` para paginar.
- **Errores:** siempre `{ "message": "texto en español", "code": "CODIGO", "fields": { campo: "motivo" } }`
  (lo arma `src/shared/middlewares/errorHandler.middleware.js`).

| Código | Cuándo |
|---|---|
| 400 `VALIDATION` / `BAD_JSON` | Faltan campos, formato inválido (fecha, CUIT, número, valor fuera de la lista) o JSON mal formado |
| 401 | Sin token, token vencido o sesión cerrada |
| 403 `FORBIDDEN_ACTION` | El rol o el dueño del registro no permite la acción |
| 404 | El registro o la ruta no existen |
| 409 | Conflicto (duplicado, objetivo superpuesto sin `force`) |
| 413 | Cuerpo demasiado grande |
| 429 | Demasiados intentos (límite de pedidos o de login) |

## Autenticación y niveles de acceso

1. `POST /auth/login` con `{ idUser, password, rememberMe? }` → `{ token, user }`.
2. En el resto de los pedidos: encabezado `Authorization: Bearer <token>`.

El token (JWT HS256) guarda `sub` (usuario), `role` (`admin` o `vendedor`), `tv` (versión del token) y dura 8 h
(o 3 días con `rememberMe`). Todas las rutas exigen token salvo las **públicas**:
`POST /auth/login`, `GET /api/health` y `GET /`.

- **Admin** (`role: administrador`): todo.
- **Vendedor**: sus actividades, tareas, objetivos y hojas de ruta; empresas y contactos (edita los suyos o los de su zona);
  oportunidades propias o sin responsable. En la tabla, **A** = solo admin, **T** = cualquier usuario con sesión
  (el servicio puede restringir por dueño o zona).

## Endpoints

### Sesión y usuarios
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| POST | `/auth/login` | Público | Inicia sesión. Con límite de intentos por IP y por usuario |
| GET | `/auth/me` | T | Usuario de la sesión |
| POST | `/auth/change-password` | T | `{ currentPassword, newPassword }` |
| POST | `/auth/refresh` | T | Renueva el token con la misma duración |
| POST | `/auth/logout-all` | T | Cierra la sesión en todos los dispositivos |
| GET | `/users` | T | Lista de usuarios |
| POST | `/users` | A | Alta: `{ idUser, fullName, password, role, email?, phone? }` |
| GET / PUT | `/users/:idUser` | T | Ver / editar (el vendedor solo a sí mismo) |
| DELETE | `/users/:idUser` | A | Baja |
| GET / PUT | `/users/:idUser/image` | T | Foto de perfil (data URL, se valida el contenido) |
| GET | `/users/:idUser/zone` | T | Localidades de la zona del vendedor |
| PUT | `/users/:idUser/zone` | A | Asigna la zona |

### Territorio
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/provinces` | T | Provincias |
| GET | `/localities`, `/localities/:id` | T | Localidades (filtro por provincia) |
| POST / PUT / DELETE | `/localities`, `/localities/:id` | A | ABM de localidades |

### Empresas, cultivos y contactos
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/companies` | T | Listado con filtros (tipo, búsqueda) |
| POST | `/companies` | T | Alta: `{ legalName, cuit, companyType?, localityId?, level?, parentCompanyId?, cropIds?, existingContactId? }` |
| GET / PUT | `/companies/:id` | T | Detalle / edición (vendedor: si la cargó o está en su zona) |
| DELETE | `/companies/:id` | A | Baja lógica |
| POST | `/companies/:id/restore` | A | Recupera una baja |
| GET | `/companies/:id/tree` | T | Árbol madre → región → subsede |
| GET | `/companies/:id/dashboard` | T | Tablero de servicios de la empresa (CUU06) |
| GET | `/crops` | T | Cultivos |
| POST | `/crops` | A | Alta de cultivo |
| GET | `/contacts` | T | Contactos (filtro por empresa) |
| POST | `/contacts` | T | Alta: `{ fullName, companyId?, email?, jobTitle?, phones? }` |
| GET / PUT | `/contacts/:id` | T | Detalle / edición |
| DELETE | `/contacts/:id` | A | Baja lógica |
| POST | `/contacts/:id/restore` | A | Recupera una baja |

### Catálogo
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/product-lines`, `/product-lines/:id` | T | Líneas de producto |
| POST / PUT / DELETE | `/product-lines`, `/product-lines/:id` | A | ABM de líneas |
| GET | `/catalog`, `/products`, `/services` | T | Ítems (productos y servicios). El costo unitario solo lo ve el admin |
| GET | `/catalog/:id` (también `/products/:id`, `/services/:id`) | T | Detalle |
| POST | `/catalog`, `/products`, `/services` | A | Alta: `{ type: producto\|servicio, name, referencePrice?, unitCost?, serviceType? }` |
| PUT / DELETE | `/catalog/:id` | A | Edición / baja |

### Proceso comercial
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/opportunities` | T | Listado (`?companyId=&open=1&forActivity=1&status=`) |
| POST | `/opportunities` | T | Alta: `{ title, companyId, status?, potential?, expectedCloseDate?, contactId?, userId? }` |
| GET / PUT / DELETE | `/opportunities/:id` | T | Detalle / edición / baja lógica (vendedor: solo las suyas) |
| POST | `/opportunities/:id/restore` | A | Recupera una baja |
| GET | `/activities` | T | Actividades (el vendedor ve solo las propias) |
| POST | `/activities` | T | **CUU01** Registrar actividad (ver abajo) |
| GET / PUT / DELETE | `/activities/:id` | T | Detalle / edición / baja |
| GET | `/attachments/:id` | T | Descarga un adjunto |
| GET | `/tasks` | T | Tareas asignadas o creadas |
| POST | `/tasks` | T | Alta: `{ title, type?, priority?, dueDate?, dueTime?, assigneeIds?, reminderOffsets? }` (ver abajo) |
| GET / PUT / DELETE | `/tasks/:id` | T | Detalle / edición / baja |
| PATCH | `/tasks/:id/complete`, `/tasks/:id/status` | T | Completar / cambiar estado (`Pendiente`, `Finalizada`, `Cancelada`) |
| GET | `/search?q=` | T | Búsqueda global (empresas, contactos, oportunidades, tareas y órdenes) |

**Recordatorios.** `reminderOffsets` es una lista de minutos de anticipación: `10080` (1 semana), `4320` (3 días), `2880`
(2 días), `1440` (1 día) y `120` (2 horas, solo con `dueTime`). `[]` = sin aviso; si no se manda, 1 día antes. El alta y la
edición responden, además de `data`, un bloque `sync`:
`{ reminders: { scheduled, omitted: [{ offset, reason: 'past' | 'needsTime' }], error? }, calendar: { status, withoutCalendar }, withoutEmail }`.
`calendar.status`: `synced`, `pending` (se reintenta solo), `error`, `none` (nadie con Google conectado) o `not_configured`.

### Google Calendar del usuario
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/google-account` | T | Estado de la conexión propia: `{ configured, status, connectedAt }` |
| POST | `/google-account/connect` | T | Devuelve la `url` de Google para aceptar el permiso |
| POST | `/google-account/callback` | T | `{ code, state }` que devolvió Google |
| DELETE | `/google-account` | T | Desconecta y revoca el permiso |
| POST | `/api/jobs/task-reminders` | Clave `X-Cron-Key` | Barrido de recordatorios (lo llama el cron) |

### Planificación
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/objectives`, `/objectives/:id` | T | Objetivos con su avance (vendedor: los propios) |
| POST | `/objectives` | A | **CUU02** Asignar objetivo (ver abajo) |
| PUT / PATCH / DELETE | `/objectives/:id` | A | Edición / baja |
| GET | `/promotions`, `/promotions/:id` | T | Promociones |
| POST / PUT / DELETE | `/promotions`, `/promotions/:id` | A | ABM de promociones |
| GET | `/roadmaps`, `/roadmaps/:id` | T | Hojas de ruta |
| POST | `/roadmaps` | T | Alta con paradas |
| PUT | `/roadmaps/:id`, `/roadmaps/:id/start`, `/roadmaps/:id/complete` | T | Edición / iniciar / finalizar |
| POST | `/roadmaps/:id/stops` | T | Agrega una parada |
| PATCH | `/stops/:id` | T | Estado de una parada (`pendiente`, `en_camino`, `completada`, `omitida`) |
| DELETE | `/roadmaps/:id` | T | Baja |

### Administración
| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET / POST | `/employees` | A | Empleados (técnicos, supervisores…) |
| GET / PUT / DELETE | `/employees/:id` | A | Detalle / edición / baja |
| GET / POST | `/service-orders` | A | Órdenes de servicio (fumigaciones) |
| GET / PUT / DELETE | `/service-orders/:id` | A | Detalle / edición / baja lógica |
| POST | `/service-orders/:id/evaluation` | A | Evaluación del servicio |
| POST | `/service-orders/:id/restore` | A | Recupera una baja |
| GET / POST | `/internal-notes` | A | Notas internas |
| PUT / DELETE | `/internal-notes/:id` | A | Edición / baja |
| GET | `/dashboard` | A | Tablero general |
| GET | `/notifications`, `/notifications/summary` | T | Notificaciones del usuario |
| PATCH | `/notifications/read`, `/notifications/:id/read` | T | Marcar leídas |
| DELETE | `/notifications/read` | T | Borrar las leídas |
| GET | `/api/health` | Público | Estado del servidor y de la base |

## Ejemplos de los casos de uso principales

### CUU01 — Registrar una actividad asociada a una oportunidad
```http
POST /activities
Authorization: Bearer <token>

{
  "clientUuid": "6f1c…",            // evita duplicados si se reenvía sin conexión
  "companyId": 12,
  "opportunityId": 40,               // o "newOpportunity": { "title": "Fumigación silos" }
  "contactType": "visita",           // visita (presencial) | llamada | whatsapp | email | ensayo (a campo) | reunion
  "occurredAt": "2026-12-08T13:00:00Z",
  "description": "Recorrida de silos, se pidió cotización",
  "opportunityStatus": "Cotizado",   // opcional
  "noFollowUp": false,
  "tasks": [{ "title": "Enviar cotización", "type": "correo", "dueDate": "2026-12-10" }],
  "attachments": [{ "type": "foto", "content": "data:image/jpeg;base64,…" }]
}
```
Respuesta `201 { data: { id, ... } }`. Todo se guarda en una transacción (actividad, oportunidad nueva si corresponde,
adjuntos y tareas). Errores típicos: `400` (tipo inválido, fecha futura, más de 6 adjuntos), `403` (oportunidad de otro vendedor).

### CUU02 — Asignar un objetivo a un vendedor
```http
POST /objectives        (solo admin)

{
  "userId": "vend1",
  "objectiveType": "visitas",       // visitas | ventas | nuevosClientes | cotizaciones | servicios
  "periodType": "semanal",          // semanal | mensual
  "startDate": "2026-12-07",
  "endDate": "2026-12-13",
  "targetAmount": 15,
  "companyIds": [12, 18],
  "itemIds": [],
  "promotionIds": [],
  "force": false                    // true = crear aunque se superponga con otro objetivo
}
```
Respuesta `201`. Si el vendedor ya tiene un objetivo del mismo tipo en ese período: `409` (se reintenta con `force: true`).
El avance (`GET /objectives`) se calcula con lo registrado en CUU01 (actividades y oportunidades del vendedor).

## Cómo probar la API
- Pruebas automáticas: `npm test` (ver README, sección «Tests»).
- A mano: con Postman/Insomnia/curl, primero `POST /auth/login` y después el token en `Authorization`.
