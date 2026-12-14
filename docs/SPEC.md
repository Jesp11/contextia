# Especificación Técnica y Funcional — Contextia (v2.0)

> **Propósito:** Especificación refinada y lista para implementación del sistema **Contextia**: plataforma central de contexto, implementaciones, desviaciones de Criterios de Aceptación (CA) y validación asíncrona entre agentes de IA (vía **MCP**) y el equipo humano (vía **Web UI** + **Email**).

---

## 1. Problema a Resolver y Alcance

En flujos de desarrollo asistidos por agentes de IA, las Historias de Usuario (HUs) y sus Criterios de Aceptación (CA) suelen adaptarse durante la implementación por restricciones reales del código, contratos heredados o reglas de negocio existentes. Hoy ese contexto queda disperso en archivos `.md`, chats o PRs:

* Los agentes reconstruyen contexto manualmente entre sesiones.
* El Product Owner (PO) o Líder Técnico omite o retrasa validar desviaciones porque no tiene una vista clara y centralizada sin leer código.
* Las observaciones del PO no regresan de forma estructurada al agente para la siguiente iteración.
* No hay visibilidad confiable de qué desviaciones ya viven en `prod` frente a `dev` o `qa`/`staging`.

### Objetivo del MVP (V1)
Construir una **aplicación externa independiente** en un monorepo TypeScript (**Fastify + React/Vite + PostgreSQL**) que:
1. Exponga un servidor **MCP sobre Streamable HTTP** para cualquier cliente/agente de IA usando tokens personales.
2. Provea una **Web UI ligera** orientada a la validación rápida del PO/Líder, trazabilidad por HU y consulta de contexto técnico.
3. Envíe **notificaciones por correo electrónico** con enlaces directos a cada dictamen o ajuste pendiente.
4. Sincronice automáticamente la promoción por entornos mediante **webhooks de GitHub** (PRs y merges a ramas de entorno).
5. Permita búsquedas rápidas con **filtros exactos + búsqueda full-text nativa (`tsvector` en PostgreSQL)**.

### Qué queda explícitamente fuera de V1 (Roadmap V2)
* Búsqueda semántica con embeddings (`pgvector`).
* Detección automática de rollbacks complejos (`git revert` en cadena) y promoción por tags semánticos avanzados.
* Sincronización bidireccional con gestores de tickets (Jira, Linear, Azure DevOps). En V1 solo se almacenan referencias opcionales (`external_id`, `external_url`).
* Canales adicionales de notificación (Slack, Microsoft Teams) — se deja lista la interfaz `NotificationProvider` para enchufarlos en V2.

---

## 2. Principios de Diseño y Política de Umbral

### Principios
1. **No bloqueo del desarrollo:** Registrar una desviación marca el ítem como `pending_review` para validación asíncrona sin frenar al dev ni al agente.
2. **Trazabilidad determinista al código y PRs:** Todo registro se ancla a archivos/símbolos y se vincula a Pull Requests de GitHub, sobreviviendo a *squash merges* y *rebases*.
3. **Contexto acotado bajo demanda:** Los agentes consultan únicamente el contexto vigente de la HU, módulo o entorno en curso.
4. **Inmutabilidad histórica:** Ninguna decisión previa se borra; las actualizaciones marcan el registro previo como `superseded` apuntando al nuevo (`superseded_by`).
5. **Agente-agnóstico:** Cada desarrollador conserva su propia cuenta de IA, modelo, IDE y prompts; Contextia sincroniza solo en puntos de control.

### Política de Umbral (Cuándo registrar qué)
Para evitar tanto el silencio (desviaciones sin documentar) como el ruido (saturar al PO con detalles triviales), los agentes siguen esta regla:

| Tipo (`record_type`) | Cuándo registrarlo | ¿Requiere validación PO? |
| :--- | :--- | :--- |
| `deviation` | El comportamiento implementado difiere de lo redactado en un CA (aunque cumpla el objetivo de negocio), cambia un contrato/regla visible o altera un borde definido. | **Sí** (`pending_review` + correo al PO). |
| `architectural_decision` | Decisión técnica relevante con impacto futuro (p. ej. quitar un hook, cambiar patrón de persistencia, degradar lectura/escritura) sin cambiar el comportamiento funcional del CA. | Opcional (`requires_po_review`, usualmente Tech Lead). |
| `review_finding` | Hallazgo detectado en code review o revisión de PR que requiere atención o documenta una limitación aceptada. | Opcional según severidad. |
| `implementation` | Registro de cierre de un CA cumplido **literalmente** según especificación, con su evidencia en código/PR. | **No** (`not_required`, no notifica al PO). |

> **Qué NO se registra:** Refactors internos menores, renombrado de variables, commits WIP, ajustes de formato o pruebas fallidas intermedias durante la exploración local.

---

## 3. Arquitectura General

```
+------------------------------------+      +------------------------------------+
|  Agentes IA (Flujo Propio del Dev) |      |  Equipo Humano (PO / Líder / Dev) |
|  (Claude / Gemini / Cursor / CLI)  |      |  (Web UI — React + Vite)           |
+------------------------------------+      +------------------------------------+
                  |                                            |
   MCP (Streamable HTTP + Bearer)                       HTTP / REST JSON
                  v                                            v
+--------------------------------------------------------------------------------+
|                     CONTEXTIA API (Fastify + TypeScript)                       |
|  - /mcp                  Servidor MCP oficial (@modelcontextprotocol/sdk)      |
|  - /api/v1/*             API REST (Proyectos, HUs, CAs, Records, Reviews)      |
|  - /webhooks/github      Receptor autenticado HMAC-SHA256 (PRs y Merges)       |
|  - NotificationService   Envío de correos (SMTP / Resend) con deep links       |
+--------------------------------------------------------------------------------+
                  ^                                            |
                  | GitHub Webhooks                            v
+------------------------------------+      +------------------------------------+
|  GitHub Repositories               |      |  PostgreSQL                        |
|  (pull_request, push a ramas env)  |      |  (Relacional + tsvector full-text) |
+------------------------------------+      +------------------------------------+
```

### Stack Tecnológico Fijado (V1)
* **Monorepo:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`).
* **Backend (`apps/api`):** Node.js 22+ / TypeScript, **Fastify**, **Drizzle ORM**, `@modelcontextprotocol/sdk` (transporte **Streamable HTTP**), Zod para validación compartida.
* **Base de Datos:** **PostgreSQL 16+** con columna generada `tsvector` e índice GIN para búsqueda híbrida (filtros exactos + full-text en español/inglés).
* **Frontend (`apps/web`):** **React + Vite + TypeScript**, TanStack Query, Tailwind CSS.
* **Notificaciones:** Interfaz `NotificationProvider` implementada con **Email** (SMTP vía Nodemailer o API de Resend, configurable por variables de entorno).

---

## 4. Modelo de Datos (PostgreSQL)

Todos los registros usan `UUID` como llave primaria interna. Las entidades visibles para humanos y referencias de Git (`context_records`, `review_comments`) incorporan además un **código secuencial legible** (`CTX-12`, `FB-89`) único por proyecto para facilitar la comunicación en PRs, correos y UI.

### 4.1 Organización, Usuarios y Tokens

1. **`projects`**
   * `id` (UUID, PK)
   * `slug` (VARCHAR, único — ej. `nerp-backend`)
   * `name` (VARCHAR)
   * `github_repo` (VARCHAR nullable — ej. `org/nerp-backend`)
   * `github_webhook_secret_enc` (VARCHAR nullable — secreto para validar `X-Hub-Signature-256`)
   * `branch_env_map` (JSONB, default `{"develop":"dev","staging":"qa","main":"prod"}`)
   * `created_at` (TIMESTAMPTZ)

2. **`users`**
   * `id` (UUID, PK)
   * `name` (VARCHAR)
   * `email` (VARCHAR, único)
   * `password_hash` (VARCHAR nullable — para login local V1; preparado para SSO/OIDC)
   * `global_role` (ENUM: `admin`, `member`)
   * `notification_prefs` (JSONB — ej. `{"email_on_deviation": true, "email_on_release_alert": true}`)
   * `created_at` (TIMESTAMPTZ)

3. **`project_members`**
   * `project_id` (UUID, FK -> `projects.id`)
   * `user_id` (UUID, FK -> `users.id`)
   * `role` (ENUM: `po`, `tech_lead`, `dev`, `viewer`)
   * PK compuesta: `(project_id, user_id)`

4. **`api_tokens`** *(soporta múltiples tokens por usuario, rotación y revocación por dispositivo/IDE)*
   * `id` (UUID, PK)
   * `user_id` (UUID, FK -> `users.id`)
   * `name` (VARCHAR — ej. `MacBook Cursor`, `CLI Personal`)
   * `token_prefix` (VARCHAR(12) — ej. `ctx_live_9a2f` para identificación en UI)
   * `token_hash` (VARCHAR, único — SHA-256 del token completo)
   * `scopes` (TEXT[] — ej. `['mcp:read', 'mcp:write']`)
   * `last_used_at` (TIMESTAMPTZ nullable)
   * `expires_at` (TIMESTAMPTZ nullable)
   * `revoked_at` (TIMESTAMPTZ nullable)
   * `created_at` (TIMESTAMPTZ)

### 4.2 Historias, Criterios y Contexto

5. **`stories`**
   * `id` (UUID, PK)
   * `project_id` (UUID, FK -> `projects.id`)
   * `code` (VARCHAR — ej. `N-146-01`, único por `project_id`)
   * `title` (VARCHAR)
   * `description` (TEXT)
   * `technical_notes` (TEXT nullable)
   * `external_id` (VARCHAR nullable — ID en Jira/Linear/Azure DevOps)
   * `external_url` (VARCHAR nullable — enlace al ticket original)
   * `status` (ENUM: `open`, `in_progress`, `in_review`, `completed`)
   * `created_at`, `updated_at` (TIMESTAMPTZ)

6. **`ca_items`**
   * `id` (UUID, PK)
   * `story_id` (UUID, FK -> `stories.id`)
   * `ca_code` (VARCHAR — ej. `CA-01`, único por `story_id`)
   * `original_text` (TEXT — redacción exacta del CA en la HU)
   * `review_status` (ENUM: `pending`, `implemented_as_spec`, `deviated_pending`, `deviated_approved`, `changes_requested`, `rejected`)
   * `updated_at` (TIMESTAMPTZ)
   * *Nota de diseño:* `review_status` representa el estado más reciente de cumplimiento/dictamen del CA. La **vigencia por entorno** (`dev`, `qa`, `prod`) nunca se guarda aquí como campo plano; se consulta dinámicamente desde `context_records` + `record_deployments`.

7. **`context_records`**
   * `id` (UUID, PK)
   * `project_id` (UUID, FK -> `projects.id`)
   * `seq_number` (INTEGER — autoincremental por proyecto; renderizado como `CTX-12`)
   * `story_id` (UUID, FK -> `stories.id`)
   * `ca_id` (UUID, FK nullable -> `ca_items.id`)
   * `record_type` (ENUM: `implementation`, `deviation`, `review_finding`, `architectural_decision`)
   * `origin_environment` (ENUM: `local`, `dev`, `qa`, `staging`, `prod`)
   * `module_name` (VARCHAR)
   * `summary` (TEXT)
   * `expected_behavior` (TEXT nullable — obligatorio si `record_type = 'deviation'`)
   * `actual_behavior` (TEXT)
   * `rationale` (TEXT)
   * `env_conditions` (JSONB nullable — flags, parámetros o migraciones sin secretos)
   * `lifecycle_status` (ENUM: `active`, `superseded`, `reverted`)
   * `superseded_by` (UUID, FK nullable -> `context_records.id`)
   * `review_status` (ENUM: `not_required`, `pending_review`, `approved`, `changes_requested`, `rejected`)
   * `author_id` (UUID, FK nullable -> `users.id`)
   * `agent_identifier` (VARCHAR nullable — ej. `claude-code`, `cursor-gemini`, `antigravity`)
   * `search_vector` (`TSVECTOR` generado a partir de `summary`, `expected_behavior`, `actual_behavior`, `rationale`, `module_name`)
   * `created_at` (TIMESTAMPTZ)
   * Índice único `(project_id, seq_number)` e índice GIN sobre `search_vector`.

### 4.3 Evidencia, Pull Requests, Entornos y Revisiones

8. **`evidence_links`**
   * `id` (UUID, PK)
   * `record_id` (UUID, FK -> `context_records.id`)
   * `evidence_type` (ENUM: `file`, `function`, `commit`, `pr`, `test`, `migration`)
   * `reference_value` (VARCHAR — ruta, símbolo, SHA o URL)
   * `line_range` (VARCHAR nullable — ej. `280-315`)
   * `note` (TEXT nullable)

9. **`record_pull_requests`** *(vínculo determinista para sobrevivir a squash/rebase merges)*
   * `id` (UUID, PK)
   * `record_id` (UUID, FK -> `context_records.id`)
   * `repo_full_name` (VARCHAR — ej. `org/nerp-backend`)
   * `pr_number` (INTEGER)
   * `pr_url` (VARCHAR)
   * `head_branch` (VARCHAR)
   * `base_branch` (VARCHAR)
   * `pr_state` (ENUM: `open`, `merged`, `closed`)
   * `merge_commit_sha` (VARCHAR nullable)
   * `linked_by` (ENUM: `mcp`, `pr_body`, `branch_inference`)
   * `created_at`, `updated_at` (TIMESTAMPTZ)
   * Índice único `(record_id, repo_full_name, pr_number)`.

10. **`record_deployments`**
    * `id` (UUID, PK)
    * `record_id` (UUID, FK -> `context_records.id`)
    * `environment` (ENUM: `dev`, `qa`, `staging`, `prod`)
    * `git_branch` (VARCHAR)
    * `git_tag` (VARCHAR nullable)
    * `commit_sha` (VARCHAR)
    * `pr_number` (INTEGER nullable)
    * `deployment_status` (ENUM: `pending`, `active`, `rolled_back`, `superseded`)
    * `deployed_at` (TIMESTAMPTZ)

11. **`review_comments`**
    * `id` (UUID, PK)
    * `project_id` (UUID, FK -> `projects.id`)
    * `seq_number` (INTEGER — autoincremental por proyecto; renderizado como `FB-89`)
    * `record_id` (UUID, FK -> `context_records.id`)
    * `author_id` (UUID, FK nullable -> `users.id`)
    * `author_role` (ENUM: `po`, `tech_lead`, `dev`, `agent`)
    * `action` (ENUM: `approve`, `approve_with_notes`, `request_changes`, `reject`, `reply`)
    * `comment` (TEXT)
    * `is_resolved` (BOOLEAN, default `false` — solo aplica a `request_changes` / `reject` o hilos abiertos)
    * `resolved_by_record_id` (UUID, FK nullable -> `context_records.id` — opcional si la resolución fue solo aclaración)
    * `resolution_note` (TEXT nullable)
    * `created_at` (TIMESTAMPTZ)

12. **`webhook_events`** y **`notification_logs`**
    * `webhook_events`: `id`, `project_id`, `delivery_id` (único para idempotencia de GitHub), `event_type`, `status` (`processed`, `ignored`, `failed`), `summary`, `received_at`.
    * `notification_logs`: `id`, `project_id`, `recipient_email`, `event_type`, `reference_code` (`CTX-12` / `FB-89`), `status` (`sent`, `failed`), `error_message`, `sent_at`.

---

## 5. Integración con GitHub y Promoción por Entornos (V1)

### 5.1 Contrato Determinista: Cómo se vincula un PR con sus `context_records`
Para no depender de adivinar qué commits pertenecen a qué registro (lo cual falla con *squash merges* o *rebases*), la vinculación ocurre por tres mecanismos en orden de prioridad:
1. **Explícito vía MCP (`link_pr_to_records`):** Al abrir o actualizar un PR, el agente o dev asocia los códigos `CTX-xx` con el número de PR.
2. **Marcador en la descripción del PR:** El webhook busca `Contextia: CTX-12, CTX-15` (o `Refs: CTX-12`) en el cuerpo del PR y crea las filas en `record_pull_requests`.
3. **Inferencia por HU (respaldo):** Si el título o rama contiene el código de una HU (ej. `feat/N-146-01-...`), vincula automáticamente los `context_records` activos de esa HU que aún no tengan PR asociado en esa rama.

### 5.2 Eventos de GitHub procesados en V1
Endpoint: `POST /webhooks/github` (validación estricta de firma `X-Hub-Signature-256` e idempotencia por `X-GitHub-Delivery`).

1. **`pull_request` (`opened`, `edited`, `synchronize`):**
   * Parsea referencias `CTX-xx` / `HU` y actualiza `record_pull_requests`.
   * Adjunta automáticamente un `evidence_link` (`evidence_type = 'pr'`) al registro.
   * Si el `base_branch` está mapeado a `qa`/`staging` o `prod` y algún registro vinculado está en `pending_review`, `changes_requested` o `rejected`, dispara **alerta de release** (visible en UI + correo prioritario al PO/Líder).

2. **`pull_request` (`closed` con `merged === true`):**
   * Marca `record_pull_requests.pr_state = 'merged'` y guarda `merge_commit_sha`.
   * Si `base_branch` corresponde a un entorno en `project.branch_env_map` (ej. `develop` → `dev`, `staging` → `qa`, `main` → `prod`):
     * Inserta o actualiza `record_deployments` con `deployment_status = 'active'`, `commit_sha = merge_commit_sha`, `pr_number`.
     * Si algún registro promovido tiene `superseded_by` o reemplaza uno anterior en ese mismo entorno, marca el despliegue previo como `superseded`.
   * Si el PR llevaba registros sin aprobar hacia `qa` o `prod`, registra alerta de promoción y notifica por correo.

3. **Política de filtrado:** No se almacenan diffs completos, lockfiles ni artefactos de build; solo metadatos del PR, archivos modificados relevantes y el `merge_commit_sha`.

### 5.3 Reglas de Visibilidad por Entorno
* Una consulta filtrada por `environment = 'prod'` devuelve **únicamente** registros que tengan un `record_deployments` con `environment = 'prod'` y `deployment_status = 'active'`.
* Por defecto se excluyen registros `superseded` y `rolled_back`, salvo que se pida explícitamente `include_superseded = true`.

---

## 6. Notificaciones por Correo Electrónico (V1)

Para evitar que la Bandeja del PO quede olvidada, Contextia envía correos concisos y accionables con enlace directo (*deep link*) a la tarjeta correspondiente:

| Evento | Destinatario | Contenido y CTA |
| :--- | :--- | :--- |
| Nueva desviación (`pending_review`) | PO(s) y Tech Lead del proyecto | HU, CA, comparativa breve (CA vs. Realidad) + botón **"Revisar y dictaminar (`CTX-12`)"**. |
| Alerta de release (`pending_review` / `rejected` en PR hacia `qa` o `prod`) | PO(s) y Tech Lead (prioritario) | Advertencia de rama destino, PR de GitHub y lista de desviaciones sin aprobar + enlace directo. |
| Dictamen `changes_requested` o `rejected` | Desarrollador autor del registro | Comentario exacto del PO, código `FB-89` y comando sugerido para que su agente ejecute `list_pending_feedback`. |
| Ajuste resuelto (`resolve_review_feedback`) | PO / Tech Lead que solicitó el ajuste | Nota de resolución, nuevo `CTX-xx` / PR + botón **"Verificar ajuste"**. |

**Diseño de implementación:**
* Interfaz `NotificationProvider` (`send(message)`), implementada en V1 con `EmailNotificationProvider` (SMTP / Resend).
* Preferencias por usuario en `users.notification_prefs` (permite silenciar avisos individuales si un PO prefiere revisar en lote).
* Registro en `notification_logs` para auditoría y evitar reenvíos duplicados.

---

## 7. Interfaz MCP (Streamable HTTP)

* **Endpoint:** `POST /mcp` (y `GET /mcp` / `DELETE /mcp` según especificación oficial **MCP Streamable HTTP**).
* **Autenticación:** Header `Authorization: Bearer ctx_live_...` validado contra `api_tokens` (identifica al usuario y sus proyectos autorizados).
* **Principio de respuestas compactas:** Todas las herramientas devuelven JSON estructurado y acotado para no desperdiciar la ventana de contexto del agente.

### 7.1 Herramientas de Lectura
1. **`get_story_context(project_slug, story_code, environment?, include_superseded=false)`**
   * Devuelve metadatos de la HU, lista de CAs con su estado actual, registros activos (`CTX-xx`) filtrados por `environment` (si se indica), su estado de despliegue por entorno y evidencias clave.
2. **`list_pending_feedback(project_slug?, story_code?, only_mine=true)`**
   * Devuelve todos los `review_comments` con `is_resolved = false` en registros con `changes_requested` o `rejected`, incluyendo `feedback_code` (`FB-xx`), `record_code` (`CTX-xx`), texto del CA y las instrucciones literales del PO/Líder.
3. **`search_context_history(project_slug, query, story_code?, module_name?, file_path?, environment?, only_active=true, limit=10)`**
   * Ejecuta búsqueda híbrida en PostgreSQL (filtros exactos + `ts_rank` sobre `search_vector`) devolviendo cronología resumida, dictámenes y estado de despliegue.

### 7.2 Herramientas de Escritura y Trazabilidad
4. **`ingest_story_spec(project_slug, code, title, description, ca_list[], technical_notes?, external_id?, external_url?)`**
   * Crea o actualiza (upsert) una HU y sus CAs de forma idempotente por `(project_id, code)` y `ca_code`.
5. **`record_context_event(...)`**
   * **Parámetros:** `project_slug`, `story_code`, `ca_code?`, `record_type`, `origin_environment`, `module_name`, `summary`, `expected_behavior?`, `actual_behavior`, `rationale`, `env_conditions?`, `evidences[]`, `agent_identifier?`, `requires_po_review?`, `supersedes_record_code?`.
   * **Comportamiento:** Crea el registro asignando `CTX-xx`. Si `record_type == 'deviation'` o `requires_po_review == true`, establece `review_status = 'pending_review'`, actualiza el CA y dispara notificación por correo al PO. Devuelve el `record_code` (`CTX-xx`) para que el agente lo referencie en commits o PRs.
6. **`link_pr_to_records(project_slug, pr_number, pr_url, record_codes[], head_branch?, base_branch?)`**
   * Vincula explícitamente uno o más `CTX-xx` con un Pull Request de GitHub, garantizando trazabilidad determinista cuando el PR se mezcle.
7. **`resolve_review_feedback(project_slug, feedback_code, resolution_note, resolution_record_code?)`**
   * Marca `review_comments.is_resolved = true`, enlaza el nuevo `CTX-xx` (si hubo cambio de código), cambia el estado del registro/CA nuevamente a `pending_review` (si requiere re-validación) y notifica por correo al revisor.

---

## 8. Interfaz Web Visual (Pantallas V1)

La Web UI consume `/api/v1/*` y se organiza en **4 vistas principales**:

### 8.1 Pantalla 1: Bandeja de Validación del PO / Líder Técnico
* **Filtros:** Proyecto, Estado (`Pendientes`, `Ajustes solicitados`, `Aprobadas`, `Rechazadas`), HU, Entorno (`DEV`, `QA`, `PROD`).
* **Banner de alerta:** Destaca desviaciones que ya están en PR o desplegadas en `QA/Staging` sin dictamen antes de `PROD`.
* **Tarjeta comparativa:** Muestra código legible (`CTX-12`), badges de entorno, **CA Original vs. Implementación Real**, motivo técnico en lenguaje claro, enlaces a PR/archivos y acciones en 1 clic (**Aprobar**, **Solicitar Ajuste**, **Rechazar** con caja de comentario).

```
+---------------------------------------------------------------------------------------------------+
|  [CONTEXTIA]  Proyecto: nerp-backend v  |  Bandeja PO  |  Historias  |  Explorador  |  Entornos   |
+---------------------------------------------------------------------------------------------------+
|  Filtros: [ Estado: Pendientes (4) v ]  [ HU: Todas v ]  [ Entorno: Todos v ]  [ Buscar...      ] |
+---------------------------------------------------------------------------------------------------+
|  ! ALERTA RELEASE: 2 desviaciones en QA/Staging pendientes de validación antes de paso a PROD.    |
+---------------------------------------------------------------------------------------------------+
|  +---------------------------------------------------------------------------------------------+  |
|  | [CTX-12] [DESVIACIÓN]  HU: N-146-01 | CA-05: Origen contable por registro                   |  |
|  | Entornos: [DEV: Activo]  [QA: Activo]  [PROD: Pendiente]     | Autor: jponce (cursor)       |  |
|  +----------------------------------------------+----------------------------------------------+  |
|  | CA ORIGINAL                                  | IMPLEMENTACIÓN REAL                          |  |
|  | "Resolver origen contable por registro en    | Método de instancia en Cliente que evalúa    |  |
|  | lugar de por catálogo para clientes y        | `es_empresa_reembolso` y resuelve contra     |  |
|  | empresas de reembolso."                      | el mapa dinámico CONFIGURACION.              |  |
|  +----------------------------------------------+----------------------------------------------+  |
|  | MOTIVO: `getOrigenCuentaContable` era estático y rompía módulos legados; el fallback        |  |
|  | mantiene compatibilidad cuando la bandera viene nula.                                       |  |
|  | EVIDENCIA: PR #342 (GitHub) | cliente.js:914, contabilidad.config.js:48                     |  |
|  +---------------------------------------------------------------------------------------------+  |
|  | Comentario PO / Líder:                                                                      |  |
|  | [ Observaciones o ajustes requeridos para el agente...                                    ] |  |
|  |                                    [ Rechazar ]   [ Solicitar Ajuste ]   [ Aprobar Cambio ] |  |
|  +---------------------------------------------------------------------------------------------+  |
+---------------------------------------------------------------------------------------------------+
```

### 8.2 Pantalla 2: Detalle de Historia de Usuario (`HU Detail`)
* Cabecera con enlace opcional al ticket externo (`external_url`), barra de progreso de CAs y avance por entorno (`DEV` → `QA` → `PROD`).
* Acordeón por cada `CA` con su historial de `CTX-xx`, dictámenes `FB-xx` y botón de importación/pegado de Markdown para cargar una HU rápidamente.

### 8.3 Pantalla 3: Explorador de Contexto Técnico
* Selector explícito de entorno (`PROD`, `QA`, `DEV`, `Todos`) que respeta estrictamente las reglas de vigencia de la sección 5.3 (si se elige `PROD`, solo aparecen registros activos en `PROD`).
* Búsqueda híbrida (`tsvector` + filtros por módulo, tipo, archivo y checkbox `Incluir superados`) con cadena cronológica de `superseded_by`.

### 8.4 Pantalla 4: Monitor de Entornos y Webhooks GitHub
* Columnas `DEV`, `QA / Staging`, `PROD` mostrando último PR/commit sincronizado, desviaciones activas y semáforo de bloqueos (`pending_review` / `rejected` presentes en `QA` o `PROD`).
* Bitácora reciente de `webhook_events` y llamadas MCP (usando los nombres reales de herramientas, ej. `record_context_event`, `link_pr_to_records`, `resolve_review_feedback`).

---

## 9. Seguridad, Gobernanza y Adopción del Agente

* **Web UI Auth:** Login con email/contraseña (`argon2` / `bcrypt`) y cookies `HttpOnly` en V1, con autorización basada en `project_members.role` (solo `po`, `tech_lead` o `admin` pueden dictaminar `approve` / `request_changes` / `reject`).
* **MCP Auth:** Tokens personales en `api_tokens` con prefijo `ctx_live_`, almacenados solo como hash SHA-256, revocables desde el perfil del usuario en la Web UI.
* **Webhooks:** Verificación obligatoria de `X-Hub-Signature-256` por proyecto.
* **Higiene de secretos:** Validación de entrada que rechaza patrones obvios de credenciales (API keys, connection strings) en `env_conditions` y `rationale`.
* **Adopción en agentes:** Incluir en la documentación del repositorio cliente una regla/skill breve (`AGENTS.md` / `SKILL.md`) que indique:
  1. Al iniciar una HU: llamar `get_story_context` y `list_pending_feedback`.
  2. Al detectar una desviación real de CA: llamar `record_context_event`.
  3. Al abrir PR: llamar `link_pr_to_records` o incluir `Contextia: CTX-xx` en la descripción del PR.

---

## 10. Estructura del Monorepo, Dockerización y Plan de Entrega (MVP V1)

```text
contextia/
├── apps/
│   ├── api/                 # Fastify + Drizzle + MCP Streamable HTTP + GitHub Webhooks + Email
│   │   ├── Dockerfile       # Multi-stage (builder + runtime Node 22 alpine non-root)
│   │   └── src/
│   │       ├── db/          # Schema Drizzle, migraciones SQL (incluye tsvector + GIN)
│   │       ├── mcp/         # Servidor MCP y registro de las 7 herramientas
│   │       ├── routes/      # API REST (/api/v1/*) y /webhooks/github
│   │       ├── services/    # Lógica de negocio (stories, records, reviews, deployments)
│   │       └── notifications/ # NotificationProvider + EmailNotificationProvider
│   └── web/                 # React + Vite + Tailwind + TanStack Query (4 pantallas + perfil tokens)
│       ├── Dockerfile       # Multi-stage (build Vite + Nginx alpine con proxy /api, /mcp, /webhooks)
│       └── nginx.conf       # SPA fallback + reverse proxy hacia el contenedor api
├── packages/
│   └── shared/              # Esquemas Zod, tipos TypeScript y enums compartidos
├── docs/
│   └── SPEC.md              # Este documento
├── .env.example             # Variables de entorno documentadas (DB, Auth, SMTP, GitHub)
├── docker-compose.yml       # Stack completo contenerizado (postgres + api + web + mailpit en perfil dev)
├── docker-compose.dev.yml   # Override opcional para desarrollo local (solo postgres + mailpit + hot-reload)
└── package.json             # pnpm workspaces
```

### 10.1 Estrategia de Dockerización
Contextia nace **100% dockerizado** desde la Fase 1 para levantar todo el entorno (local o servidor propio) con un solo comando:

* **`apps/api/Dockerfile` (multi-stage):**
  * Etapa `deps`/`build`: instala dependencias con `pnpm` (aprovechando `pnpm fetch` y cache de capas), compila `packages/shared` y `apps/api`.
  * Etapa `runtime`: imagen ligera `node:22-alpine` ejecutando con usuario no-root (`node`), healthcheck contra `GET /health` y soporte para ejecutar migraciones Drizzle (`pnpm --filter api db:migrate`) antes de arrancar o como comando dedicado.
* **`apps/web/Dockerfile` (multi-stage):**
  * Etapa `build`: genera el bundle estático de Vite.
  * Etapa `runtime`: `nginx:alpine` sirviendo la SPA con fallback `try_files` y *reverse proxy* interno hacia `api:3000` para `/api/`, `/mcp` (con `proxy_buffering off` para Streamable HTTP) y `/webhooks/`, exponiendo un único punto de entrada HTTP.
* **Orquestación (`docker-compose.yml`):**
  * `postgres` (`postgres:16-alpine`) con volumen persistente `contextia_pgdata` y healthcheck (`pg_isready`).
  * `api` (espera a `postgres` healthy, carga `.env`, corre migraciones opcionales al inicio).
  * `web` (espera a `api` healthy, expone el puerto principal, ej. `8080:80`).
  * `mailpit` (`axllent/mailpit`) bajo perfil `dev` (`--profile dev`) para capturar e inspeccionar correos localmente sin necesitar SMTP real durante desarrollo.

### 10.2 Fases de Implementación (MVP V1)

* **Fase 1 — Núcleo, Dockerización, BD y Servidor MCP:**
  * Scaffolding del monorepo (`pnpm`, TypeScript, Fastify, Drizzle, React/Vite base, `packages/shared`).
  * Dockerización completa desde el día 1: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `nginx.conf`, `docker-compose.yml`, `docker-compose.dev.yml` y `.env.example` (PostgreSQL 16 + Mailpit).
  * Migraciones del esquema completo (incluyendo `projects`, `api_tokens`, `seq_number`, `record_pull_requests`, `tsvector`).
  * Auth básica (usuarios + gestión de `api_tokens`), endpoint `/health` y API REST base.
  * Servidor MCP sobre **Streamable HTTP** con las 7 herramientas (`ingest_story_spec`, `get_story_context`, `list_pending_feedback`, `search_context_history`, `record_context_event`, `link_pr_to_records`, `resolve_review_feedback`).

* **Fase 2 — Web UI de Validación y Notificaciones por Correo:**
  * Pantalla 1 (Bandeja PO/Líder con comparativa lado a lado y dictámenes en 1 clic).
  * Pantalla 2 (Detalle de HU con desglose de CAs, importación Markdown y enlace externo).
  * Pantalla de gestión de tokens MCP por usuario.
  * `EmailNotificationProvider` con plantillas HTML limpias, deep links y registro en `notification_logs`.

* **Fase 3 — Webhooks de GitHub, Explorador y Monitor de Entornos:**
  * Endpoint `POST /webhooks/github` con firma HMAC, idempotencia y promoción automática a `record_deployments` al hacer merge de PRs.
  * Alertas de release cuando desviaciones sin aprobar avanzan a `qa`/`staging` o `prod`.
  * Pantalla 3 (Explorador de Contexto con `tsvector` + filtro estricto por entorno) y Pantalla 4 (Monitor de Entornos y log de webhooks).

### Backlog V2 (Post-MVP)
* Búsqueda semántica con `pgvector`.
* Integración de notificaciones en Slack y Microsoft Teams.
* Sincronización bidireccional con Jira / Linear / Azure DevOps.
* Detección automática de `git revert` / rollbacks y promoción basada en tags de release.
* Login corporativo SSO (OAuth2 / OIDC).
