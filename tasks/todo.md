# Tasks: Contextia — Fase 1

Source plan: [tasks/plan.md](plan.md)  
Source spec: [docs/FASE_1_SPEC.md](../docs/FASE_1_SPEC.md)

---

## Task 1: Initialize monorepo root, TypeScript base config, and `.env.example`

**Description:** Create the root workspace configuration for `pnpm`, shared base TypeScript settings (`NodeNext`, strict mode), and documented environment variable defaults in `.env.example`.

**Acceptance criteria:**
- [x] `package.json` defines `workspaces` scripts (`dev`, `build`, `typecheck`, `test`, `db:generate`, `db:migrate`, `db:seed`) and `"packageManager": "pnpm@12.29.0"`.
- [x] `pnpm-workspace.yaml` registers `apps/*` and `packages/*`.
- [x] `.env.example` documents all PostgreSQL, API, Auth/Session, Bootstrap Admin, Email/SMTP, and GitHub webhook variables from `FASE_1_SPEC.md` Section 2.

**Verification:**
- [x] Manual check: Inspect root files against `FASE_1_SPEC.md` Section 2.
- [x] Command succeeds: `corepack pnpm -v`

**Dependencies:** None

**Files likely touched:**
- `package.json`
- `pnpm-workspace.yaml`
- `tsconfig.base.json`
- `.env.example`

**Estimated scope:** Medium (4 files)

---

## Task 2: Implement `@contextia/shared` domain enums, code formatters, and secret hygiene

**Description:** Scaffold the `@contextia/shared` workspace package and implement all domain enums matching PostgreSQL, human-readable code formatters/parsers (`CTX-<n>`, `FB-<n>`), and regex-based secret-hygiene detectors.

**Acceptance criteria:**
- [x] `src/enums.ts` exports all 17 domain enum tuples and TypeScript types listed in `FASE_1_SPEC.md` Section 4.1.
- [x] `src/codes.ts` formats and parses `CTX-<n>` and `FB-<n>` case-insensitively and rejects invalid or non-positive codes.
- [x] `src/hygiene.ts` detects AWS keys, GitHub tokens, `ctx_live_` tokens, Stripe/Slack keys, private key headers, DB URIs with credentials, and inline secret assignments recursively in strings and objects.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/shared build`

**Dependencies:** Task 1

**Files likely touched:**
- `packages/shared/package.json`
- `packages/shared/tsconfig.json`
- `packages/shared/src/enums.ts`
- `packages/shared/src/codes.ts`
- `packages/shared/src/hygiene.ts`

**Estimated scope:** Medium (5 files)

---

## Task 3: Implement `@contextia/shared` Zod schemas and unit tests

**Description:** Define shared Zod input/validation schemas for Auth, Tokens, Projects, Stories, Context Records, Reviews, PR linking, and MCP tools, enforcing `expected_behavior` on deviations and secret hygiene, and cover them with unit tests.

**Acceptance criteria:**
- [x] `src/schemas.ts` exports validated Zod schemas and inferred TS types for all REST and MCP contracts in `FASE_1_SPEC.md` Section 4.4.
- [x] `recordContextEventSchema` rejects `record_type: 'deviation'` without `expected_behavior` and rejects secret leaks in `rationale` or `env_conditions`.
- [x] `src/__tests__/shared.test.ts` covers code parsing, secret detection, and deviation validation rules.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/shared build`
- [x] Tests pass: `corepack pnpm --filter @contextia/shared test`

**Dependencies:** Task 2

**Files likely touched:**
- `packages/shared/src/schemas.ts`
- `packages/shared/src/index.ts`
- `packages/shared/src/__tests__/shared.test.ts`

**Estimated scope:** Medium (3 files)

---

## Checkpoint: After Tasks 1-3 (Foundation & Shared Contract)
- [x] `corepack pnpm install` completes cleanly with workspace links resolved
- [x] `corepack pnpm --filter @contextia/shared typecheck` passes
- [x] `corepack pnpm --filter @contextia/shared build` passes
- [x] `corepack pnpm --filter @contextia/shared test` passes

---

## Task 4: Bootstrap `@contextia/api` package, configuration loader, and Postgres pool

**Description:** Initialize the `@contextia/api` package with Fastify, Drizzle ORM, `pg`, `@modelcontextprotocol/sdk`, and `nodemailer`, plus Zod-validated runtime configuration and a PostgreSQL connection pool module.

**Acceptance criteria:**
- [x] `apps/api/package.json` and `tsconfig.json` build clean ESM output into `dist/` referencing `@contextia/shared`.
- [x] `src/config.ts` parses and validates environment variables with safe defaults for development and test modes.
- [x] `src/db/index.ts` exports a configured `pg.Pool`, Drizzle `db` instance, and `closeDb()` helper.

**Verification:**
- [x] Typecheck passes: `corepack pnpm --filter @contextia/api typecheck`
- [x] Manual check: Verify `@modelcontextprotocol/sdk` Streamable HTTP exports exist in installed `node_modules`.

**Dependencies:** Task 3

**Files likely touched:**
- `apps/api/package.json`
- `apps/api/tsconfig.json`
- `apps/api/drizzle.config.ts`
- `apps/api/src/config.ts`
- `apps/api/src/db/index.ts`

**Estimated scope:** Medium (5 files)

---

## Task 5: Define Drizzle schema for all 13 tables, enums, and indexes

**Description:** Author `apps/api/src/db/schema.ts` defining all 13 PostgreSQL tables, enums, foreign keys, unique constraints (`(project_id, seq_number)`, `(project_id, code)`, `(story_id, ca_code)`), atomic sequence columns on `projects`, and the `search_vector` column on `context_records`.

**Acceptance criteria:**
- [x] All 13 tables from `FASE_1_SPEC.md` Section 5.1 (`projects`, `users`, `project_members`, `api_tokens`, `stories`, `ca_items`, `context_records`, `evidence_links`, `record_pull_requests`, `record_deployments`, `review_comments`, `webhook_events`, `notification_logs`) are modeled accurately.
- [x] `projects` includes `next_record_seq` and `next_feedback_seq` integer counters.
- [x] `context_records` includes `seq_number`, `search_vector` (`tsvector`), GIN index, and composite lookup indexes.

**Verification:**
- [x] Typecheck passes: `corepack pnpm --filter @contextia/api typecheck`

**Dependencies:** Task 4

**Files likely touched:**
- `apps/api/src/db/schema.ts`

**Estimated scope:** Small (1 file)

---

## Task 6: Add initial SQL migration (`tsvector` + GIN) and `migrate` / `seed` scripts

**Description:** Create the deterministic initial Drizzle SQL migration (`0000_initial.sql` + `meta/_journal.json`) including the generated `tsvector` (`simple` + `spanish`) column and GIN index, along with `migrate.ts` and an idempotent `seed.ts`.

**Acceptance criteria:**
- [x] `apps/api/drizzle/0000_initial.sql` creates all enums, 13 tables, constraints, GIN index, and `GENERATED ALWAYS AS (...) STORED` `search_vector` column.
- [x] `src/db/migrate.ts` runs Drizzle migrations cleanly as a standalone script (`node dist/db/migrate.js`) and exits non-zero on failure.
- [x] `src/db/seed.ts` idempotently ensures the bootstrap admin user, a `demo-project` with `po` membership, and a sample story if none exists.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`
- [x] Manual check: Cross-check `0000_initial.sql` columns and constraints against `schema.ts` and `FASE_1_SPEC.md`.

**Dependencies:** Task 5

**Files likely touched:**
- `apps/api/drizzle/0000_initial.sql`
- `apps/api/drizzle/meta/_journal.json`
- `apps/api/drizzle/meta/0000_snapshot.json`
- `apps/api/src/db/migrate.ts`
- `apps/api/src/db/seed.ts`

**Estimated scope:** Medium (5 files)

---

## Checkpoint: After Tasks 4-6 (Database Layer & Migrations)
- [x] `corepack pnpm --filter @contextia/api typecheck` passes
- [x] `corepack pnpm --filter @contextia/api build` passes
- [x] All 13 tables, `tsvector` + GIN index, `migrate.ts`, and `seed.ts` align with `FASE_1_SPEC.md` Section 5

---

## Task 7: Implement `scrypt` password hashing, signed `HttpOnly` cookies, and `ctx_live_` token helpers + unit tests

**Description:** Build the pure cryptographic authentication utilities (salted `crypto.scryptSync` password hashing, HMAC-SHA256 signed session tokens, and `ctx_live_` API token generation + peppered SHA-256 hashing) and test them thoroughly.

**Acceptance criteria:**
- [x] `password.ts` hashes passwords with 16-byte random salt and verifies using `crypto.timingSafeEqual`.
- [x] `cookies.ts` signs/verifies `{ sub, exp }` payloads with `SESSION_SECRET` and rejects tampered or expired tokens.
- [x] `tokens.ts` generates `ctx_live_<random>` tokens with `token_prefix` and peppered SHA-256 `token_hash`.
- [x] Unit tests verify password roundtrips, cookie tampering/expiration, and token hashing determinism.

**Verification:**
- [x] Build & test pass: `corepack pnpm --filter @contextia/api build && node --test apps/api/dist/__tests__/auth-crypto.test.js`

**Dependencies:** Task 4

**Files likely touched:**
- `apps/api/src/auth/password.ts`
- `apps/api/src/auth/cookies.ts`
- `apps/api/src/auth/tokens.ts`
- `apps/api/src/__tests__/auth-crypto.test.ts`

**Estimated scope:** Medium (4 files)

---

## Task 8: Build Fastify app factory, `/health`, auth guards, and `/api/v1/auth` + `/api/v1/tokens` routes

**Description:** Create the Fastify application factory with global Zod/domain error envelope formatting, CORS, `@fastify/cookie`, `/health` DB probe, session/Bearer auth guards (`guards.ts`), and endpoints for register/login/logout/me and personal API token CRUD.

**Acceptance criteria:**
- [x] `GET /health` executes `SELECT 1` and returns `{ status: "ok", database: "up", timestamp }` (or `503` if DB is unreachable).
- [x] `guards.ts` supports session cookies (`ctx_session`), Bearer tokens (`ctx_live_...`) with scope verification (`mcp:read`/`mcp:write`), and project role resolution (`viewer`, `dev`, `tech_lead`, `po`, `admin`).
- [x] `/api/v1/auth/*` and `/api/v1/tokens` enforce authentication, return `plain_token` only at creation time, and allow owners to revoke tokens.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 6, Task 7

**Files likely touched:**
- `apps/api/src/auth/guards.ts`
- `apps/api/src/routes/health.ts`
- `apps/api/src/routes/auth.ts`
- `apps/api/src/routes/tokens.ts`
- `apps/api/src/app.ts`

**Estimated scope:** Medium (5 files)

---

## Task 9: Implement `NotificationProvider`, `EmailNotificationProvider`, and `src/index.ts` server entrypoint

**Description:** Implement the non-blocking notification abstraction (`NotificationProvider`), the Nodemailer-backed `EmailNotificationProvider` (logging every dispatch attempt to `notification_logs` without failing callers), and the HTTP server startup entrypoint with graceful shutdown.

**Acceptance criteria:**
- [x] `provider.ts` defines `NotificationMessage` and `NotificationProvider` per `FASE_1_SPEC.md` Section 9.
- [x] `email.provider.ts` sends via SMTP when `EMAIL_ENABLED=true`, logs gracefully when disabled, and records `notification_logs` in a non-throwing `try/catch`.
- [x] `src/index.ts` boots Fastify on `HOST:PORT` and handles `SIGINT`/`SIGTERM` closing server and DB pool cleanly.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 8

**Files likely touched:**
- `apps/api/src/notifications/provider.ts`
- `apps/api/src/notifications/email.provider.ts`
- `apps/api/src/notifications/index.ts`
- `apps/api/src/index.ts`

**Estimated scope:** Medium (4 files)

---

## Checkpoint: After Tasks 7-9 (Auth, Core App Shell & Notifications Base)
- [x] `corepack pnpm --filter @contextia/api typecheck` passes
- [x] `corepack pnpm --filter @contextia/api build` passes
- [x] Auth crypto unit tests pass

---

## Task 10: Implement Projects & Members service and `/api/v1/projects` routes

**Description:** Build `projects.service.ts` and `/api/v1/projects` routes to list accessible projects, create projects (`admin`), view project details + member lists, and add/update `project_members` roles (`po`, `tech_lead`, `admin`).

**Acceptance criteria:**
- [x] Creating a project sets `branch_env_map`, initializes sequence counters, and assigns the creator as `po` if not already a member.
- [x] Adding/updating a member resolves user by email and enforces `po` / `tech_lead` / `admin` authorization.
- [x] All project-scoped routes return `403` for non-members and `404` for unknown project slugs.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 8

**Files likely touched:**
- `apps/api/src/services/projects.service.ts`
- `apps/api/src/routes/projects.ts`
- `apps/api/src/app.ts`

**Estimated scope:** Medium (3 files)

---

## Task 11: Implement Stories & CAs service (`ingest_story_spec`) and `/api/v1/projects/:slug/stories` routes

**Description:** Implement `stories.service.ts` for idempotent upsert of stories and CAs (preserving existing `review_status` on already-created CAs) and querying story detail with environment-filtered records and deployments.

**Acceptance criteria:**
- [x] `ingestStorySpec` performs transactional upsert on `stories` by `(project_id, code)` and `ca_items` by `(story_id, ca_code)` without overwriting existing `ca_items.review_status`.
- [x] `getStoryContext` filters records strictly by `record_deployments` when `environment` is provided and excludes `superseded`/`reverted` unless `include_superseded=true`.
- [x] `/api/v1/projects/:slug/stories/ingest`, `GET /stories`, and `GET /stories/:code` enforce RBAC (`dev`+ write, `viewer`+ read).

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 10

**Files likely touched:**
- `apps/api/src/services/stories.service.ts`
- `apps/api/src/routes/stories.ts`
- `apps/api/src/app.ts`

**Estimated scope:** Medium (3 files)

---

## Task 12: Implement Context Records service (atomic `CTX-xx`, state transitions, `tsvector` hybrid search) and routes

**Description:** Implement `records.service.ts` and `/api/v1/projects/:slug/records` routes handling transactional `CTX-xx` sequence allocation, evidence insertion, `superseded_by` chaining, CA status updates, notification dispatch, and hybrid `tsvector` + exact-filter search.

**Acceptance criteria:**
- [x] `recordContextEvent` atomically increments `projects.next_record_seq`, creates `context_records` + `evidence_links`, chains `superseded_by` if provided, and updates `ca_items.review_status` per `FASE_1_SPEC.md` Section 7.
- [x] When `review_status === 'pending_review'`, notifies project `po` and `tech_lead` members asynchronously via `NotificationProvider`.
- [x] `searchContextHistory` combines exact filters (`story_code`, `module_name`, `file_path`, strict `environment`) with `ts_rank(search_vector, websearch_to_tsquery('spanish', ...))` and `ILIKE` fallback.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 9, Task 11

**Files likely touched:**
- `apps/api/src/services/records.service.ts`
- `apps/api/src/routes/records.ts`
- `apps/api/src/app.ts`

**Estimated scope:** Medium (3 files)

---

## Task 13: Implement Reviews/Feedback (`FB-xx`, resolve flow) and PR Linking services + routes

**Description:** Implement `reviews.service.ts` (dictamen creation with atomic `FB-xx` numbering, pending feedback queries, and `resolve_review_feedback` transitions) and `prs.service.ts` (`link_pr_to_records` upserting `record_pull_requests` and PR `evidence_links`), along with their REST routes.

**Acceptance criteria:**
- [x] `createReviewAction` enforces `po`/`tech_lead` for decisions (`approve`, `approve_with_notes`, `request_changes`, `reject`), updates `context_records.review_status` & `ca_items.review_status`, and triggers developer email on `request_changes`/`reject`.
- [x] `listPendingFeedback` returns unresolved (`is_resolved = false`) comments on `changes_requested`/`rejected` records with `FB-xx` and `CTX-xx` codes.
- [x] `resolveReviewFeedback` marks `FB-xx` resolved, links optional `resolution_record_code`, transitions eligible records back to `pending_review`, and notifies reviewers.
- [x] `linkPrToRecords` upserts `record_pull_requests` (`linked_by = 'mcp'`) and ensures `evidence_type = 'pr'` links exist.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 12

**Files likely touched:**
- `apps/api/src/services/reviews.service.ts`
- `apps/api/src/services/prs.service.ts`
- `apps/api/src/routes/reviews.ts`
- `apps/api/src/routes/prs.ts`
- `apps/api/src/app.ts`

**Estimated scope:** Medium (5 files)

---

## Checkpoint: After Tasks 10-13 (Domain Vertical Slices)
- [x] `corepack pnpm --filter @contextia/api typecheck` passes
- [x] `corepack pnpm --filter @contextia/api build` passes
- [x] All REST endpoints and state transitions in `FASE_1_SPEC.md` Section 7 are wired

---

## Task 14: Implement MCP Streamable HTTP server (`/mcp`) exposing all 7 tools

**Description:** Build `apps/api/src/mcp/server.ts` using `@modelcontextprotocol/sdk` (`McpServer` + `StreamableHTTPServerTransport`), mount `POST`/`GET`/`DELETE /mcp` on Fastify with Bearer `ctx_live_` token authentication, and register all 7 MCP tools backed by the domain services.

**Acceptance criteria:**
- [x] Requests to `/mcp` without a valid `Authorization: Bearer ctx_live_...` token return HTTP `401`.
- [x] All 7 tools (`ingest_story_spec`, `get_story_context`, `list_pending_feedback`, `search_context_history`, `record_context_event`, `link_pr_to_records`, `resolve_review_feedback`) are registered with Zod schemas and enforce `mcp:read` / `mcp:write` scopes plus project RBAC.
- [x] Tool outputs return compact JSON payloads matching `FASE_1_SPEC.md` Section 8 and convert domain errors into structured MCP `isError: true` responses.

**Verification:**
- [x] Typecheck & build pass: `corepack pnpm --filter @contextia/api typecheck && corepack pnpm --filter @contextia/api build`

**Dependencies:** Task 13

**Files likely touched:**
- `apps/api/src/mcp/server.ts`
- `apps/api/src/app.ts`

**Estimated scope:** Small (2 files)

---

## Task 15: Add Fastify HTTP & MCP integration tests (`fastify.inject()`)

**Description:** Add integration tests verifying app boot, `/health` response shape (with mocked/injectable DB probe where needed), `401` rejections on `/api/v1/*` and `/mcp`, and MCP `initialize` + `tools/list` protocol handshake verifying all 7 tools.

**Acceptance criteria:**
- [x] Tests run cleanly without requiring an external Postgres instance for unit/contract cases (and support optional `DATABASE_URL` integration when Postgres is running).
- [x] Tests verify unauthenticated requests to `/api/v1/projects`, `/api/v1/tokens`, and `/mcp` return `401` with the standard error envelope.
- [x] MCP Streamable HTTP `initialize` and `tools/list` return all 7 expected tool names.

**Verification:**
- [x] Tests pass: `corepack pnpm --filter @contextia/api test`

**Dependencies:** Task 14

**Files likely touched:**
- `apps/api/src/__tests__/app.test.ts`
- `apps/api/src/__tests__/mcp.test.ts`

**Estimated scope:** Small (2 files)

---

## Checkpoint: After Tasks 14-15 (MCP Server & Tests)
- [x] `corepack pnpm --filter @contextia/shared test` passes
- [x] `corepack pnpm --filter @contextia/api test` passes
- [x] All 7 MCP tools verified via `tools/list`

---

## Task 16: Create minimal `@contextia/web` React + Vite + TanStack Query health shell

**Description:** Scaffold `apps/web` with Vite, React 19, TypeScript, and TanStack Query to serve as the Fase 1 minimal shell checking `/api/health` and proxying `/api`, `/mcp`, and `/webhooks` in dev mode.

**Acceptance criteria:**
- [ ] `apps/web/vite.config.ts` proxies `/api/health` → `/health`, `/api`, `/mcp`, and `/webhooks` to `http://127.0.0.1:3000`.
- [ ] `src/App.tsx` queries `/api/health` via TanStack Query and renders API/DB status cleanly.
- [ ] `corepack pnpm --filter @contextia/web typecheck` and `build` succeed cleanly.

**Verification:**
- [ ] Build succeeds: `corepack pnpm --filter @contextia/web typecheck && corepack pnpm --filter @contextia/web build`

**Dependencies:** Task 1

**Files likely touched:**
- `apps/web/package.json`
- `apps/web/tsconfig.json`
- `apps/web/vite.config.ts`
- `apps/web/index.html`
- `apps/web/src/main.tsx`
- `apps/web/src/App.tsx`

**Estimated scope:** Medium (6 files)

---

## Task 17: Add multi-stage Dockerfiles, `nginx.conf`, `.dockerignore`, and Docker Compose files

**Description:** Create production-ready multi-stage Dockerfiles for `api` and `web`, Nginx reverse-proxy configuration (`/api/`, `/mcp` with `proxy_buffering off`, `/webhooks/`, SPA fallback), `.dockerignore`, `docker-compose.yml`, and `docker-compose.dev.yml`.

**Acceptance criteria:**
- [ ] `apps/api/Dockerfile` runs as non-root `node`, executes optional `dist/db/migrate.js`, and defines a `/health` `HEALTHCHECK`.
- [ ] `apps/web/Dockerfile` + `nginx.conf` serve static Vite build and proxy `/api/health`, `/api/`, `/mcp` (`proxy_buffering off`), and `/webhooks/`.
- [ ] `docker-compose.yml` orchestrates `postgres`, `api`, `web`, and `mailpit` (`--profile dev`); `docker-compose.dev.yml` exposes `5432` and `3000` for local dev.

**Verification:**
- [ ] Compose syntax valid: `docker compose config --quiet && docker compose -f docker-compose.yml -f docker-compose.dev.yml config --quiet`

**Dependencies:** Task 9, Task 16

**Files likely touched:**
- `.dockerignore`
- `apps/api/Dockerfile`
- `apps/web/Dockerfile`
- `apps/web/nginx.conf`
- `docker-compose.yml`
- `docker-compose.dev.yml`

**Estimated scope:** Medium (6 files)

---

## Checkpoint: After Tasks 16-17 (Fase 1 Definition of Done)
- [ ] `corepack pnpm typecheck` passes across all workspace packages
- [ ] `corepack pnpm build` succeeds across all workspace packages
- [ ] `corepack pnpm test` passes across all workspace packages
- [ ] `docker compose config` and `docker compose -f docker-compose.yml -f docker-compose.dev.yml config` pass
- [ ] Ready for PR / human review against `docs/FASE_1_SPEC.md` Section 10
