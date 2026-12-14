# Contextia

Plataforma central de contexto, implementaciones y validación de desviaciones de Criterios de Aceptación (CA) entre agentes de IA (vía **MCP Streamable HTTP**) y el equipo humano (vía **Web UI** + **Email**).

> **Estado actual:** Especificación técnica y funcional definida (pendiente iniciar implementación de la Fase 1).  
> Consulta el diseño completo en [`docs/SPEC.md`](docs/SPEC.md).

## Problema que resuelve

En flujos de desarrollo asistidos por agentes de IA, las Historias de Usuario (HUs) y sus Criterios de Aceptación suelen ajustarse durante la implementación por restricciones reales del código o reglas heredadas:

* Evita perder contexto entre sesiones o dispersarlo en múltiples `.md`.
* Centraliza la validación asíncrona del Product Owner y Líder Técnico con comparativas lado a lado (*CA original vs. implementación real*).
* Devuelve observaciones estructuradas directamente al agente vía MCP.
* Mantiene trazabilidad determinista por entorno (`dev`, `qa`, `prod`) vinculada a Pull Requests de GitHub.

## Stack y Estructura Planeada

* **Monorepo:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`)
* **Backend (`apps/api`):** Node.js 22+ / TypeScript, Fastify, Drizzle ORM, `@modelcontextprotocol/sdk` (MCP Streamable HTTP), Nodemailer
* **Base de Datos:** PostgreSQL 16+ con `tsvector` full-text + índice GIN
* **Frontend (`apps/web`):** React + Vite + TypeScript + TanStack Query + Tailwind CSS
* **Contenedores:** Dockerfiles multi-stage + `docker-compose.yml` (`postgres`, `api`, `web`, y `mailpit` en perfil `dev`)

## Plan de Entrega (MVP V1)

1. **Fase 1 — Núcleo, Dockerización, BD y Servidor MCP:** Scaffolding del monorepo, Docker Compose, esquema Drizzle + migraciones, auth básica, API REST base y servidor MCP con las 7 herramientas.
2. **Fase 2 — Web UI de Validación y Notificaciones por Correo:** Bandeja del PO/Líder, Detalle de HU, gestión de tokens MCP y envío de correos accionables.
3. **Fase 3 — Webhooks de GitHub, Explorador y Monitor de Entornos:** Integración con PRs/merges, alertas de release, Explorador de Contexto (`tsvector`) y Monitor de Entornos.
