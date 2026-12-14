# Especificación Técnica de Implementación — Fase 2 (Contextia)

> **Documento padre:** [`docs/SPEC.md`](SPEC.md)  
> **Prerrequisito cumplido:** [`docs/FASE_1_SPEC.md`](FASE_1_SPEC.md) (integrada en `dev`)  
> **Alcance:** Web UI de Validación (Bandeja del PO/Líder, Detalle de HU con importación Markdown y Gestión de Tokens MCP/Preferencias) + Plantillas HTML de correo electrónico con *deep links* accionables.

---

## 1. Objetivo, Alcance y Fuera de Alcance de Fase 2

### Objetivo
Cerrar el **circuito humano ↔ agente** de extremo a extremo para que:
1. El Product Owner (PO) o Líder Técnico reciba correos HTML claros con *deep links* directos ante nuevas desviaciones o ajustes resueltos.
2. Al abrir la Web UI, cualquier miembro pueda iniciar sesión, revisar en la **Bandeja de Validación** la comparativa lado a lado (*CA Original vs. Implementación Real*) sin leer código y dictaminar en **1 clic** (`Aprobar`, `Solicitar Ajuste`, `Rechazar`).
3. El equipo pueda consultar el **Detalle de Historia de Usuario (`HU Detail`)** con el avance por CA/entorno e importar HUs pegando Markdown estructurado.
4. Cada desarrollador gestione sus **tokens personales MCP (`ctx_live_...`)**, copie su snippet de conexión y configure sus preferencias de notificación por correo.

### Incluido en Fase 2
* **Refinamientos mínimos de `@contextia/api` y `@contextia/shared`:**
  * Enriquecer `GET /api/v1/projects/:slug/records` con `ca_original_text`, `pull_requests[]`, `review_comments[]` e indicador `release_alert` para renderizar la Bandeja del PO sin peticiones N+1.
  * Nuevo endpoint `PATCH /api/v1/auth/me/notifications` para actualizar `users.notification_prefs`.
  * Exposición de `notificationPrefs` en `GET /api/v1/auth/me`.
  * Módulo `apps/api/src/notifications/templates.ts` con plantillas HTML + texto plano y *deep links* exactos hacia las rutas reales del frontend (`/projects/:slug/inbox?record=CTX-xx`) para los 4 eventos (`deviation_pending`, `release_alert`, `changes_requested`, `feedback_resolved`).
* **Frontend completo de Fase 2 en `@contextia/web`:**
  * Tailwind CSS v4 + React Router (`BrowserRouter`, aprovechando el fallback SPA ya configurado en `apps/web/nginx.conf`) + TanStack Query.
  * Login (`/login`) con cookie `HttpOnly` (`credentials: 'include'`) y redirección automática tras 401.
  * Shell autenticado con selector de proyecto, navegación superior y badge de rol efectivo.
  * **Pantalla 1:** Bandeja de Validación del PO / Líder (`/projects/:slug/inbox`).
  * **Pantalla 2:** Listado de Historias (`/projects/:slug/stories`) y Detalle de HU (`/projects/:slug/stories/:code`) + Modal de importación Markdown.
  * **Pantalla de Perfil / Tokens:** Gestión de Tokens MCP y Preferencias de Correo (`/tokens`).

### Explícitamente Fuera de Fase 2
* **Fase 3:**
  * Receptor `POST /webhooks/github` con firma HMAC-SHA256 e idempotencia.
  * Promoción automática de `record_deployments` al hacer merge de PRs y disparo real de `release_alert` desde webhooks.
  * Pantalla 3 (**Explorador de Contexto Técnico** con búsqueda semántica/full-text dedicada y línea temporal `superseded_by`).
  * Pantalla 4 (**Monitor de Entornos y Webhooks GitHub**).
* **Backlog V2:** `pgvector`, Slack/Teams, sincronización Jira/Linear/Azure DevOps, SSO OIDC.

---

## 2. Arquitectura Frontend (`@contextia/web`) y Stack UI

### Dependencias a incorporar en `apps/web`
* `react-router-dom` (`^7.x`): enrutamiento SPA compatible con `nginx.conf` (`try_files $uri $uri/ /index.html;`).
* `lucide-react`: iconografía ligera para estados, badges de entorno y acciones.
* `tailwindcss` + `@tailwindcss/vite`: estilos utilitarios sin configuración compleja.

### Convenciones Técnicas
* **Cliente HTTP (`src/lib/api.ts`):** Wrapper tipado sobre `fetch` con `credentials: 'include'` por defecto, parseo del envelope estándar `{ error: { code, message, details } }` y callback/evento global cuando responde `401` para redirigir a `/login`.
* **Gestión de estado servidor:** TanStack Query con invalidación explícita tras mutaciones (`createReviewAction`, `ingestStorySpec`, `createToken`, `revokeToken`, `updateNotificationPrefs`).
* **Rutas de la SPA:**
  * `/login` — Inicio de sesión (y enlace rápido si no hay sesión).
  * `/` — Redirección al último proyecto visitado o al primer proyecto disponible (`/projects/:slug/inbox`), o estado vacío guiado si el usuario aún no pertenece a ningún proyecto.
  * `/projects/:slug/inbox` — **Pantalla 1: Bandeja de Validación del PO / Líder** (soporta query `?record=CTX-12` y `?status=...` para *deep links* desde correos).
  * `/projects/:slug/stories` — Listado de HUs del proyecto + botón **Importar HU (Markdown)**.
  * `/projects/:slug/stories/:code` — **Pantalla 2: Detalle de Historia de Usuario (`HU Detail`)**.
  * `/tokens` — **Gestión de Tokens MCP y Preferencias de Correo**.

---

## 3. Refinamientos de Backend (`@contextia/api` y `@contextia/shared`)

### 3.1 Esquema compartido en `@contextia/shared`
Agregar `updateNotificationPrefsSchema`:
```ts
export const updateNotificationPrefsSchema = z.object({
  email_on_deviation: z.boolean().optional(),
  email_on_release_alert: z.boolean().optional(),
});
```

### 3.2 Enriquecimiento de `GET /api/v1/projects/:slug/records`
Para que la Bandeja del PO cargue toda la información necesaria en una sola consulta:
* Cada ítem devuelto por `listRecords` incluirá adicionalmente:
  * `ca_original_text`: `string | null` (texto exacto del CA desde `ca_items.original_text`).
  * `pull_requests`: `{ pr_number: number; pr_url: string; pr_state: PrState; base_branch: string | null }[]`.
  * `review_comments`: historial de dictámenes y respuestas `{ feedback_code, author_name, author_role, action, comment, is_resolved, resolution_note, created_at }[]`.
  * `has_release_risk`: `boolean` — `true` si `review_status` está en `pending_review | changes_requested | rejected` y tiene al menos un PR abierto/merged apuntando a una rama mapeada a `qa`/`staging`/`prod` en `project.branch_env_map` o un `record_deployments` activo en `qa`/`staging`/`prod`.
* Ordenamiento en Bandeja:
  * Cuando se filtra por pendientes o sin filtro explícito, priorizar por fecha reciente (`created_at DESC`) y mostrar arriba el contador de registros con `has_release_risk === true`.

### 3.3 Endpoint `PATCH /api/v1/auth/me/notifications` y `GET /api/v1/auth/me`
* `GET /api/v1/auth/me`: incluir `notificationPrefs` dentro del objeto `user`.
* `PATCH /api/v1/auth/me/notifications` (requiere sesión o auth): valida con `updateNotificationPrefsSchema`, fusiona con `users.notification_prefs` existente y devuelve `{ notificationPrefs }`.

### 3.4 Plantillas HTML de Correo Electrónico y Deep Links
Crear `apps/api/src/notifications/templates.ts` generando `{ subject, textBody, htmlBody }` limpios (CSS inline seguro para clientes de correo, escape HTML estricto contra XSS en comentarios/resúmenes) para los 4 eventos:

| Evento | Deep Link | Contenido Visual HTML |
| :--- | :--- | :--- |
| `deviation_pending` | `${APP_BASE_URL}/projects/${projectSlug}/inbox?record=${recordCode}` | Badge `[DESVIACIÓN]`, HU + CA, tabla comparativa breve (*CA Original vs. Implementación Real*), motivo técnico y botón **"Revisar y dictaminar (`CTX-xx`)"**. |
| `release_alert` | `${APP_BASE_URL}/projects/${projectSlug}/inbox?record=${recordCode}` | Encabezado de alerta prioritaria, rama/entorno destino (`qa`/`prod`), PR asociado y botón **"Validar antes de release"**. |
| `changes_requested` | `${APP_BASE_URL}/projects/${projectSlug}/stories/${storyCode}` | Código `FB-xx` y `CTX-xx`, dictamen (`Ajuste solicitado` o `Rechazado`), observación literal del PO y bloque con instrucción para el agente MCP (`list_pending_feedback`). |
| `feedback_resolved` | `${APP_BASE_URL}/projects/${projectSlug}/inbox?record=${recordCode}` | Código `FB-xx` resuelto, nuevo `CTX-xx` (si aplica), nota de resolución y botón **"Verificar ajuste"**. |

Actualizar `records.service.ts` y `reviews.service.ts` para usar estas plantillas (y alinear los *deep links* de Fase 1 `/projects/:slug?record=...` hacia `/projects/:slug/inbox?record=...`).

---

## 4. Especificación de Pantallas y Flujos UX

### 4.1 Login (`/login`) y Layout Principal
* **Login:** Formulario email/contraseña con validación, mensajes claros de error y nota discreta indicando el flujo de sesión por cookie.
* **Header persistente:**
  * Marca **Contextia** + **Selector de Proyecto** (lista obtenida de `GET /api/v1/auth/me` / `GET /api/v1/projects`).
  * Pestañas activas en Fase 2: **Bandeja PO**, **Historias**, **Tokens MCP** (y enlaces deshabilitados/marcados *"Fase 3"* para *Explorador* y *Entornos* si se muestran, o barra limpia con las 3 vistas activas).
  * Indicador de usuario actual + rol en el proyecto (`PO`, `Tech Lead`, `Dev`, `Viewer`, `Admin`) + botón **Cerrar sesión**.

### 4.2 Pantalla 1: Bandeja de Validación del PO / Líder (`/projects/:slug/inbox`)
* **Barra de filtros:**
  * Tabs/chips rápidos de `review_status`: **Pendientes** (`pending_review`, default), **Ajustes solicitados** (`changes_requested`), **Aprobadas** (`approved`), **Rechazadas** (`rejected`), **Todas**.
  * Filtro por `story_code` (select poblado con historias del proyecto), por `environment` (`Todos`, `dev`, `qa`, `staging`, `prod`) y buscador por texto (`q`).
* **Banner de Alerta Release:** Aparece en la parte superior cuando existen registros en `pending_review` / `changes_requested` / `rejected` con `has_release_risk === true`, mostrando el conteo exacto y un botón para filtrar solo esos ítems.
* **Tarjetas comparativas (`CTX-xx`):**
  * **Cabecera:** Código `CTX-xx`, badge de `record_type` (`Desviación`, `Decisión Arq.`, `Hallazgo`, `Implementación`), código de HU y CA enlazados a `/projects/:slug/stories/:code`, badges de despliegue por entorno (`DEV`, `QA`, `PROD`) y autor + `agent_identifier`.
  * **Comparativa lado a lado (2 columnas):**
    * Izquierda: **CA Original (Lo que pedía la HU)** (`ca_original_text` o `expected_behavior`).
    * Derecha: **Implementación Real (Lo que se construyó)** (`actual_behavior`).
  * **Motivo técnico y Evidencia:** `rationale`, condiciones `env_conditions` (si existen) y chips con `evidences[]` (archivo:línea) y enlaces clickeables a `pull_requests[]` (GitHub).
  * **Hilo de comentarios:** Lista cronológica de `review_comments[]` (`FB-xx`, autor, rol, acción, estado resuelto/pendiente).
  * **Zona de Dictamen (RBAC):**
    * Si `effectiveRole` es `po`, `tech_lead` o `admin`: caja de comentario + 3 botones en 1 clic (**Rechazar**, **Solicitar Ajuste**, **Aprobar Cambio**). Si `comment` está vacío al pulsar *Solicitar Ajuste* o *Rechazar*, muestra validación inline obligatoria (en *Aprobar Cambio* puede usarse comentario opcional o default `"Aprobado"`).
    * Si `effectiveRole` es `dev`: muestra caja para **Responder (`reply`)** sin botones de dictamen.
    * Si `effectiveRole` es `viewer`: vista solo lectura.
  * **Deep Link (`?record=CTX-12`):** Si viene en la URL, cambia automáticamente al filtro adecuado (si no está en `Pendientes`, muestra en `Todas`), expande la tarjeta y hace *scroll* suave destacándola visualmente.

### 4.3 Pantalla 2: Listado de HUs y Detalle de Historia (`HU Detail`)

#### Listado (`/projects/:slug/stories`)
* Tabla/tarjetas con código, título, estado (`open`, `in_progress`, `in_review`, `completed`), enlace al ticket externo (`external_url` si existe), barras/contadores de CAs (`Cumplidos`, `Desv. Aprobadas`, `Pendientes`, `Ajustes`) y botón **+ Importar HU (Markdown)**.

#### Modal Importador de HU desde Markdown (`src/lib/storyMarkdownParser.ts`)
Función pura y determinista que acepta Markdown pegado por el usuario y produce un borrador editable de `IngestStorySpecInput`:
* **Encabezado:** Detecta `# N-146-01 - Título de la HU` o `# N-146-01: Título` (si no hay prefijo de código, permite editar `code` y `title` en el formulario de vista previa).
* **Metadatos opcionales:** Detecta líneas `External-ID:` / `External-URL:` o enlaces Jira/Linear si aparecen en cabecera.
* **Secciones:** Extrae `## Descripción` (o cuerpo antes de CAs) y `## Notas Técnicas` (opcional).
* **Criterios de Aceptación:** Extrae ítems con formato `- **CA-01:** texto`, `- CA-01: texto`, `1. CA-01 - texto` o bloques `### CA-01`; si no traen prefijo `CA-xx`, genera `CA-01`, `CA-02`, ... secuenciales.
* **Vista previa editable:** Antes de llamar `POST /api/v1/projects/:slug/stories/ingest`, el usuario puede corregir `code`, `title`, `description`, `external_url` y añadir/editar/quitar CAs.

#### Detalle de HU (`/projects/:slug/stories/:code`)
* **Cabecera:** Código + título, enlace externo (`external_url` en nueva pestaña), selector de entorno (`Todos`, `dev`, `qa`, `staging`, `prod`) + toggle `Incluir superados`, y barra resumen de salud de CAs.
* **Matriz de despliegue:** Indicadores calculados desde `records[].deployments` mostrando cuántos registros activos de la HU ya están en `DEV`, `QA` y `PROD`.
* **Acordeón de Criterios de Aceptación:**
  * Cada fila muestra badge de `review_status` (`Cumplido literal`, `Desviación aprobada`, `Pendiente validación`, `Ajuste solicitado`, `Rechazado`, `Sin implementar`), código `CA-xx` y `original_text`.
  * Al expandir, muestra los `context_records` (`CTX-xx`) vinculados a ese CA, sus evidencias/PRs, estado de despliegue y enlace rápido **"Ver en Bandeja"** (si está pendiente o con ajustes).
* Sección inferior opcional para registros a nivel general de HU (`ca_code === null`).

### 4.4 Pantalla de Tokens MCP y Preferencias (`/tokens`)
* **Gestión de Tokens Personales:**
  * Formulario rápido para crear token (`name`, checkboxes `mcp:read` / `mcp:write`, expiración opcional en días).
  * Modal/banner de **única visualización** tras crear: muestra `plain_token` (`ctx_live_...`) con botón **Copiar** + snippet JSON listo para pegar en clientes MCP (`url: "${APP_BASE_URL}/mcp"`, `headers: { Authorization: "Bearer ctx_live_..." }`).
  * Tabla de tokens existentes (`name`, `tokenPrefix`, `scopes`, `lastUsedAt`, `expiresAt`, estado `Activo` / `Revocado`) con botón **Revocar** (`DELETE /api/v1/tokens/:id`).
* **Preferencias de Notificación por Correo:**
  * Toggles conectados a `PATCH /api/v1/auth/me/notifications`:
    * Recibir correo ante nuevas desviaciones pendientes (`email_on_deviation`).
    * Recibir alertas prioritarias de release (`email_on_release_alert`).

---

## 5. Estructura de Archivos Objetivo (Fase 2)

```text
packages/shared/src/
└── schemas.ts                     # + updateNotificationPrefsSchema

apps/api/src/
├── notifications/
│   ├── templates.ts               # Plantillas HTML + texto para 4 eventos con deep links
│   └── __tests__/templates.test.ts
├── routes/auth.ts                 # + notificationPrefs en /me y PATCH /me/notifications
└── services/
    ├── records.service.ts         # listRecords enriquecido + plantillas HTML
    └── reviews.service.ts         # plantillas HTML en cambios/resoluciones

apps/web/src/
├── index.css                      # Tailwind CSS v4 entry
├── main.tsx                       # QueryClient + BrowserRouter
├── App.tsx                        # Definición de rutas y AuthProvider
├── lib/
│   ├── api.ts                     # Fetch client tipado + error envelope + 401 handling
│   ├── auth.tsx                   # Contexto de sesión (/auth/me, login, logout)
│   ├── storyMarkdownParser.ts     # Parser determinista HU Markdown -> IngestStorySpecInput
│   └── __tests__/storyMarkdownParser.test.ts
├── components/
│   ├── Layout.tsx                 # Topbar, selector de proyecto, tabs, rol, logout
│   ├── StatusBadges.tsx           # Badges consistentes de record_type, review_status, env
│   ├── RecordCard.tsx             # Comparativa lado a lado + dictamen 1 clic + historial FB-xx
│   └── ImportStoryModal.tsx       # Pegar Markdown + vista previa editable + submit
└── pages/
    ├── LoginPage.tsx              # Login web
    ├── InboxPage.tsx              # Pantalla 1: Bandeja PO/Líder
    ├── StoriesPage.tsx            # Listado de HUs + acceso a importador
    ├── StoryDetailPage.tsx        # Pantalla 2: Detalle de HU (acordeón CAs + matriz env)
    └── TokensPage.tsx             # Gestión de tokens MCP + preferencias email
```

---

## 6. Criterios de Aceptación y Plan de Verificación (Definition of Done)

1. **Compilación y tipos en monorepo:**
   * `corepack pnpm typecheck` y `corepack pnpm build` pasan sin errores en `@contextia/shared`, `@contextia/api` y `@contextia/web`.
2. **Pruebas unitarias y de integración:**
   * `@contextia/api`: pruebas de plantillas HTML (escape XSS + deep links correctos) y pruebas HTTP con `fastify.inject()` para `PATCH /api/v1/auth/me/notifications` y validación del nuevo contrato enriquecido.
   * `@contextia/web`: pruebas unitarias de `storyMarkdownParser.ts` (HUs con códigos explícitos, sin códigos de CA, notas técnicas y metadatos externos).
   * `corepack pnpm test` pasa completo sin regresiones.
3. **Verificación E2E en Docker (`--profile dev` con Mailpit):**
   * `docker compose --profile dev up --build` levanta `postgres`, `api`, `web` y `mailpit` (`EMAIL_ENABLED=true`).
   * Flujo completo verificado:
     1. Login en `http://localhost:8080/login` como `admin@contextia.local`.
     2. Creación de token MCP en `/tokens` y activación de preferencias de correo.
     3. Importación de una HU en `/projects/demo-project/stories` pegando Markdown.
     4. Registro de una desviación vía `/mcp` usando el token creado → aparece en **Mailpit (`http://localhost:8025`)** el correo HTML con *deep link* hacia `/projects/demo-project/inbox?record=CTX-xx`.
     5. Dictamen desde la Bandeja PO (`Solicitar Ajuste` → `FB-xx`) y verificación de correo al desarrollador en Mailpit, resolución vía MCP (`resolve_review_feedback`) y aprobación final (`Aprobar Cambio`) viendo el CA actualizado en **HU Detail**.
