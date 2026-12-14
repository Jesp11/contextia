# Contextia

Plataforma central de contexto, implementaciones y validación de desviaciones de Criterios de Aceptación (CA) entre agentes de IA (vía **MCP Streamable HTTP**) y el equipo humano (vía **Web UI** + **Email**).

> Consulta la arquitectura general en [`docs/SPEC.md`](docs/SPEC.md) y la especificación técnica de Fase 1 en [`docs/FASE_1_SPEC.md`](docs/FASE_1_SPEC.md).

## Arquitectura y Stack

* **Monorepo:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`)
* **Backend (`apps/api`):** Node.js 22+ / TypeScript, Fastify, Drizzle ORM, `@modelcontextprotocol/sdk` (Streamable HTTP en `/mcp`), Nodemailer
* **Base de Datos:** PostgreSQL 16+ con columna generada `tsvector` (`simple` + `spanish`) e índice GIN
* **Frontend (`apps/web`):** React + Vite + TypeScript + TanStack Query (servido en contenedor con Nginx y reverse proxy a `/api`, `/mcp`, `/webhooks`)
* **Correo local (dev):** Mailpit (`--profile dev`)

## Estructura del Monorepo

```text
contextia/
├── apps/
│   ├── api/                 # API REST, servidor MCP Streamable HTTP, Drizzle ORM y Email
│   └── web/                 # Web UI (React + Vite) y Nginx reverse proxy
├── packages/
│   └── shared/              # Enums, esquemas Zod, higiene de secretos y helpers (CTX-xx / FB-xx)
├── docs/
│   ├── SPEC.md              # Especificación general
│   └── FASE_1_SPEC.md       # Especificación técnica de Fase 1
├── tasks/
│   ├── plan.md              # Plan de implementación Fase 1
│   └── todo.md              # Lista de tareas y checkpoints
├── .env.example             # Variables de entorno documentadas
├── docker-compose.yml       # Stack completo (postgres + api + web + mailpit en perfil dev)
└── docker-compose.dev.yml   # Override para desarrollo local (expone Postgres y Mailpit)
```

## Inicio Rápido con Docker

1. Copia el archivo de variables de entorno:
   ```bash
   cp .env.example .env
   ```

2. Levanta el stack completo (`postgres`, `api`, `web`):
   ```bash
   docker compose up --build
   ```
   Para incluir **Mailpit** (bandeja SMTP local en `http://localhost:8025`):
   ```bash
   docker compose --profile dev up --build
   ```

3. Acceso por defecto (vía Nginx):
   * **Web UI:** `http://localhost:8080`
   * **API Health:** `http://localhost:8080/api/health`
   * **Servidor MCP:** `http://localhost:8080/mcp`

## Desarrollo Local (sin contenerizar `api`/`web`)

1. Levanta solo PostgreSQL y Mailpit:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.dev.yml --profile dev up -d postgres mailpit
   ```

2. Instala dependencias, compila, aplica migraciones y carga datos iniciales:
   ```bash
   corepack pnpm install
   corepack pnpm build
   corepack pnpm db:migrate
   corepack pnpm db:seed
   ```

3. Arranca API y Web en paralelo:
   ```bash
   corepack pnpm dev
   ```

4. Verificaciones:
   ```bash
   corepack pnpm typecheck
   corepack pnpm build
   corepack pnpm test
   ```

## Conexión de Agentes MCP

Cualquier cliente compatible con **MCP Streamable HTTP** (Cursor, Claude Code, Gemini CLI, etc.) puede conectarse usando un token personal generado desde `/api/v1/tokens`:

* **URL:** `http://localhost:8080/mcp`
* **Header:** `Authorization: Bearer ctx_live_<tu_token>`

Herramientas disponibles en Fase 1:
* `ingest_story_spec`
* `get_story_context`
* `list_pending_feedback`
* `search_context_history`
* `record_context_event`
* `link_pr_to_records`
* `resolve_review_feedback`
