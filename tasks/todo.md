# Tasks: Contextia — Fase 2

Source plan: [tasks/plan.md](plan.md)  
Source spec: [docs/FASE_2_SPEC.md](../docs/FASE_2_SPEC.md)

---

## Task 1: Add `updateNotificationPrefsSchema`, `notificationPrefs` in `/auth/me`, and `PATCH /api/v1/auth/me/notifications`

**Description:** Add the shared Zod schema for notification preferences in `@contextia/shared`, expose `notificationPrefs` in `GET /api/v1/auth/me`, and implement `PATCH /api/v1/auth/me/notifications` to persist updates in `users.notification_prefs`.

**Acceptance criteria:**
- [x] `packages/shared/src/schemas.ts` exports `updateNotificationPrefsSchema` and `UpdateNotificationPrefsInput`.
- [x] `GET /api/v1/auth/me` includes `notificationPrefs` inside `user`.
- [x] `PATCH /api/v1/auth/me/notifications` merges partial flags with existing `users.notification_prefs` and requires authentication (`401` unauthenticated).

**Verification:**
- [x] Build & typecheck pass: `corepack pnpm --filter @contextia/shared build && corepack pnpm --filter @contextia/api typecheck`

**Dependencies:** None

**Files likely touched:**
- `packages/shared/src/schemas.ts`
- `apps/api/src/routes/auth.ts`

**Estimated scope:** Small (2 files)

---

## Task 2: Build HTML/text email templates (`templates.ts`) with XSS escaping and wire into services

**Description:** Create `apps/api/src/notifications/templates.ts` rendering clean inline-CSS HTML and plain-text bodies with deep links for `deviation_pending`, `release_alert`, `changes_requested`, and `feedback_resolved`, add unit tests for escaping/links, and wire them into `records.service.ts` and `reviews.service.ts`.

**Acceptance criteria:**
- [x] `templates.ts` escapes all dynamic values (`<`, `>`, `&`, `"`, `'`) before HTML interpolation and uses exact Fase 2 deep links (`/projects/:slug/inbox?record=CTX-xx` and `/projects/:slug/stories/:code`).
- [x] `records.service.ts` and `reviews.service.ts` send both `textBody` and `htmlBody` via the templates.
- [x] `apps/api/src/notifications/__tests__/templates.test.ts` (or `src/__tests__/templates.test.ts`) verifies all 4 templates and XSS escaping.

**Verification:**
- [x] Build & test pass: `corepack pnpm --filter @contextia/api build && corepack pnpm --filter @contextia/api test`

**Dependencies:** Task 1

**Files likely touched:**
- `apps/api/src/notifications/templates.ts`
- `apps/api/src/services/records.service.ts`
- `apps/api/src/services/reviews.service.ts`
- `apps/api/src/__tests__/templates.test.ts`

**Estimated scope:** Medium (4 files)

---

## Task 3: Enrich `listRecords` (`ca_original_text`, `pull_requests`, `review_comments`, `has_release_risk`) and add API tests

**Description:** Update `listRecords` in `records.service.ts` to batch-hydrate `ca_original_text`, `pull_requests[]`, `review_comments[]`, and compute `has_release_risk` against `project.branchEnvMap` and `record_deployments`, avoiding N+1 queries from the PO Inbox, and add HTTP tests in `app.test.ts`.

**Acceptance criteria:**
- [x] `GET /api/v1/projects/:slug/records` returns `ca_original_text`, `pull_requests[]`, `review_comments[]`, and `has_release_risk` on every record.
- [x] `has_release_risk` is `true` only when `review_status` is `pending_review | changes_requested | rejected` and a linked PR/deployment targets `qa`, `staging`, or `prod`.
- [x] `apps/api/src/__tests__/app.test.ts` verifies `401` on `PATCH /api/v1/auth/me/notifications` and exercises the enriched response / helper logic cleanly.

**Verification:**
- [x] Tests pass: `corepack pnpm --filter @contextia/shared test && corepack pnpm --filter @contextia/api test`

**Dependencies:** Task 2

**Files likely touched:**
- `apps/api/src/services/records.service.ts`
- `apps/api/src/__tests__/app.test.ts`

**Estimated scope:** Small (2 files)

---

## Checkpoint: After Tasks 1-3 (Backend Refinements & Email Templates)
- [x] `corepack pnpm --filter @contextia/shared typecheck && corepack pnpm --filter @contextia/shared build && corepack pnpm --filter @contextia/shared test` pass
- [x] `corepack pnpm --filter @contextia/api typecheck && corepack pnpm --filter @contextia/api build && corepack pnpm --filter @contextia/api test` pass

---

## Task 4: Install Tailwind CSS v4, React Router, and `lucide-react` in `@contextia/web` and create typed API client

**Description:** Add `react-router-dom`, `lucide-react`, `tailwindcss`, and `@tailwindcss/vite` to `@contextia/web`, configure Vite + `src/index.css`, and build `src/lib/api.ts` as the typed `credentials: 'include'` HTTP client with standard error envelope parsing and `401` handling.

**Acceptance criteria:**
- [x] `apps/web/package.json` and `vite.config.ts` configure Tailwind CSS v4 cleanly.
- [x] `src/lib/api.ts` exports typed methods covering Auth, Notification Prefs, Tokens, Projects, Stories/Ingest, Records, Reviews, and Feedback.
- [x] Non-2xx responses throw a typed `ApiClientError` preserving `code`, `message`, and HTTP `status`.

**Verification:**
- [x] Install & typecheck pass: `corepack pnpm install && corepack pnpm --filter @contextia/web typecheck`

**Dependencies:** Task 3

**Files likely touched:**
- `apps/web/package.json`
- `apps/web/vite.config.ts`
- `apps/web/src/index.css`
- `apps/web/src/lib/api.ts`

**Estimated scope:** Medium (4 files)

---

## Task 5: Implement `AuthProvider`, `LoginPage`, authenticated `Layout`, and route wiring

**Description:** Create the session context (`src/lib/auth.tsx`), login view (`src/pages/LoginPage.tsx`), persistent authenticated shell (`src/components/Layout.tsx` with project selector, Inbox/Stories/Tokens navigation tabs, role badge, and logout), and wire all routes in `main.tsx` and `App.tsx`.

**Acceptance criteria:**
- [x] Unauthenticated users on protected routes redirect to `/login` preserving intended destination (supporting deep links like `/projects/demo-project/inbox?record=CTX-1`).
- [x] `Layout` displays current user, project switcher populated from `/api/v1/auth/me` / `/api/v1/projects`, active role badge, and logout action.
- [x] `/` redirects to the first accessible project's inbox or renders a clear empty state if the user has no projects yet.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/web typecheck && corepack pnpm --filter @contextia/web build`

**Dependencies:** Task 4

**Files likely touched:**
- `apps/web/src/lib/auth.tsx`
- `apps/web/src/pages/LoginPage.tsx`
- `apps/web/src/components/Layout.tsx`
- `apps/web/src/App.tsx`
- `apps/web/src/main.tsx`

**Estimated scope:** Medium (5 files)

---

## Checkpoint: After Tasks 4-5 (Web UI Foundation & Auth Shell)
- [x] `corepack pnpm --filter @contextia/web typecheck` passes
- [x] `corepack pnpm --filter @contextia/web build` passes

---

## Task 6: Create `StatusBadges` and `RecordCard` (side-by-side comparison + 1-click RBAC actions)

**Description:** Build reusable domain status/environment badges (`StatusBadges.tsx`) and the `RecordCard.tsx` component displaying `CTX-xx` metadata, side-by-side **CA Original vs. Implementación Real**, rationale, evidence/PR links, `FB-xx` review comment history, and RBAC-gated action controls.

**Acceptance criteria:**
- [x] `RecordCard` compares `ca_original_text || expected_behavior` vs. `actual_behavior` side-by-side in two clear columns without raw code noise.
- [x] `po` / `tech_lead` / `admin` see **Aprobar Cambio**, **Solicitar Ajuste**, and **Rechazar** (with inline required comment validation for reject/request changes); `dev` sees **Responder**; `viewer` sees read-only view.
- [x] Highlight state activates cleanly when `isHighlighted` matches a `?record=CTX-xx` deep link.

**Verification:**
- [x] Typecheck passes: `corepack pnpm --filter @contextia/web typecheck`

**Dependencies:** Task 5

**Files likely touched:**
- `apps/web/src/components/StatusBadges.tsx`
- `apps/web/src/components/RecordCard.tsx`

**Estimated scope:** Small (2 files)

---

## Task 7: Implement `InboxPage` (`/projects/:slug/inbox`)

**Description:** Build the PO/Tech Lead Validation Inbox (`src/pages/InboxPage.tsx`) featuring quick status tabs (`pending_review` default, `changes_requested`, `approved`, `rejected`, `all`), story/environment/search filters, release-risk alert banner, and `?record=CTX-xx` deep-link resolution.

**Acceptance criteria:**
- [x] Release alert banner appears whenever records have `has_release_risk === true` and lets the user filter directly to them.
- [x] Deep linking `/projects/:slug/inbox?record=CTX-12` locates, scrolls to, and highlights `CTX-12` (switching out of `pending_review` filter if needed).
- [x] Submitting a review decision invalidates TanStack Query caches so counts and statuses update immediately.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/web typecheck && corepack pnpm --filter @contextia/web build`

**Dependencies:** Task 6

**Files likely touched:**
- `apps/web/src/pages/InboxPage.tsx`
- `apps/web/src/App.tsx`

**Estimated scope:** Small (2 files)

---

## Task 8: Implement `TokensPage` (`/tokens` — MCP tokens CRUD + snippet + email prefs)

**Description:** Build `/tokens` (`src/pages/TokensPage.tsx`) allowing developers to create personal MCP API tokens (`ctx_live_...`), copy the one-time `plain_token` + ready-to-paste MCP client JSON snippet, revoke existing tokens, and toggle email notification preferences via `PATCH /api/v1/auth/me/notifications`.

**Acceptance criteria:**
- [x] Creating a token renders a one-time reveal banner with copy button for `plain_token` and MCP configuration JSON (`url: "<origin>/mcp"`, `Authorization: Bearer ...`).
- [x] Token table displays `name`, `tokenPrefix`, `scopes`, `lastUsedAt`, `expiresAt`, status, and **Revocar** action.
- [x] Notification toggles (`email_on_deviation`, `email_on_release_alert`) persist via `PATCH /api/v1/auth/me/notifications`.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/web typecheck && corepack pnpm --filter @contextia/web build`

**Dependencies:** Task 5

**Files likely touched:**
- `apps/web/src/pages/TokensPage.tsx`
- `apps/web/src/App.tsx`

**Estimated scope:** Small (2 files)

---

## Checkpoint: After Tasks 6-8 (PO Inbox & Tokens Management)
- [x] `corepack pnpm --filter @contextia/web typecheck` passes
- [x] `corepack pnpm --filter @contextia/web build` passes

---

## Task 9: Implement pure `storyMarkdownParser.ts` and unit tests

**Description:** Create `apps/web/src/lib/storyMarkdownParser.ts` to deterministically parse pasted HU Markdown into a structured draft (`code`, `title`, `description`, `technical_notes`, `external_id`, `external_url`, `ca_list[]`) and cover edge cases with unit tests.

**Acceptance criteria:**
- [x] Parses `# CODE - Title` / `# CODE: Title`, optional `External-ID`/`External-URL`, `## Descripción`, `## Notas Técnicas`, and CAs (`- **CA-01:** ...`, `- CA-01: ...`, `### CA-01`, or unnumbered bullets auto-assigned `CA-01`, `CA-02`...).
- [x] `apps/web/src/lib/__tests__/storyMarkdownParser.test.ts` runs via `node --test` (or `tsx --test` / `tsc` test build) and verifies all parsing formats.

**Verification:**
- [x] Tests pass: `corepack pnpm --filter @contextia/web test`

**Dependencies:** Task 4

**Files likely touched:**
- `apps/web/package.json`
- `apps/web/src/lib/storyMarkdownParser.ts`
- `apps/web/src/lib/__tests__/storyMarkdownParser.test.ts`

**Estimated scope:** Medium (3 files)

---

## Task 10: Build `ImportStoryModal` and `StoriesPage` (`/projects/:slug/stories`)

**Description:** Implement the HU list page (`StoriesPage.tsx`) showing story codes, titles, status badges, optional external ticket links, CA health counters, and the `ImportStoryModal.tsx` modal to paste Markdown, preview/edit parsed fields, and submit to `POST /api/v1/projects/:slug/stories/ingest`.

**Acceptance criteria:**
- [x] `StoriesPage` lists all stories for `:slug` with CA summary counts and links to `/projects/:slug/stories/:code` plus optional external ticket URL.
- [x] `ImportStoryModal` parses pasted Markdown live or via button, allows editing `code`, `title`, `description`, `external_url`, and CAs before submitting.
- [x] Successful ingest closes the modal, invalidates stories cache, and navigates/refreshes cleanly.

**Verification:**
- [x] Build succeeds: `corepack pnpm --filter @contextia/web typecheck && corepack pnpm --filter @contextia/web build`

**Dependencies:** Task 5, Task 9

**Files likely touched:**
- `apps/web/src/components/ImportStoryModal.tsx`
- `apps/web/src/pages/StoriesPage.tsx`
- `apps/web/src/App.tsx`

**Estimated scope:** Medium (3 files)

---

## Task 11: Build `StoryDetailPage` (`/projects/:slug/stories/:code` — CA accordion + deployment matrix)

**Description:** Implement `StoryDetailPage.tsx` displaying story header + external ticket link, environment selector (`Todos`, `dev`, `qa`, `staging`, `prod`) + `include_superseded` toggle, CA health summary, environment deployment matrix, expandable CA accordion with linked `CTX-xx` records, and general story-level records.

**Acceptance criteria:**
- [x] Fetches `GET /api/v1/projects/:slug/stories/:code` passing `environment` and `include_superseded` query params.
- [x] Renders deployment matrix (`DEV`, `QA`, `PROD`) and expandable CA accordion showing linked `CTX-xx` records, evidences/PRs, and **"Ver en Bandeja"** links to `/projects/:slug/inbox?record=CTX-xx`.
- [x] Shows general HU records (`ca_code === null`) cleanly when present.

**Verification:**
- [x] Full monorepo verification passes: `corepack pnpm typecheck && corepack pnpm build && corepack pnpm test && docker compose config --quiet`

**Dependencies:** Task 6, Task 10

**Files likely touched:**
- `apps/web/src/pages/StoryDetailPage.tsx`
- `apps/web/src/App.tsx`

**Estimated scope:** Small (2 files)

---

## Checkpoint: After Tasks 9-11 (Fase 2 Definition of Done)
- [x] `corepack pnpm typecheck` passes across all workspace packages
- [x] `corepack pnpm build` succeeds across all workspace packages
- [x] `corepack pnpm test` passes across all workspace packages
- [x] `docker compose config --quiet` validates cleanly
- [x] Live E2E flow with Mailpit (`http://localhost:8025`) and Web UI (`http://localhost:8080`) verified against `docs/FASE_2_SPEC.md` Section 6
