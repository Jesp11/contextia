# Implementation Plan: Contextia — Fase 2 (Web UI de Validación y Notificaciones por Correo)

Source spec: [docs/FASE_2_SPEC.md](../docs/FASE_2_SPEC.md)

## Overview

En la Fase 2 cerramos el circuito completo humano ↔ agente sobre la base construida en la Fase 1. Agregaremos los refinamientos puntuales en `@contextia/shared` y `@contextia/api` (endpoint de preferencias de notificación, plantillas HTML de correo con *deep links* y `listRecords` enriquecido sin N+1) y construiremos la Web UI completa de validación en `@contextia/web` (Login, Bandeja de Validación del PO/Líder con comparativa lado a lado y dictámenes en 1 clic, Listado y Detalle de HU con importador de Markdown, y Gestión de Tokens MCP + Preferencias de Correo).

## Architecture Decisions

1. **Tailwind CSS v4 (`@tailwindcss/vite`) + React Router v7 (`BrowserRouter`):** Aprovecha el fallback SPA ya configurado en `apps/web/nginx.conf` (`try_files $uri $uri/ /index.html;`) y permite *deep links* directos (`/projects/:slug/inbox?record=CTX-12`) desde los correos electrónicos sin hash URLs.
2. **Enriquecimiento de `listRecords` en API (sin N+1):** `GET /api/v1/projects/:slug/records` devuelve en una sola respuesta `ca_original_text`, `pull_requests[]`, `review_comments[]` y `has_release_risk`, evitando disparar una petición por tarjeta desde la Bandeja del PO.
3. **Plantillas HTML de correo puras y escapadas (`apps/api/src/notifications/templates.ts`):** Generan `subject`, `textBody` y `htmlBody` con estilos inline compatibles con clientes de correo/Mailpit y escape estricto contra XSS para contenido ingresado por usuarios o agentes.
4. **Parser Markdown determinista en cliente (`storyMarkdownParser.ts`):** Convierte Markdown pegado de HUs (`# Código - Título`, descripción, notas técnicas, CAs) a un borrador editable antes de enviarlo a `POST /api/v1/projects/:slug/stories/ingest`.
5. **Seguridad de sesión en frontend:** Cliente `fetch` tipado con `credentials: 'include'` (cookies `HttpOnly`), redirección automática ante `401` hacia `/login` y controles visuales estrictos según `effectiveRole` (`po`/`tech_lead`/`admin` vs. `dev` vs. `viewer`).

## Dependency Graph

```text
Task 1 (Shared prefs schema + /auth/me/notifications)
   ├──► Task 2 (HTML email templates + tests + service wiring)
   └──► Task 3 (Enriched listRecords + has_release_risk)
           │
           ▼
Task 4 (@contextia/web Tailwind v4 + Router + API client)
   └──► Task 5 (AuthProvider + LoginPage + Layout + routing)
           │
           ├──► Task 6 (StatusBadges + RecordCard side-by-side & 1-click RBAC)
           │       └──► Task 7 (InboxPage: filters, release banner, deep link)
           │
           ├──► Task 8 (TokensPage: MCP tokens CRUD + snippet + email prefs)
           │
           └──► Task 9 (Pure storyMarkdownParser.ts + unit tests)
                   ├──► Task 10 (ImportStoryModal + StoriesPage)
                   └──► Task 11 (StoryDetailPage: CA accordion + env matrix)
```

## Task List

### Sub-phase 1: Backend Refinements & HTML Email Templates (Bloque 1)
- [x] Task 1: Add `updateNotificationPrefsSchema`, `notificationPrefs` in `/auth/me`, and `PATCH /api/v1/auth/me/notifications`
- [x] Task 2: Build HTML/text email templates (`templates.ts`) with XSS escaping, unit tests, and wire into `records`/`reviews` services
- [x] Task 3: Enrich `listRecords` (`ca_original_text`, `pull_requests`, `review_comments`, `has_release_risk`) and add API tests

### Checkpoint 1: Backend Refinements & Email Templates
- [x] `@contextia/shared` and `@contextia/api` typecheck, build, and pass all unit/integration tests

### Sub-phase 2: Web UI Foundation & Auth Shell (Bloque 2)
- [x] Task 4: Install Tailwind CSS v4, React Router, and `lucide-react` in `@contextia/web` and create typed API client (`src/lib/api.ts`)
- [x] Task 5: Implement `AuthProvider`, `LoginPage`, authenticated `Layout` (project selector, tabs, role badge), and route wiring

### Checkpoint 2: Web UI Foundation & Auth Shell
- [x] `@contextia/web` typechecks and builds cleanly with login/routing shell

### Sub-phase 3: PO Inbox & Tokens Management (Bloque 3)
- [x] Task 6: Create `StatusBadges` and `RecordCard` (side-by-side comparison, evidences/PRs, `FB-xx` thread, 1-click RBAC actions)
- [x] Task 7: Implement `InboxPage` (`/projects/:slug/inbox` with status/story/env/text filters, release banner, and `?record=CTX-xx` deep link)
- [x] Task 8: Implement `TokensPage` (`/tokens` with token creation, one-time copy + MCP snippet, revocation, and email preference toggles)

### Checkpoint 3: PO Inbox & Tokens Management
- [x] `@contextia/web` typechecks and builds cleanly with Inbox and Tokens flows complete

### Sub-phase 4: Stories, Markdown Importer & HU Detail (Bloque 4)
- [x] Task 9: Implement pure `storyMarkdownParser.ts` and unit tests
- [x] Task 10: Build `ImportStoryModal` (editable preview) and `StoriesPage` (`/projects/:slug/stories`)
- [x] Task 11: Build `StoryDetailPage` (`/projects/:slug/stories/:code` with CA accordion, env filter, and deployment matrix)

### Checkpoint 4: Fase 2 Complete (Definition of Done)
- [x] `corepack pnpm typecheck`, `corepack pnpm build`, and `corepack pnpm test` pass across the entire monorepo
- [x] `docker compose config --quiet` validates cleanly and E2E flow with Mailpit verified

## Parallelization Opportunities

* **After Task 5 (`Layout` + `AuthProvider`):** **Bloque 3 (Inbox + Tokens)** and **Task 9 (`storyMarkdownParser.ts`)** are independent of each other and could run in parallel, though executing Bloque 3 → Bloque 4 sequentially keeps commits and PR review crisp.
* **Backend vs. Frontend:** **Task 9 (`storyMarkdownParser.ts`)** is pure TypeScript with zero API dependency.

## Risks and Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| HTML injection / XSS in email templates from user comments or agent rationale | High | Escape all interpolated fields (`&`, `<`, `>`, `"`, `'`) in `templates.ts` and cover with unit tests. |
| Tailwind CSS v4 Vite plugin setup differences vs. v3 | Medium | Use `@tailwindcss/vite` + `@import "tailwindcss";` in `src/index.css` and verify immediately in Checkpoint 2 build. |
| React 19 peer dependency warnings with `react-router-dom` / `lucide-react` | Low | Pin compatible major versions (`react-router-dom@^7`, `lucide-react@^0.475+`) and verify clean `pnpm install` + `tsc --noEmit`. |
| Unauthenticated `401` loops on `/login` | Medium | Skip `/api/v1/auth/me` redirect loop when already on `/login` and invalidate `auth` query cleanly on login/logout. |

## Open Questions

* Ninguna bloqueante: todas las rutas, contratos y vistas de Fase 2 quedaron definidas en [`docs/FASE_2_SPEC.md`](../docs/FASE_2_SPEC.md).

## Commit Strategy

Siguiendo el flujo de trazabilidad de Fase 1, se realizará un **commit atómico (Conventional Commits)** al cerrar cada bloque/checkpoint, actualizando las casillas de [`tasks/todo.md`](todo.md) dentro del mismo commit:

1. **Planificación:** `docs(fase-2): add Fase 2 technical spec and task breakdown`
2. **Bloque 1 (Tasks 1–3):** `feat(api): enrich records endpoint, add notification prefs, and HTML email templates`
3. **Bloque 2 (Tasks 4–5):** `feat(web): setup Tailwind v4, React Router, API client, and auth layout`
4. **Bloque 3 (Tasks 6–8):** `feat(web): implement PO validation inbox and MCP tokens management`
5. **Bloque 4 (Tasks 9–11):** `feat(web): add Markdown HU importer, stories list, and HU detail view`
