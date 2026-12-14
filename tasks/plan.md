# Implementation Plan: Contextia — Fase 1 (Núcleo, Dockerización, BD y Servidor MCP)

Source spec: [docs/FASE_1_SPEC.md](../docs/FASE_1_SPEC.md)

## Overview

En la Fase 1 construiremos la columna vertebral ejecutable y 100% contenerizada de **Contextia** sobre un monorepo TypeScript (`pnpm`). Al finalizar esta fase, el stack completo (`postgres`, `api`, `web` y `mailpit` bajo perfil `dev`) arrancará con Docker Compose; el paquete compartido `@contextia/shared` garantizará contratos Zod e higiene de secretos; `@contextia/api` expondrá la base de datos PostgreSQL 16 (13 tablas con Drizzle ORM, secuencias legibles `CTX-xx` / `FB-xx` y búsqueda híbrida `tsvector`), autenticación por sesión y tokens MCP, rutas REST `/api/v1/*`, infraestructura de notificaciones por correo y el servidor **MCP Streamable HTTP** (`/mcp`) con las 7 herramientas operativas; y `@contextia/web` proveerá el shell React + Vite conectado a `/api/health`.

## Architecture Decisions

1. **Monorepo `pnpm` con ESM nativo (`NodeNext`):** `packages/shared`, `apps/api` y `apps/web` comparten tipos y esquemas Zod compilados vía `pnpm` workspaces (`packageManager: "pnpm@12.29.0"` vía Corepack), evitando duplicar validaciones entre API REST, servidor MCP y frontend.
2. **Hashing sin dependencias nativas C++ (`crypto.scryptSync` + `timingSafeEqual`):** Se evita `argon2`/`bcrypt` nativo para eliminar fricción de compilación en `node:22-alpine` manteniendo hashing robusto por usuario con salt aleatorio de 16 bytes.
3. **Secuencias legibles atómicas por proyecto (`next_record_seq` / `next_feedback_seq`):** En lugar de `MAX(seq_number) + 1`, `projects` mantiene contadores incrementados atómicamente dentro de la misma transacción (`UPDATE ... RETURNING`) para emitir `CTX-xx` y `FB-xx` sin colisiones concurrentes.
4. **Búsqueda full-text híbrida (`simple` + `spanish` en `tsvector` + GIN):** La columna generada `context_records.search_vector` combina pesos con diccionario `simple` (preserva identificadores `camelCase`/`snake_case` como `es_empresa_reembolso`) y `spanish` (stemming en descripciones), con fallback `ILIKE` si `websearch_to_tsquery` no produce tokens.
5. **MCP Streamable HTTP sobre `/mcp` con Bearer Auth (`ctx_live_...`):** Implementado con `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`) y proxy Nginx con `proxy_buffering off` para soportar streaming sin bloqueos de buffer.
6. **Dockerización multi-stage y punto único de entrada HTTP:** `apps/api/Dockerfile` usa `pnpm --prod deploy` bajo usuario no-root `node`; `apps/web/Dockerfile` sirve el bundle Vite desde `nginx:1.27-alpine` en `:8080` proxiando `/api/`, `/mcp` y `/webhooks/`.

## Dependency Graph

```text
Task 1 (Monorepo root & env)
   ├──► Task 2 (@contextia/shared enums, codes, hygiene)
   │       └──► Task 3 (@contextia/shared Zod schemas & tests)
   │               │
   │               ├──► Task 4 (@contextia/api bootstrap & config)
   │               │       ├──► Task 5 (Drizzle 13-table schema)
   │               │       │       └──► Task 6 (SQL migration 0000 + migrate & seed)
   │               │       │               │
   │               │       │               ├──► Task 7 (Auth crypto: scrypt, cookies, api_tokens)
   │               │       │               │       └──► Task 8 (Fastify app, /health, auth & tokens routes)
   │               │       │               │               └──► Task 9 (NotificationProvider + Email + index.ts)
   │               │       │               │                       │
   │               │       │               │                       ├──► Task 10 (Slice: Projects & Members)
   │               │       │               │                       │       ├──► Task 11 (Slice: Stories & CAs)
   │               │       │               │                       │       │       └──► Task 12 (Slice: Records & tsvector Search)
   │               │       │               │                       │       │               └──► Task 13 (Slice: Reviews & PR Linking)
   │               │       │               │                       │       │                       │
   │               │       │               │                       │       │                       └──► Task 14 (MCP Server: 7 tools on /mcp)
   │               │       │               │                       │       │                               └──► Task 15 (API & MCP integration tests)
   │               │       │               │                       │       │
   └──► Task 16 (@contextia/web minimal health shell) ◄───────────────────┴───────────────────────────────────────┘
           └──► Task 17 (Dockerfiles, nginx.conf & docker-compose)
```

## Task List

### Sub-phase 1: Foundation & Shared Contract
- [x] Task 1: Initialize monorepo root, TypeScript base config, and `.env.example`
- [x] Task 2: Implement `@contextia/shared` domain enums, code formatters, and secret hygiene
- [x] Task 3: Implement `@contextia/shared` Zod schemas and unit tests

### Checkpoint 1: Foundation & Shared Contract
- [x] `@contextia/shared` compiles clean (`typecheck` + `build`) and unit tests pass

### Sub-phase 2: Database Layer & Migrations
- [x] Task 4: Bootstrap `@contextia/api` package, configuration loader, and Postgres pool
- [x] Task 5: Define Drizzle schema for all 13 tables, enums, and indexes
- [x] Task 6: Add initial SQL migration (`tsvector` + GIN) and `migrate` / `seed` scripts

### Checkpoint 2: Database Layer & Migrations
- [x] Schema typechecks cleanly and `0000_initial.sql` matches all 13 tables from `FASE_1_SPEC.md`

### Sub-phase 3: Auth, Core App Shell & Notifications Base
- [ ] Task 7: Implement `scrypt` password hashing, signed `HttpOnly` cookies, and `ctx_live_` token helpers + unit tests
- [ ] Task 8: Build Fastify app factory, `/health`, auth guards, and `/api/v1/auth` + `/api/v1/tokens` routes
- [ ] Task 9: Implement `NotificationProvider`, `EmailNotificationProvider`, and `src/index.ts` server entrypoint

### Checkpoint 3: Auth, Core App Shell & Notifications Base
- [ ] API builds cleanly and auth crypto unit tests pass

### Sub-phase 4: Domain Vertical Slices (Services + REST Routes)
- [ ] Task 10: Implement Projects & Members service and `/api/v1/projects` routes (with RBAC guards)
- [ ] Task 11: Implement Stories & CAs service (`ingest_story_spec`) and `/api/v1/projects/:slug/stories` routes
- [ ] Task 12: Implement Context Records service (atomic `CTX-xx`, state transitions, `tsvector` hybrid search) and routes
- [ ] Task 13: Implement Reviews/Feedback (`FB-xx`, resolve flow) and PR Linking services + routes

### Checkpoint 4: Domain Vertical Slices
- [ ] Full REST surface (`/api/v1/*`) typechecks, builds, and covers all state transitions in `FASE_1_SPEC.md`

### Sub-phase 5: MCP Streamable HTTP Server & Integration Verification
- [ ] Task 14: Implement MCP Streamable HTTP server (`/mcp`) exposing all 7 tools with scope & RBAC checks
- [ ] Task 15: Add Fastify HTTP & MCP integration tests (`fastify.inject()`)

### Checkpoint 5: MCP Server & Tests
- [ ] `@contextia/shared` and `@contextia/api` tests pass without errors

### Sub-phase 6: Web Shell & Full Dockerization
- [ ] Task 16: Create minimal `@contextia/web` React + Vite + TanStack Query health shell
- [ ] Task 17: Add multi-stage Dockerfiles, `nginx.conf`, `.dockerignore`, and Docker Compose files

### Checkpoint 6: Fase 1 Complete (Definition of Done)
- [ ] `corepack pnpm typecheck`, `corepack pnpm build`, and `corepack pnpm test` pass across the entire monorepo
- [ ] `docker compose config` and `docker compose -f docker-compose.yml -f docker-compose.dev.yml config` validate cleanly
- [ ] All acceptance criteria in `docs/FASE_1_SPEC.md` Section 10 verified

## Parallelization Opportunities

* **Independent frontend track:** **Task 16 (`@contextia/web` shell)** only depends on Task 1 and can be built in parallel with Tasks 4–15.
* **After Task 10 (Projects & RBAC):** **Task 11 (Stories)** and **Task 13 (PR linking shape)** can proceed with clear contracts, though keeping Tasks 10 → 11 → 12 → 13 sequential avoids merge conflicts in shared route/app wiring.
* **Must remain sequential:** Tasks 1 → 2 → 3 (shared contract), Tasks 4 → 5 → 6 (DB schema & SQL migration), and Task 14 after Tasks 10–13 (MCP tools wrap the domain services).

## Risks and Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| `@modelcontextprotocol/sdk` Streamable HTTP transport API differences across minor versions | High | Inspect installed `node_modules/@modelcontextprotocol/sdk` types immediately after `pnpm install` (Task 4) before writing Task 14; support stateless or session-map transport cleanly over Fastify raw req/res. |
| Docker Daemon not running in local environment | Medium | Always validate `docker compose config` syntax statically; if daemon is started during execution, run `docker compose build` and smoke-test `postgres` + `api` + `web`. |
| Drizzle `tsvector` generated column support vs. raw SQL migration | Medium | Define the column in `schema.ts` with `customType` or `.generatedAlwaysAs(...)` and author the authoritative `GENERATED ALWAYS AS (...) STORED` + GIN index in `0000_initial.sql` so migrations are deterministic. |
| Concurrent `CTX-xx` / `FB-xx` numbering collisions | High | Use atomic `UPDATE projects SET next_record_seq = next_record_seq + 1 ... RETURNING` inside DB transactions instead of `SELECT MAX(...)`. |
| `pnpm` not globally in `PATH` on macOS | Low | Standardize all scripts and docs on `corepack pnpm` and declare `"packageManager": "pnpm@12.29.0"` in root `package.json`. |

## Open Questions

* Ninguna bloqueante: todas las decisiones de stack (Node 22, Fastify, Drizzle, PostgreSQL 16, React/Vite, Email/Mailpit, Streamable HTTP) quedaron cerradas en [`docs/SPEC.md`](../docs/SPEC.md) y [`docs/FASE_1_SPEC.md`](../docs/FASE_1_SPEC.md).
* Únicamente confirmar al llegar al Checkpoint 6 si deseas levantar el stack completo con Docker Desktop encendido para probar el flujo E2E en contenedor.

## Commit Strategy

Para mantener trazabilidad limpia en `feat/fase-1-core-mcp`, se realizará un **commit atómico (Conventional Commits)** al cerrar cada bloque/checkpoint (o por tarea independiente), actualizando las casillas correspondientes en [`tasks/todo.md`](todo.md) dentro del mismo commit:

1. **Planificación:** `docs(fase-1): add Fase 1 technical spec and task breakdown`
2. **Bloque 1 (Tasks 1–3):** `feat(shared): scaffold monorepo and shared Zod schemas with secret hygiene`
3. **Bloque 2 (Tasks 4–6):** `feat(db): add Drizzle 13-table schema, initial SQL migration, and seed`
4. **Bloque 3 (Tasks 7–9):** `feat(api): implement auth crypto, Fastify shell, tokens, and email base`
5. **Bloque 4 (Tasks 10–13):** `feat(api): add projects, stories, records tsvector search, reviews, and PR links`
6. **Bloque 5 (Tasks 14–15):** `feat(mcp): implement Streamable HTTP server with 7 tools and integration tests`
7. **Bloque 6 (Tasks 16–17):** `feat(docker): add web health shell and multi-stage Docker Compose setup`
