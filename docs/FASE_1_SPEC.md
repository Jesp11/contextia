# Especificación Técnica de Implementación — Fase 1 (Contextia)

> **Documento padre:** [`docs/SPEC.md`](SPEC.md)  
> **Alcance:** Núcleo del monorepo, Dockerización completa, esquema PostgreSQL + migraciones Drizzle, autenticación/RBAC, API REST base, infraestructura inicial de notificaciones y servidor MCP sobre Streamable HTTP con las 7 herramientas.

---

## 1. Objetivo, Alcance y Fuera de Alcance de Fase 1

### Objetivo
Entregar la columna vertebral ejecutable y contenerizada de **Contextia** para que:
1. Todo el stack (`postgres`, `api`, `web` y `mailpit` en perfil `dev`) arranque con `docker compose up --build`.
2. Exista un modelo de datos completo en PostgreSQL 16 (con las 13 tablas, códigos legibles `CTX-xx` / `FB-xx` y búsqueda full-text con `tsvector` + GIN).
3. Los usuarios puedan autenticarse en la API REST y emitir/revocar tokens personales MCP (`ctx_live_...`).
4. Cualquier agente compatible con **MCP Streamable HTTP** pueda conectarse a `/mcp`, consultar contexto por entorno, registrar implementaciones/desviaciones, vincular PRs y resolver observaciones del PO.

### Incluido en Fase 1
* Scaffolding del monorepo `pnpm` (`packages/shared`, `apps/api`, `apps/web`).
* Dockerización multi-stage (`apps/api/Dockerfile`, `apps/web/Dockerfile`, `nginx.conf`, `docker-compose.yml`, `docker-compose.dev.yml`, `.env.example`, `.dockerignore`).
* Shell mínimo operativo de `apps/web` (React + Vite + TanStack Query) verificando `/api/health`.
* Paquete `@contextia/shared` con enums, esquemas Zod, validadores de higiene de secretos y helpers de códigos (`CTX-<n>`, `FB-<n>`).
* Esquema Drizzle completo (13 tablas), migración SQL inicial (`0000_initial.sql`), script `db:migrate` y `db:seed` idempotente.
* Auth por sesión (`HttpOnly` cookie) + Auth MCP por Bearer token (`api_tokens`) + RBAC por proyecto.
* API REST base (`/health`, `/api/health` vía proxy, `/api/v1/auth/*`, `/api/v1/tokens`, `/api/v1/projects/*`, `/api/v1/projects/:slug/stories/*`, `/api/v1/projects/:slug/records/*`, `/api/v1/projects/:slug/reviews/*`, `/api/v1/projects/:slug/prs/link`).
* Interfaz `NotificationProvider` + `EmailNotificationProvider` base (Nodemailer hacia Mailpit/SMTP con registro en `notification_logs`, sin plantillas HTML completas de Fase 2).
* Servidor MCP sobre **Streamable HTTP** en `/mcp` con las 7 herramientas operativas.
* Pruebas unitarias y de integración (`@contextia/shared` y `apps/api`).

### Explícitamente Fuera de Fase 1
* **Fase 2:** Pantallas completas de Web UI (Bandeja PO/Líder, Detalle de HU con importador Markdown, Gestión visual de Tokens), plantillas HTML enriquecidas con deep links para correos.
* **Fase 3:** Receptor `POST /webhooks/github` con firma HMAC, promoción automática por merges a `record_deployments`, alertas de release en UI/email, Pantalla 3 (Explorador de Contexto) y Pantalla 4 (Monitor de Entornos).
* **Backlog V2:** `pgvector`, Slack/Teams, sincronización Jira/Linear/Azure DevOps, detección automática de rollbacks y SSO OIDC.

---

## 2. Estructura del Monorepo, Stack y Variables de Entorno

### Estructura de Archivos Objetivo (al cierre de Fase 1)
```text
contextia/
├── apps/
│   ├── api/
│   │   ├── Dockerfile
│   │   ├── drizzle.config.ts
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── drizzle/
│   │   │   ├── 0000_initial.sql
│   │   │   └── meta/_journal.json
│   │   └── src/
│   │       ├── app.ts
│   │       ├── config.ts
│   │       ├── index.ts
│   │       ├── auth/
│   │       │   ├── cookies.ts
│   │       │   ├── guards.ts
│   │       │   ├── password.ts
│   │       │   └── tokens.ts
│   │       ├── db/
│   │       │   ├── index.ts
│   │       │   ├── migrate.ts
│   │       │   ├── schema.ts
│   │       │   └── seed.ts
│   │       ├── mcp/
│   │       │   └── server.ts
│   │       ├── notifications/
│   │       │   ├── email.provider.ts
│   │       │   ├── index.ts
│   │       │   └── provider.ts
│   │       ├── routes/
│   │       │   ├── auth.ts
│   │       │   ├── health.ts
│   │       │   ├── projects.ts
│   │       │   ├── prs.ts
│   │       │   ├── records.ts
│   │       │   ├── reviews.ts
│   │       │   ├── stories.ts
│   │       │   └── tokens.ts
│   │       ├── services/
│   │       │   ├── projects.service.ts
│   │       │   ├── prs.service.ts
│   │       │   ├── records.service.ts
│   │       │   ├── reviews.service.ts
│   │       │   └── stories.service.ts
│   │       └── __tests__/
│   └── web/
│       ├── Dockerfile
│       ├── index.html
│       ├── nginx.conf
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       └── src/
│           ├── App.tsx
│           └── main.tsx
├── packages/
│   └── shared/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── codes.ts
│           ├── enums.ts
│           ├── hygiene.ts
│           ├── index.ts
│           ├── schemas.ts
│           └── __tests__/
├── docs/
│   ├── SPEC.md
│   └── FASE_1_SPEC.md
├── .dockerignore
├── .env.example
├── .gitignore
├── docker-compose.yml
├── docker-compose.dev.yml
├── package.json
├── pnpm-workspace.yaml
├── README.md
└── tsconfig.base.json
```

### Stack y Versiones Fijadas
* **Runtime:** Node.js `>=22.0.0` (TypeScript `^5.8`, módulos ESM con `"module": "NodeNext"` en backend/shared y `"Bundler"` en web).
* **Package Manager:** `pnpm` vía Corepack (`packageManager: "pnpm@12.29.0"`).
* **API (`@contextia/api`):** `fastify`, `@fastify/cookie`, `@fastify/cors`, `drizzle-orm`, `pg`, `drizzle-kit`, `@modelcontextprotocol/sdk`, `nodemailer`, `zod`.
* **Web (`@contextia/web`):** `react`, `react-dom`, `@tanstack/react-query`, `vite`.
* **Testing:** Runner nativo `node --test` (`node:test` + `node:assert/strict`) compilado vía `tsc` o `tsx`.

### Variables de Entorno (`.env.example`)
| Variable | Requerida | Valor Default (Dev) | Descripción |
| :--- | :--- | :--- | :--- |
| `POSTGRES_USER` | Sí | `contextia` | Usuario PostgreSQL para Compose. |
| `POSTGRES_PASSWORD` | Sí | `contextia_dev_password` | Contraseña PostgreSQL para Compose. |
| `POSTGRES_DB` | Sí | `contextia` | Base de datos principal. |
| `DATABASE_URL` | Sí | `postgresql://contextia:contextia_dev_password@postgres:5432/contextia` | Cadena de conexión usada por API y Drizzle. |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production`. |
| `PORT` | No | `3000` | Puerto HTTP interno de Fastify. |
| `HOST` | No | `0.0.0.0` | Interfaz de escucha de Fastify. |
| `APP_BASE_URL` | No | `http://localhost:8080` | URL pública usada para deep links en correos/respuestas. |
| `CORS_ORIGIN` | No | `http://localhost:8080` | Origen permitido por CORS en desarrollo local. |
| `SESSION_SECRET` | Sí | *(32+ chars en dev)* | Clave HMAC-SHA256 para firmar cookies `HttpOnly`. |
| `TOKEN_PEPPER` | Sí | *(32+ chars en dev)* | Secreto adicional combinado al calcular hash SHA-256 de `api_tokens`. |
| `RUN_MIGRATIONS` | No | `true` | Si es `true`, el contenedor `api` ejecuta `dist/db/migrate.js` antes de arrancar. |
| `BOOTSTRAP_ADMIN_NAME` | No | `Admin Contextia` | Nombre del usuario admin inicial en `db:seed`. |
| `BOOTSTRAP_ADMIN_EMAIL` | No | `admin@contextia.local` | Email del usuario admin inicial en `db:seed`. |
| `BOOTSTRAP_ADMIN_PASSWORD` | No | `changeme123!` | Contraseña del usuario admin inicial en `db:seed`. |
| `EMAIL_ENABLED` | No | `false` | Activa el envío real vía SMTP (`false` registra en `notification_logs` como omitido/simulado o no envía). |
| `EMAIL_FROM` | No | `Contextia <no-reply@contextia.local>` | Remitente de correos. |
| `SMTP_HOST` | No | `mailpit` | Host SMTP (`mailpit` en Compose, `127.0.0.1` en local). |
| `SMTP_PORT` | No | `1025` | Puerto SMTP. |
| `SMTP_SECURE` | No | `false` | TLS directo (`true` para puerto 465). |
| `SMTP_USER` | No | *(vacío)* | Usuario SMTP opcional. |
| `SMTP_PASS` | No | *(vacío)* | Contraseña SMTP opcional. |
| `WEB_PORT` | No | `8080` | Puerto expuesto en el host por Nginx (`web`). |

---

## 3. Especificación de Dockerización

### `apps/api/Dockerfile` (Multi-stage)
1. **Etapa `base`:** `node:22-alpine`, habilita Corepack y prepara `pnpm`.
2. **Etapa `build`:**
   * Copia manifiestos raíz y `package.json` de `packages/shared` y `apps/api` para maximizar cache de capas.
   * Instala dependencias con `pnpm install` (usando mount cache en `/pnpm/store`).
   * Compila `@contextia/shared` y `@contextia/api`.
   * Ejecuta `pnpm --filter @contextia/api --prod deploy /app/deploy` para obtener `node_modules` de producción limpios (sin devDependencies ni enlaces rotos de workspace).
3. **Etapa `runtime`:** `node:22-alpine`, copia `/app/deploy`, `apps/api/dist` y `apps/api/drizzle` con propietario `node:node`, corre bajo `USER node`, expone `3000`.
   * **Healthcheck:** `fetch('http://127.0.0.1:3000/health')`.
   * **Entrypoint:** Si `RUN_MIGRATIONS=true`, ejecuta `node dist/db/migrate.js` y luego `exec node dist/index.js`.

### `apps/web/Dockerfile` + `apps/web/nginx.conf`
1. **Etapa `build`:** Compila `@contextia/shared` y genera el bundle estático Vite de `@contextia/web`.
2. **Etapa `runtime`:** `nginx:1.27-alpine`, sirve `/usr/share/nginx/html` en puerto `80`.
3. **Reglas de `nginx.conf`:**
   * `GET /nginx-health` → `200 ok` (para healthcheck del contenedor `web`).
   * `location = /api/health` → proxy a `http://api:3000/health`.
   * `location /api/` → proxy a `http://api:3000/api/`.
   * `location /mcp` → proxy a `http://api:3000/mcp` con `proxy_http_version 1.1`, `proxy_set_header Connection ""`, `proxy_buffering off`, `proxy_cache off`, `proxy_read_timeout 3600s` (necesario para streaming SSE/Chunked dentro de Streamable HTTP).
   * `location /webhooks/` → proxy a `http://api:3000/webhooks/`.
   * `location /` → `try_files $uri $uri/ /index.html;` (SPA fallback).

### Orquestación (`docker-compose.yml` y `docker-compose.dev.yml`)
* **`postgres`:** `postgres:16-alpine`, volumen `contextia_pgdata`, healthcheck `pg_isready`.
* **`api`:** `depends_on: postgres (condition: service_healthy)`.
* **`web`:** `depends_on: api (condition: service_healthy)`, puerto `${WEB_PORT:-8080}:80`.
* **`mailpit`:** `axllent/mailpit:latest`, `profiles: ["dev"]`, puertos `1025` (SMTP) y `8025` (Web UI).
* **`docker-compose.dev.yml`:** Expone `5432:5432` en `postgres` y `3000:3000` en `api`, activa `EMAIL_ENABLED=true` apuntando a `mailpit:1025`.

---

## 4. Paquete Compartido (`@contextia/shared`)

### 4.1 Enums del Dominio (`src/enums.ts`)
Deben coincidir exactamente con los enums de PostgreSQL:
* `GLOBAL_ROLES`: `['admin', 'member']`
* `PROJECT_ROLES`: `['po', 'tech_lead', 'dev', 'viewer']`
* `STORY_STATUSES`: `['open', 'in_progress', 'in_review', 'completed']`
* `CA_REVIEW_STATUSES`: `['pending', 'implemented_as_spec', 'deviated_pending', 'deviated_approved', 'changes_requested', 'rejected']`
* `RECORD_TYPES`: `['implementation', 'deviation', 'review_finding', 'architectural_decision']`
* `ORIGIN_ENVIRONMENTS`: `['local', 'dev', 'qa', 'staging', 'prod']`
* `DEPLOYMENT_ENVIRONMENTS`: `['dev', 'qa', 'staging', 'prod']`
* `LIFECYCLE_STATUSES`: `['active', 'superseded', 'reverted']`
* `RECORD_REVIEW_STATUSES`: `['not_required', 'pending_review', 'approved', 'changes_requested', 'rejected']`
* `EVIDENCE_TYPES`: `['file', 'function', 'commit', 'pr', 'test', 'migration']`
* `PR_STATES`: `['open', 'merged', 'closed']`
* `PR_LINKED_BY`: `['mcp', 'pr_body', 'branch_inference']`
* `DEPLOYMENT_STATUSES`: `['pending', 'active', 'rolled_back', 'superseded']`
* `REVIEW_AUTHOR_ROLES`: `['po', 'tech_lead', 'dev', 'agent']`
* `REVIEW_ACTIONS`: `['approve', 'approve_with_notes', 'request_changes', 'reject', 'reply']`
* `WEBHOOK_STATUSES`: `['processed', 'ignored', 'failed']`
* `NOTIFICATION_STATUSES`: `['sent', 'failed']`

### 4.2 Códigos Legibles (`src/codes.ts`)
* `formatRecordCode(seqNumber)`: `"CTX-12"`
* `formatFeedbackCode(seqNumber)`: `"FB-89"`
* `parseRecordCode(code)`: acepta `"CTX-12"` / `"ctx-12"`, devuelve entero positivo o `null`.
* `parseFeedbackCode(code)`: acepta `"FB-89"` / `"fb-89"`, devuelve entero positivo o `null`.

### 4.3 Higiene de Secretos (`src/hygiene.ts`)
Detecta patrones de credenciales antes de persistir `rationale`, `env_conditions` o `resolution_note`:
* AWS Access Keys (`AKIA[0-9A-Z]{16}`)
* Tokens GitHub (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`)
* Tokens propios (`ctx_live_...`)
* Stripe (`sk_live_`, `sk_test_`), Slack (`xox[baprs]-`)
* Bloques PEM (`-----BEGIN ... PRIVATE KEY-----`)
* Connection strings con usuario/password (`postgresql://user:pass@`, `mysql://`, `mongodb(+srv)://`, `redis://`, `amqp://`)
* Asignaciones explícitas (`api_key=...`, `secret_key=...`, `access_token=...`, `password=...` con valores de 16+ caracteres).

### 4.4 Esquemas Zod (`src/schemas.ts`)
* Validación compartida para: `loginSchema`, `registerUserSchema`, `createApiTokenSchema`, `createProjectSchema`, `addProjectMemberSchema`, `ingestStorySpecSchema`, `getStoryContextSchema`, `recordContextEventSchema`, `searchContextHistorySchema`, `listRecordsQuerySchema`, `listPendingFeedbackSchema`, `createReviewActionSchema`, `resolveReviewFeedbackSchema`, `linkPrToRecordsSchema`.
* Regla `.superRefine` en `recordContextEventSchema`:
  * `expected_behavior` es **obligatorio** cuando `record_type === 'deviation'`.
  * Rechaza secretos detectados en `rationale` y recursivamente dentro de `env_conditions`.

---

## 5. Modelo de Datos PostgreSQL y Migraciones (Drizzle ORM)

### 5.1 Tablas (13 entidades)

| # | Tabla | Columnas Clave, PK/FK y Restricciones |
| :--- | :--- | :--- |
| 1 | `projects` | `id` (UUID PK), `slug` (VARCHAR UNIQUE), `name`, `github_repo` (nullable), `github_webhook_secret_enc` (nullable), `branch_env_map` (JSONB default `{"develop":"dev","staging":"qa","main":"prod"}`), `next_record_seq` (INT default 1), `next_feedback_seq` (INT default 1), `created_at` |
| 2 | `users` | `id` (UUID PK), `name`, `email` (VARCHAR UNIQUE), `password_hash` (nullable), `global_role` (`global_role` enum), `notification_prefs` (JSONB default `{"email_on_deviation":true,"email_on_release_alert":true}`), `created_at` |
| 3 | `project_members` | `project_id` (FK -> `projects.id` ON DELETE CASCADE), `user_id` (FK -> `users.id` ON DELETE CASCADE), `role` (`project_role` enum), PK `(project_id, user_id)` |
| 4 | `api_tokens` | `id` (UUID PK), `user_id` (FK -> `users.id` ON DELETE CASCADE), `name`, `token_prefix` (VARCHAR(16)), `token_hash` (VARCHAR UNIQUE), `scopes` (TEXT[]), `last_used_at` (nullable), `expires_at` (nullable), `revoked_at` (nullable), `created_at` |
| 5 | `stories` | `id` (UUID PK), `project_id` (FK -> `projects.id` ON DELETE CASCADE), `code`, `title`, `description`, `technical_notes` (nullable), `external_id` (nullable), `external_url` (nullable), `status` (`story_status` default `'open'`), `created_at`, `updated_at`. UNIQUE `(project_id, code)` |
| 6 | `ca_items` | `id` (UUID PK), `story_id` (FK -> `stories.id` ON DELETE CASCADE), `ca_code`, `original_text`, `review_status` (`ca_review_status` default `'pending'`), `updated_at`. UNIQUE `(story_id, ca_code)` |
| 7 | `context_records` | `id` (UUID PK), `project_id` (FK -> `projects.id`), `seq_number` (INT), `story_id` (FK -> `stories.id`), `ca_id` (FK nullable -> `ca_items.id`), `record_type`, `origin_environment`, `module_name`, `summary`, `expected_behavior` (nullable), `actual_behavior`, `rationale`, `env_conditions` (JSONB nullable), `lifecycle_status` (default `'active'`), `superseded_by` (FK nullable -> `context_records.id`), `review_status`, `author_id` (FK nullable -> `users.id`), `agent_identifier` (nullable), `search_vector` (TSVECTOR GENERATED ALWAYS AS ... STORED), `created_at`. UNIQUE `(project_id, seq_number)`, GIN index sobre `search_vector`, índices sobre `(story_id, lifecycle_status)` y `(project_id, review_status)` |
| 8 | `evidence_links` | `id` (UUID PK), `record_id` (FK -> `context_records.id` ON DELETE CASCADE), `evidence_type`, `reference_value`, `line_range` (nullable), `note` (nullable) |
| 9 | `record_pull_requests` | `id` (UUID PK), `record_id` (FK -> `context_records.id` ON DELETE CASCADE), `repo_full_name`, `pr_number` (INT), `pr_url`, `head_branch` (nullable), `base_branch` (nullable), `pr_state` (`pr_state` default `'open'`), `merge_commit_sha` (nullable), `linked_by`, `created_at`, `updated_at`. UNIQUE `(record_id, repo_full_name, pr_number)` |
| 10 | `record_deployments` | `id` (UUID PK), `record_id` (FK -> `context_records.id` ON DELETE CASCADE), `environment` (`deployment_environment`), `git_branch`, `git_tag` (nullable), `commit_sha`, `pr_number` (nullable), `deployment_status` (default `'active'`), `deployed_at`. UNIQUE parcial o compuesto `(record_id, environment, commit_sha)` |
| 11 | `review_comments` | `id` (UUID PK), `project_id` (FK -> `projects.id`), `seq_number` (INT), `record_id` (FK -> `context_records.id` ON DELETE CASCADE), `author_id` (FK nullable -> `users.id`), `author_role`, `action`, `comment`, `is_resolved` (BOOLEAN default `false`), `resolved_by_record_id` (FK nullable -> `context_records.id`), `resolution_note` (nullable), `created_at`. UNIQUE `(project_id, seq_number)` |
| 12 | `webhook_events` | `id` (UUID PK), `project_id` (FK nullable -> `projects.id`), `delivery_id` (VARCHAR UNIQUE), `event_type`, `status`, `summary`, `received_at` |
| 13 | `notification_logs` | `id` (UUID PK), `project_id` (FK nullable -> `projects.id`), `recipient_email`, `event_type`, `reference_code` (nullable), `status`, `error_message` (nullable), `sent_at` |

### 5.2 Secuencias Atómicas por Proyecto (`CTX-xx`, `FB-xx`)
Para garantizar ausencia de colisiones bajo concurrencia sin depender de `MAX(seq_number) + 1`:
* `projects` mantiene `next_record_seq` y `next_feedback_seq`.
* Dentro de la transacción de creación de `context_records` o `review_comments`, se ejecuta un `UPDATE projects SET next_record_seq = next_record_seq + 1 WHERE id = $1 RETURNING next_record_seq - 1` (análogo para `next_feedback_seq`), asignando el valor retornado como `seq_number`.

### 5.3 Búsqueda Full-Text (`tsvector` + GIN)
En `0000_initial.sql`, `context_records.search_vector` se define como columna generada almacenada (`GENERATED ALWAYS AS (...) STORED`) combinando con pesos:
* Peso `A`: `module_name`, `summary`
* Peso `B`: `actual_behavior`, `expected_behavior`
* Peso `C`: `rationale`
Usando configuración `'spanish'` (o `'simple'` + `'spanish'` combinados con `||` para no perder identificadores técnicos en camelCase/snake_case como `getOrigenCuentaContable` o `es_empresa_reembolso`).  
> **Decisión clave:** Concatenar `setweight(to_tsvector('simple', coalesce(module_name,'') || ' ' || coalesce(summary,'')), 'A') || setweight(to_tsvector('spanish', coalesce(summary,'') || ' ' || coalesce(expected_behavior,'') || ' ' || coalesce(actual_behavior,'')), 'B') || setweight(to_tsvector('spanish', coalesce(rationale,'')), 'C')` asegura que coincidan tanto palabras en español con stemming como identificadores de código literales.

### 5.4 Migraciones y Seed
* `pnpm --filter @contextia/api db:migrate` ejecuta `migrate()` de `drizzle-orm/node-postgres/migrator` sobre `./drizzle`.
* `pnpm --filter @contextia/api db:seed` es idempotente: crea el usuario admin definido en `BOOTSTRAP_ADMIN_*` (si no existe), un proyecto demo (`demo-project`), membresía `po` y opcionalmente una historia ejemplo si la tabla `stories` está vacía.

---

## 6. Autenticación, Tokens MCP y Matriz RBAC

### 6.1 Contraseñas y Sesiones Web
* **Hashing de contraseña:** `crypto.scryptSync` con salt aleatorio de 16 bytes (`saltHex:derivedHex`) y verificación en tiempo constante con `crypto.timingSafeEqual`. Cero dependencias C++ nativas en Alpine.
* **Cookie de sesión:** Cookie `ctx_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` cuando `NODE_ENV=production` y `APP_BASE_URL` usa `https://`), payload JSON en base64url (`{ sub, exp }`) firmado con HMAC-SHA256 usando `SESSION_SECRET`. Expiración default: 7 días.

### 6.2 Tokens Personales MCP (`api_tokens`)
* **Formato generado al crear:** `ctx_live_<32 bytes random base64url>` (solo se muestra al usuario una única vez en la respuesta de creación).
* **Almacenamiento:**
  * `token_prefix`: primeros 14 caracteres (`ctx_live_xxxxx`) para mostrar en UI.
  * `token_hash`: `SHA-256("${TOKEN_PEPPER}:${rawToken}")` en hex.
* **Validación en `/mcp` (y opcionalmente en API REST):**
  * Extrae `Authorization: Bearer <token>`.
  * Busca por `token_hash`, verifica `revoked_at IS NULL` y `(expires_at IS NULL OR expires_at > NOW())`.
  * Verifica que incluya el scope requerido (`mcp:read` para herramientas de consulta, `mcp:write` para herramientas de escritura).
  * Actualiza `last_used_at` de forma asíncrona sin bloquear la respuesta.

### 6.3 Matriz de Permisos (RBAC)
* Un usuario con `global_role === 'admin'` puede crear proyectos y administrar miembros en cualquier proyecto.
* En rutas y herramientas MCP con ámbito de proyecto (`project_slug`):
  * **`viewer`**: solo lectura (`get_story_context`, `search_context_history`, listar historias/registros).
  * **`dev`**: lectura + escritura de contexto/historias (`ingest_story_spec`, `record_context_event`, `link_pr_to_records`, `resolve_review_feedback`, `reply` en comentarios).
  * **`tech_lead`** y **`po`**: todo lo de `dev` + **dictaminar revisiones** (`approve`, `approve_with_notes`, `request_changes`, `reject`) y administrar miembros del proyecto.

---

## 7. Contratos de la API REST (`/health` y `/api/v1/*`)

### Envelope de Error Estándar
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Descripción legible del error",
    "details": {}
  }
}
```
Códigos HTTP consistentes: `400` (validación/higiene), `401` (no autenticado), `403` (sin permisos RBAC), `404` (recurso no encontrado), `409` (conflicto de estado o slug duplicado).

### Endpoints de Fase 1

| Método y Ruta | Auth / Rol Mínimo | Propósito |
| :--- | :--- | :--- |
| `GET /health` | Público | Verifica conexión a DB (`SELECT 1`). Devuelve `{ status: "ok", database: "up", timestamp }`. |
| `POST /api/v1/auth/register` | Público (solo si `ALLOW_SELF_REGISTER` o primer usuario; si ya hay usuarios, requiere `admin`) | Registra usuario nuevo. |
| `POST /api/v1/auth/login` | Público | Verifica email/password y emite cookie `HttpOnly`. |
| `POST /api/v1/auth/logout` | Sesión | Limpia cookie `ctx_session`. |
| `GET /api/v1/auth/me` | Sesión o Bearer | Devuelve usuario autenticado y sus proyectos/roles. |
| `GET /api/v1/tokens` | Sesión | Lista tokens activos/revocados del usuario (solo `token_prefix`, nunca el secreto). |
| `POST /api/v1/tokens` | Sesión | Crea nuevo token `ctx_live_...` y retorna `plain_token` una sola vez. |
| `DELETE /api/v1/tokens/:id` | Sesión (dueño del token) | Revoca el token (`revoked_at = NOW()`). |
| `GET /api/v1/projects` | Sesión / Bearer | Lista proyectos donde el usuario es miembro (o todos si `admin`). |
| `POST /api/v1/projects` | Sesión (`admin`) | Crea proyecto y asigna al creador como `po` si no es miembro. |
| `GET /api/v1/projects/:slug` | Miembro (`viewer`+) | Detalle del proyecto y miembros. |
| `POST /api/v1/projects/:slug/members` | `po` / `tech_lead` / `admin` | Agrega o actualiza rol de un miembro por email. |
| `POST /api/v1/projects/:slug/stories/ingest` | `dev`+ | Upsert de HU + lista de CAs (`ingestStorySpecSchema`). |
| `GET /api/v1/projects/:slug/stories` | `viewer`+ | Lista HUs del proyecto con conteo resumido de CAs. |
| `GET /api/v1/projects/:slug/stories/:code` | `viewer`+ | Detalle completo de la HU, CAs, registros activos y despliegues (`?environment=...&include_superseded=...`). |
| `POST /api/v1/projects/:slug/records` | `dev`+ | Registra un `context_record` (`CTX-xx`) + `evidence_links` (`recordContextEventSchema`). |
| `GET /api/v1/projects/:slug/records` | `viewer`+ | Lista o busca registros con filtros (`review_status`, `record_type`, `story_code`, `environment`, `q` con `tsvector`, `include_superseded`). |
| `GET /api/v1/projects/:slug/records/:recordCode` | `viewer`+ | Detalle de un `CTX-xx` con evidencias, PRs vinculados, despliegues y comentarios. |
| `POST /api/v1/projects/:slug/records/:recordCode/reviews` | `po` / `tech_lead` (o `dev` si `action === 'reply'`) | Emite dictamen (`approve`, `approve_with_notes`, `request_changes`, `reject`, `reply`) generando `FB-xx`. |
| `GET /api/v1/projects/:slug/feedback/pending` | `viewer`+ | Lista comentarios no resueltos (`is_resolved = false`). |
| `POST /api/v1/projects/:slug/feedback/:feedbackCode/resolve` | `dev`+ | Marca `FB-xx` como resuelto (`resolveReviewFeedbackSchema`). |
| `POST /api/v1/projects/:slug/prs/link` | `dev`+ | Vincula un PR de GitHub con uno o más `CTX-xx` (`linkPrToRecordsSchema`). |

### Transiciones de Estado Deterministas (`context_records` y `ca_items`)

1. **Al crear un `context_record` (si tiene `ca_id`):**
   * Si `record_type === 'deviation'` o `requires_po_review === true`:
     * `record.review_status = 'pending_review'`
     * `ca_item.review_status = 'deviated_pending'` (si era `deviation`) o mantiene/marca revisión pendiente si aplica.
   * Si `record_type === 'implementation'` y `!requires_po_review`:
     * `record.review_status = 'not_required'`
     * `ca_item.review_status = 'implemented_as_spec'` (solo si el CA no tiene una desviación activa).
   * Si `supersedes_record_code` se envía:
     * Valida que pertenezca al mismo `project_id`.
     * Actualiza el registro previo: `lifecycle_status = 'superseded'`, `superseded_by = nuevo_record.id`.

2. **Al emitir dictamen (`createReviewAction`):**
   * `approve` / `approve_with_notes`:
     * `record.review_status = 'approved'`
     * `comment.is_resolved = true`
     * Si el CA estaba en `deviated_pending` o `changes_requested` → `ca_item.review_status = 'deviated_approved'`.
   * `request_changes`:
     * `record.review_status = 'changes_requested'`
     * `comment.is_resolved = false` (queda en cola para `list_pending_feedback`)
     * Si hay `ca_id` → `ca_item.review_status = 'changes_requested'`.
   * `reject`:
     * `record.review_status = 'rejected'`
     * `comment.is_resolved = false`
     * Si hay `ca_id` → `ca_item.review_status = 'rejected'`.
   * `reply`: no cambia estados, `comment.is_resolved = true` por defecto salvo que responda en hilo abierto.

3. **Al resolver feedback (`resolve_review_feedback`):**
   * Marca `review_comments.is_resolved = true`, guarda `resolution_note` y `resolved_by_record_id` (si se proveyó `resolution_record_code`).
   * Si `record.review_status` era `changes_requested` o `rejected` y se proveyó `resolution_record_code` (o se solicita re-revisión), vuelve a `pending_review` para verificación del PO (y el CA pasa a `deviated_pending` si aplica).

---

## 8. Contratos del Servidor MCP (Streamable HTTP en `/mcp`)

### Transporte y Seguridad
* Implementado con `@modelcontextprotocol/sdk` (`McpServer` + `StreamableHTTPServerTransport`).
* Montado en Fastify manejando `POST /mcp`, `GET /mcp` y `DELETE /mcp` (modo stateless o sesiones gestionadas por `mcp-session-id` header en memoria con limpieza automática, compatible con clientes MCP modernos).
* Requiere `Authorization: Bearer ctx_live_...`. El middleware resuelve `authUser` y `tokenScopes` antes de entregar la petición al transporte MCP.
* Si el token solo tiene `mcp:read`, las herramientas de escritura devuelven error MCP (`isError: true`) indicando falta de scope `mcp:write`.

### Las 7 Herramientas MCP

#### 1. `ingest_story_spec` *(scope: `mcp:write`)*
* **Input:** `project_slug`, `code`, `title`, `description`, `ca_list[]` (`{ ca_code, original_text }`), `technical_notes?`, `external_id?`, `external_url?`, `status?`.
* **Comportamiento:** Upsert idempotente de `stories` por `(project_id, code)` y upsert de `ca_items` por `(story_id, ca_code)` preservando `review_status` existente en CAs ya creados.
* **Output JSON:** `{ story_code, status, ca_count, created: boolean }`.

#### 2. `get_story_context` *(scope: `mcp:read`)*
* **Input:** `project_slug`, `story_code`, `environment?` (`dev|qa|staging|prod`), `include_superseded` (default `false`).
* **Regla de visibilidad:** Si `environment` se especifica, únicamente incluye `context_records` que tengan un `record_deployments` con `environment = input.environment` y `deployment_status = 'active'`. Si `!include_superseded`, excluye `lifecycle_status != 'active'`.
* **Output JSON:** Metadatos de la HU, arreglo `ca_items[]` con su `review_status`, arreglo compacto `records[]` (`record_code`, `ca_code`, `record_type`, `review_status`, `lifecycle_status`, `summary`, `actual_behavior`, `deployments[]`, `evidences[]`, `pull_requests[]`).

#### 3. `list_pending_feedback` *(scope: `mcp:read`)*
* **Input:** `project_slug?`, `story_code?`, `only_mine` (default `true`).
* **Comportamiento:** Busca `review_comments` con `is_resolved = false` asociados a registros con `review_status IN ('changes_requested', 'rejected')` dentro de los proyectos accesibles por el usuario autenticado. Si `only_mine = true`, filtra por `context_records.author_id = currentUser.id`.
* **Output JSON:** `{ count, items: [{ feedback_code, project_slug, story_code, ca_code, record_code, action, review_status, comment, author_name, created_at }] }`.

#### 4. `search_context_history` *(scope: `mcp:read`)*
* **Input:** `project_slug`, `query`, `story_code?`, `module_name?`, `file_path?`, `environment?`, `only_active` (default `true`), `limit` (default `10`, max `50`).
* **Comportamiento:** Búsqueda híbrida combinando filtros exactos (`story_code`, `module_name`, `EXISTS` en `evidence_links` para `file_path`, filtro estricto en `record_deployments` si `environment` se provee) + ranking full-text `ts_rank(search_vector, websearch_to_tsquery('spanish', query))` (con fallback `ILIKE` si `websearch_to_tsquery` no produce tokens).
* **Output JSON:** `{ total, results: [{ record_code, story_code, ca_code, record_type, lifecycle_status, review_status, summary, rationale, superseded_by_code, deployments, evidences, rank }] }`.

#### 5. `record_context_event` *(scope: `mcp:write`)*
* **Input:** `project_slug`, `story_code`, `ca_code?`, `record_type`, `origin_environment`, `module_name`, `summary`, `expected_behavior?`, `actual_behavior`, `rationale`, `env_conditions?`, `evidences[]`, `agent_identifier?`, `requires_po_review?`, `supersedes_record_code?`.
* **Comportamiento:** Valida higiene de secretos, asigna `seq_number` atómico (`CTX-xx`), inserta `context_records` y `evidence_links`, actualiza `superseded_by` si aplica, actualiza estado del `ca_item` y dispara notificación asíncrona si `review_status === 'pending_review'`.
* **Output JSON:** `{ record_code, review_status, ca_status, notification_queued }`.

#### 6. `link_pr_to_records` *(scope: `mcp:write`)*
* **Input:** `project_slug`, `pr_number`, `pr_url`, `record_codes[]`, `head_branch?`, `base_branch?`.
* **Comportamiento:** Resuelve cada `CTX-xx` dentro del proyecto, realiza upsert en `record_pull_requests` (`linked_by = 'mcp'`) y asegura un `evidence_link` (`evidence_type = 'pr'`) en cada registro si no existe aún.
* **Output JSON:** `{ linked_records: string[], pr_number, pr_url }`.

#### 7. `resolve_review_feedback` *(scope: `mcp:write`)*
* **Input:** `project_slug`, `feedback_code`, `resolution_note`, `resolution_record_code?`.
* **Comportamiento:** Valida higiene en `resolution_note`, marca `FB-xx` como `is_resolved = true`, enlaza `resolution_record_code` si se envió, actualiza el estado de revisión según la regla de la Sección 7 y dispara notificación al revisor.
* **Output JSON:** `{ feedback_code, is_resolved: true, record_code, updated_review_status }`.

---

## 9. Base del Módulo de Notificaciones (`NotificationProvider`)

* **Interfaz (`src/notifications/provider.ts`):**
  ```ts
  export interface NotificationMessage {
    projectId: string;
    recipientEmail: string;
    eventType: 'deviation_pending' | 'release_alert' | 'changes_requested' | 'feedback_resolved';
    referenceCode?: string;
    subject: string;
    textBody: string;
    htmlBody?: string;
  }

  export interface NotificationProvider {
    send(message: NotificationMessage): Promise<void>;
  }
  ```
* **Implementación Fase 1 (`EmailNotificationProvider`):**
  * Si `EMAIL_ENABLED=true`, envía vía Nodemailer al host SMTP configurado (`mailpit:1025` en dev).
  * Si `EMAIL_ENABLED=false`, no realiza conexión SMTP externa (evita errores en entornos sin correo), pero registra la intención en logs estructurados.
  * **No bloqueo:** Los envíos se ejecutan de forma segura (`try/catch`) registrando éxito o fallo en `notification_logs`, sin revertir ni fallar la llamada MCP o HTTP que originó el evento.

---

## 10. Criterios de Aceptación y Plan de Verificación (Definition of Done)

La Fase 1 se considerará completada cuando se verifiquen todos los puntos siguientes:

1. **Dockerización válida:**
   * `docker compose config` y `docker compose -f docker-compose.yml -f docker-compose.dev.yml config` validan sin errores ni advertencias de sintaxis.
   * *(Si Docker Daemon está activo)* `docker compose up --build` levanta `postgres`, `api` (healthy tras ejecutar `migrate.js`) y `web` respondiendo en `http://localhost:8080/api/health`.
2. **Compilación y Tipos:**
   * `corepack pnpm typecheck` pasa sin errores en `@contextia/shared`, `@contextia/api` y `@contextia/web`.
   * `corepack pnpm build` genera `dist/` limpio en los 3 paquetes.
3. **Pruebas Automatizadas:**
   * Pruebas unitarias en `@contextia/shared`: formateo/parseo de códigos `CTX-xx` / `FB-xx`, detección de secretos en `rationale` / `env_conditions`, validación de `expected_behavior` obligatorio en `deviation`.
   * Pruebas unitarias/integración en `@contextia/api`: hashing/verificación de contraseñas `scrypt`, firma/verificación de cookies, generación/verificación de tokens `ctx_live_`, y pruebas HTTP con `fastify.inject()` verificando `/health` y el rechazo `401` en rutas protegidas y `/mcp` sin Bearer token.
4. **Contrato MCP Streamable HTTP:**
   * Verificación de inicialización MCP (`initialize`) y listado de herramientas (`tools/list`) devolviendo las 7 herramientas registradas con sus esquemas de entrada tipados.
