# CodeStrike Beta Sprint Design & Execution Specification

- **Project**: CodeStrike — Campus Competition & Activity Community (竞伴校园, EE308FZ Group 5)
- **Status**: Ready for Team Handoff (Revised post-audit)
- **Sprint Window**: 2026-11-30 to 2026-12-13 23:59 (Active execution: 2026-12-04 to 2026-12-13)
- **Baseline**: `sprint/alpha` (`5515cd6`, including post-Alpha Docker deployment `823fc26`, PR #20 `fix/19-planner-production` adding `GET /api/v1/planner/timetable` and `POST .../update` WeChat-compatible partial-update aliases, and PR #21 `feat/frontend-i18n-zh` adding one-click Simplified Chinese / English toggle across both frontends), deployed on Tencent Cloud Lighthouse (`http://43.161.221.140` Student H5, `http://43.161.221.140:8080` Admin Web)
- **Target Branch**: `sprint/beta` (branched from `sprint/alpha`; `main` and Assignment 4 prototype files remain untouched)
- **Reference Documents**:
  - [Software Requirements Specification (SRS)](../../requirements/CodeStrike_Group5_SRS.docx)
  - [Product UI Design System](../../design/product-ui-design-system.md)
  - [Alpha Sprint Summary Essay](../../evidence/assignment5-alpha/sprint-summary/CodeStrike_Alpha_Sprint_Summary_Essay.md)
  - [Session & Transaction Boundaries ADR](../../architecture/adr/0001-session-and-transaction-boundaries.md)
  - [MySQL Conditional Uniqueness ADR](../../architecture/adr/0002-mysql-conditional-uniqueness-todo.md)

---

## 1. Context, Goals, and Non-Goals

### 1.1 Context

The Alpha Sprint integrated the student client (`apps/student-app`), administrator portal (`apps/admin-web`), shared TypeScript contracts (`packages/api-contracts`), and FastAPI/MySQL 8.4 backend (`apps/server`) on `sprint/alpha`, and deployed the stack via Docker Compose to `43.161.221.140`.

A post-Alpha audit of the codebase, open GitHub issues, and SRS requirements identified four gaps affecting student usability, Beta grading (60% classroom live demo + 40% blog deliverables), and production reliability:

1. **Blocking Production Defect ([Issue #19](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/19))**: The personal planner in the deployed H5 client fails on evening course periods and miscalculates default course dates. The client hardcodes 12 periods with blank clock times while the server configures only periods 1–8 (`422 PLANNER_PERIOD_UNKNOWN` on periods 9–12), and the course form ignores the currently viewed date, defaulting to teaching week 1 (September 2026) instead of the current calendar week.
2. **SRS Mandatory Features Built on Backend but Unwired in Frontends**: Five account-security endpoints (password change, email verification, password recovery — FR-01), two skill-catalog admin endpoints (`POST/PATCH /api/v1/skills` — FR-03/FR-15), and `GET /api/v1/me/favorites` exist in `apps/server` but have zero frontend screens; `GET /api/v1/me/posts` exists on the backend but has no global entry from Profile.
3. **Demo-Visible UX Defects**: Live API mode still renders a hardcoded mock resource card and empty `Resources` tab in competition details, displays raw `skillIds` UUIDs in admin recruitment moderation, keeps the header notification dot permanently lit even when signed out or at zero unread items, filters competitions only locally instead of passing `q` to `GET /api/v1/competitions`, omits captain rejection reasons, and drops `?back=1` login redirects.
4. **Engineering, CI, and Production Gaps**: The repository has no GitHub Actions CI pipeline; `admin-web` ships an 866.76 kB monolithic JS bundle; Nginx lacks gzip, caching headers, and auth rate limits; `/api/v1/auth/register` has no rate limiting; `api` lacks a container healthcheck and DB readiness endpoint (`/api/v1/ready`); `worker` (`expire_deadlines.py`) has a startup race with Alembic migrations and no structured logging; and 7 student `PATCH` calls remain undocumented in WeChat `wx.request`.

### 1.2 Goals

1. Resolve [Issue #19](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/19) so courses, timed plans, and to-dos schedule and render against server-configured teaching weeks and periods `1–12` without `422 PLANNER_PERIOD_UNKNOWN` errors.
2. Close remaining mandatory SRS frontend gaps (account security UI, personal favorites/posts/submissions hub, admin skill catalog CRUD, readable moderation skill tags).
3. Implement server-backed competition search + client filters/sorting, accurate unread notification badges, captain rejection reasons, and standardized UI styling across Student H5 and Admin Web without failing Assignment 4 Mock assertions or `mp-weixin` builds.
4. Establish GitHub Actions CI, apply Docker/Nginx/FastAPI hardening controls, deploy verified updates to `43.161.221.140`, and deliver all 9 Beta Sprint course artifacts (blogs, real student user survey report, defense PPT, and live demo) before `2026-12-13 23:59`.

### 1.3 Non-Goals

- **WeChat Mini Program Store Publication & ICP/HTTPS Domain Filing**: Due to external platform review constraints and lack of a filed domain, Beta treats public H5 (`http://43.161.221.140`, paired with a mobile QR code) + Admin Web (`http://43.161.221.140:8080`) as the primary runnable delivery. The `mp-weixin` build remains compiled and verified, with backend `PUT` compatibility aliases added for WeChat `wx.request`, without blocking on WeChat App Store review. *(Security guardrail for cleartext HTTP UAT: students and presenters use demo/test passwords during campus testing; TLS cutover remains the prerequisite before public campus-wide launch.)*
- **External Cloud Object Storage (COS/OSS) Migration**: Post images stay in MySQL `MEDIUMBLOB` during Beta; approved public images use conditional `ETag` / `304` revalidation (deferring BLOB reads) to reduce transfer and DB I/O without external cloud dependencies.
- **Out-of-SRS Expansions**: No real-time WebSocket chat, no automatic generation of planner items from team membership (FR-19), no user banning (FR-15), and no admin operating analytics beyond `/api/v1/dashboard` counters (FR-12, FR-15, FR-19 invariants preserved).

---

## 2. System Architecture & Constraints

### 2.1 Deployment & Runtime Topology

- **Primary Live Entrypoints**:
  - Student H5: `http://43.161.221.140` (Nginx port `80` serving static H5 + reverse-proxying `/api/` to FastAPI `api:8000`)
  - Admin Web: `http://43.161.221.140:8080` (Nginx port `8080` serving static Admin Web + reverse-proxying `/api/` to FastAPI `api:8000`)
- **Backend Stack**: FastAPI (`UVICORN_WORKERS=2`) + SQLAlchemy 2.0 + Alembic (`api-entrypoint.sh` runs `alembic upgrade head` synchronously before starting `uvicorn`) + MySQL 8.4 (`InnoDB`, `utf8mb4`, `READ-COMMITTED`, `--max-connections=100`) + `expire_deadlines.py` background worker (expires competition deadlines and invalidates overdue pending team applications).
- **Dual-Mode Frontend Invariant**: `apps/student-app` MUST continue supporting both `VITE_USE_MOCK=true` (preserving all 764 Assignment 4 Mock/HTML responsive assertions and Prototype Lab boundaries) and `VITE_USE_MOCK=false` (live FastAPI mode).
- **Protected Baseline Invariant**: `main` branch and all Assignment 4 prototype files (including `apps/student-app/src/pages/prototype/recruitment-review.vue` and `docs/evidence/phase2-*`) MUST NOT be modified.

### 2.2 Cross-Cutting Contract & Compatibility Rules

- **Package Boundary**: `packages/api-contracts` holds wire DTO types (`src/api/dto.ts`, `notifications.ts`, `community.ts`, `admin.ts`) and view-model adapters (`src/adapters/index.ts`) ONLY. Runtime HTTP client functions live in `apps/student-app/src/api/` and `apps/admin-web/src/api/`. All new/updated DTOs MUST be verified by `scripts/verify-t2-openapi-contracts.mjs` against live OpenAPI 3.1.0.
- **WeChat Compatibility & Bilingual i18n Invariant**: PR #20 (`5515cd6`) already eliminated undocumented `PATCH` calls in `apps/student-app` via `POST .../update` partial-update aliases (verified by `scripts/verify-wechat-method-support.mjs` and `scripts/verify-planner-route-aliases.py`) — do **not** switch `student-app` to `PUT` (especially `PUT /api/v1/profiles/me`, which performs full replacement). PR #21 (`5515cd6`) introduced one-click `zh-CN` / `en` toggling (`apps/student-app/src/i18n/index.ts`, `apps/admin-web/src/i18n/index.ts`); every new Beta page or UI control MUST register both `en` and `zh-CN` strings.
- **Error Contract & CORS**: Unhandled backend exceptions and `X-Request-ID` generation/validation (`^[A-Za-z0-9._-]{1,64}$`, else UUIDv4) MUST execute in an ASGI middleware registered **inside** `CORSMiddleware` (with `expose_headers=["X-Request-ID"]`), returning HTTP `500` with `X-Request-ID` header and structured `ApiErrorPayload` (`{ code: "INTERNAL_ERROR", message: "...", requestId: "..." }`). Both frontend error presenters MUST map HTTP `429` and `503 EMAIL_UNAVAILABLE` explicitly.
- **ADR 0001 Compliance**: `GET /api/v1/health` remains strictly database-free (liveness probe; keeps `apps/server/tests/test_health.py` passing). Database connectivity verification is exposed separately via `GET /api/v1/ready`.

---

## 3. Feature & Delivery Specification (B1–B7)

### 3.1 B1 — Planner Configuration, Teaching-Week Alignment & Recurrence Metadata (Fixes Issue #19)

- **Server-Authoritative Timetable Config**: Expose `GET /api/v1/planner/config` (authenticated student endpoint) returning `semesterStartDate` (ISO date), `currentTeachingWeek` (integer computed from fixed UTC+8 `timezone(timedelta(hours=8))` date relative to semester Monday, clamped to `>= 1` — avoiding `tzdata` failures in `python:3.13-slim`), and ordered `periods` (`[{ period, startTime, endTime }]`) parsed from `settings.period_times`. Return `503 PLANNER_CONFIG_MISSING` if timetable config is invalid/empty.
- **Full 1–12 Period Default & Live `.env.deploy` Sync**: Define the canonical `1–12` default period dictionary (morning 1–4 `08:00–11:50`, afternoon 5–8 `14:00–17:40`, evening 9–12 `19:00–22:20`) in Python `apps/server/app/core/config.py` when `PERIOD_TIMES` is unset/blank, pass `PERIOD_TIMES: ${PERIOD_TIMES:-}` in `docker-compose.yml` (never embed JSON `{...}` inside Compose `${VAR:-...}` syntax), and document the full 1–12 JSON in `deploy/env.example`. **Deployment runbook requirement**: because Compose defaults do not override an existing key in `~/code-strike/.env.deploy`, update `PERIOD_TIMES` in server `.env.deploy` to `1–12` before redeploying.
- **Accurate Date-to-Week Defaulting**: When `pages/planner/course.vue` opens with `?date=YYYY-MM-DD`, compute default `startWeekNumber` and `weekdayIndex` (0-based Monday=0..Sunday=6 matching existing picker array, converted to 1-based Monday=1..Sunday=7 on API submit) from `plannerConfig.semesterStartDate` and `options.date`. Show live date preview (`Week {W}, {Weekday} — {YYYY-MM-DD}`). If `options.date` precedes `semesterStartDate`, clamp default input to week `1` and show an explicit inline notice with the resolved start date.
- **Real Clock Times & Validation**: Display `Period N (HH:MM–HH:MM)` in both `course.vue` and `occurrence.vue`. Validate `startPeriod <= endPeriod` and integer `startWeek >= 1` in both create and patch (`buildPlannerPatchPayload`) builders before network calls.
- **Post-Save Visibility**: After creating course occurrences, show the created date range in feedback and pass the first occurrence's `actualDate` back to `planner/index.vue` so the Planner immediately focuses that date on return.
- **Recurrence Position Metadata**: Extend `ItemOut` with optional backward-compatible fields `occurrenceNumber` and `occurrenceCount` (computed as surviving-row rank ordered by `(date, start_time, id)` via one batched `WHERE recurrence_id IN (...)` query shared across `list_items`, `get_item`, `create_item`, and `update_item`; `1/1` for standalone items).

### 3.2 B2 — Student Account Security (FR-01) & Personal Asset Hub

- **Account Security Screen (`apps/student-app/src/pages/profile/security.vue`)**: Accessible from `pages/profile/index.vue` (API mode). Two sections:
  - **Change Password**: Current password, new password, confirm new password → `POST /api/v1/auth/password/change`. Because backend unconditionally revokes all sessions (`_revoke_all`), on success display confirmation, call `clearSession()`, and redirect to `/pages/auth/login`.
  - **Email Binding & Verification**: Display bound verified email status from `GET /api/v1/auth/me` (`user.email !== null` indicates verified), input email address, request 6-digit code (`POST /api/v1/auth/email/code`) with 60-second cooldown, and submit code (`POST /api/v1/auth/email/verify`).
- **Password Recovery Flow (`apps/student-app/src/pages/auth/recover.vue`)**: Linked from `pages/auth/login.vue` ("Forgot password?"). Accepts **bound email address only** (matching backend `EmailRequest` schema), requests code (`POST /api/v1/auth/password/recovery/code`), and submits email + code + new password (`POST /api/v1/auth/password/recovery`).
- **SMTP Pass-Through & `503` Handling**: Forward `SMTP_*` env vars in `docker-compose.yml`. When server returns `503 EMAIL_UNAVAILABLE`, render a clear notice stating email delivery is not configured on this server instance instead of a generic error banner.
- **Personal Asset Hub (`apps/student-app/src/pages/profile/activity.vue`)**: Tabbed hub (`Favorites` / `My Posts`) plus direct card on `pages/profile/index.vue` for:
  - **My Favorites** (`GET /api/v1/me/favorites`) — saved posts with competition name and direct navigation.
  - **My Posts** (`GET /api/v1/me/posts`) — all active user posts across competitions with real revision status badges (`Pending` / `Approved` / `Rejected` / `Superseded`, matching existing backend `my_posts` filter).
  - **My Competition Submissions** — direct link to existing `pages/community/submissions.vue`.

### 3.3 B3 — Admin Skill Catalog Management (FR-03 / FR-15) & Bundle Splitting

- **Skills Management View (`apps/admin-web/src/views/SkillsView.vue`)**: New `/skills` route and sidebar item. Lists skills (`GET /api/v1/skills`), creates skills (`POST /api/v1/skills`), and renames/updates skills (`PATCH /api/v1/skills/{id}`) with duplicate-name error feedback while preserving all existing student profile and recruitment references (AC-08).
- **Moderation Skill Labels**: `ModerationView.vue` loads `GET /api/v1/skills` into an `id -> name` map on mount (refreshable after `SkillsView` changes) and renders Proposed (pending edit under review) and Effective (currently published) recruitment `skillIds` as skill-name tag chips (falling back to truncated ID only if absent from catalog).
- **Admin Bundle Code-Splitting**: Convert remaining static route (`DashboardView`) to dynamic import in `apps/admin-web/src/router/index.ts`, remove unused `PlaceholderView` from active routing, and configure `manualChunks` (`element-plus`, `vue-vendor`) in `apps/admin-web/vite.config.ts` so no chunk triggers Vite's `> 500 kB` warning.

### 3.4 B4 — Competition Discovery, Unread Notification Accuracy & UX Fixes

- **Competition Search, Filters & Sorting (`pages/index/index.vue`)**:
  - Pass debounced search query as `q` to `GET /api/v1/competitions` (server-side search, reusing `client.ts` `query` support).
  - Perform **Category**, **Deadline Status** (`All` / `Open for Registration` / `Deadline Passed`), and **Sort** (`Soonest Deadline` / `Latest`) client-side, caching the full Category chip list from the initial unfiltered load so typing a search term does not make category chips vanish.
- **Remove Live-Mode Mock Artifacts (`pages/competition/detail.vue`)**:
  - In API mode (`apiMode === true`), hide the `Resources` tab completely (removing the hardcoded `"Campus innovation submission checklist"` card) and adjust `.identity__stats` layout so no orphan empty column remains.
- **Real Unread Notification Badge & Mark-All-Read**:
  - Backend: Add `POST /api/v1/notifications/read-all` (`require_actor`) executing bulk update on unread recipient rows and returning `{ updatedCount, unreadCount }` (queried post-update).
  - Frontend (`CsHeader.vue` + shared badge state): In API mode, hide the notification indicator when logged out or `unreadCount === 0`, display numeric badge (`1`–`99+`) when `unreadCount > 0`, refresh via lightweight `GET /api/v1/notifications?offset=0&limit=1` on `onShow` (throttled `>= 15s`), and clear badge state inside `clearSession()` on logout/`401`. *(Mock mode keeps existing D1.1 header behavior untouched.)* Add "Mark all as read" button in `pages/notifications/index.vue`.
- **Captain Rejection Reason & Auth Flow Fixes**:
  - `pages/captain/review.vue`: Prompt for an optional rejection reason when rejecting an application and pass `reason` to `POST /api/v1/applications/{id}/decision`.
  - `pages/auth/login.vue`: Support `?back=1` (falling back to `uni.reLaunch('/pages/profile/index')` when `getCurrentPages().length <= 1`) and `?redirect=<path>` strictly validated to start with `/pages/`, contain no `://`, `//`, or `..`, and route `tabBar` pages (`/pages/index/index`, `/pages/teams/index`, `/pages/planner/index`, `/pages/profile/index`) via `uni.switchTab`/`uni.reLaunch`.
  - `pages/teams/index.vue` & `pages/applications/history.vue`: Add an explicit "Sign in" CTA button to the unauthenticated `StatePanel`.
  - `apps/student-app/src/api/token-store.ts`: Fix the missing module-level in-memory fallback variable so tokens remain readable if `uni.setStorageSync` fails.

### 3.5 B5 — CI Pipeline & Production Deployment Hardening

- **GitHub Actions CI (`.github/workflows/ci.yml`)**: Trigger on pushes/PRs to `sprint/beta` and `sprint/alpha`:
  - `frontend` job (Node 22 + pnpm 11.24.0): `pnpm install --frozen-lockfile`, `pnpm type-check`, student & admin unit tests, `pnpm build:student:h5`, `pnpm build:student:mp-weixin`, `pnpm build:admin`, and `node scripts/verify-t9-weixin-compatibility.mjs`.
  - `backend` job (Python 3.13 + MySQL 8.4 service container): `ruff check apps/server`, `alembic upgrade head`, `pytest` with `TEST_MYSQL_URL` set (`0` skipped MySQL tests).
- **Backend Reliability & Security**:
  - **Liveness vs. Readiness**: Keep `GET /api/v1/health` DB-free (ADR 0001). Add `GET /api/v1/ready` running `SELECT 1` and returning `503` if MySQL is unreachable.
  - **Proxy-Aware Auth Rate Limiting (Campus-NAT Safe)**: Nginx enforces `limit_req_zone $binary_remote_addr` with `limit_req_status 429;` and generous classroom-NAT burst (`burst=40 nodelay`) scoped **strictly** to mutating auth endpoints (`POST /api/v1/auth/register`, `/login`, `/password/*` — explicitly **excluding `GET /api/v1/auth/me`**), forwarding `X-Real-IP`. Backend `POST /api/v1/auth/register` adds a proxy-aware rate-limit check (keying off `X-Real-IP` with `request.client.host` fallback, configurable via `REGISTER_MAX_ATTEMPTS`/`REGISTER_WINDOW_SECONDS`) committed **before** running PBKDF2-600k `hash_password()` so InnoDB row locks are never held across CPU hashing.
  - **Middleware, Logging & Pool**: Add inner ASGI middleware (inside `CORSMiddleware`) for `X-Request-ID` + catch-all `500 INTERNAL_ERROR` `ApiErrorPayload`; add `expose_headers=["X-Request-ID"]` to CORS; wire `settings.log_level` to Python `logging`; add `pool_recycle=1800` alongside existing `pool_pre_ping=True` in `apps/server/app/db/session.py`.
  - **WeChat Compatibility Verification**: PR #20 (`5515cd6`) already eliminated undocumented `PATCH` calls via `POST .../update` partial-update aliases; enforce `scripts/verify-wechat-method-support.mjs` and `scripts/verify-planner-route-aliases.py` in CI so no new `PATCH` call slips in.
  - **Conditional Image Caching (Moderation-Safe)**: On `GET /api/v1/images/{id}`, query metadata first (`defer(ContentImage.data)`), enforce `Approved`/public visibility check, then compare `If-None-Match` against strong `ETag: "img-<image_id>"`. Return `304 Not Modified` (skipping `MEDIUMBLOB` read) with `Cache-Control: private, no-cache` for approved public images so moderation removal takes effect immediately; keep unapproved/private images `Cache-Control: private, no-store`. In `apps/student-app/src/api/community.ts`, cap the in-memory base64 `data:` URL cache (`<= 20` entries and `<= 20 MB` total) and clear it on `clearSession()`.
  - **Worker Hardening (`apps/server/scripts/expire_deadlines.py`)**: Add structured timestamped logging, `threading.Event().wait(timeout)` woken immediately by `SIGTERM`/`SIGINT` (stopping cleanly within Docker's 10 s grace period), and bounded exponential backoff (`max 60s`) on transient DB errors.
- **Nginx & Docker Compose Hardening**:
  - `deploy/nginx.conf`: Enable `gzip on`, immutable `Cache-Control` for `/assets/`, security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`), `X-Real-IP`, and `limit_req_status 429` scoped to mutating auth paths (duplicating `proxy_pass` and `proxy_set_header` inside each auth location block).
  - `deploy/Dockerfile.api` & `docker-compose.yml`: Run container as non-root `appuser` (preserving read/exec permissions on `/app` and `/usr/local/bin/api-entrypoint.sh`); add Python-based `api` `healthcheck` against `/api/v1/health` (`start_period: 30s`, `interval: 10s`, `timeout: 5s`, `retries: 5`); set `worker` `depends_on: api: condition: service_healthy`; pass `PERIOD_TIMES: ${PERIOD_TIMES:-}` and forward `SMTP_*` / `APP_ENV` / `LOG_LEVEL`.
  - `deploy/backup-db.sh`: Repeatable `mysqldump --single-transaction --quick --set-gtid-purged=OFF` using `MYSQL_PWD` env (never CLI `-p`), gzipped with non-empty verification and 7-backup retention pruning.

### 3.6 B6 — Systematic Frontend UI Standardization & Beautification (Student H5 + Admin Web)

- **Design Guardrails**: Follow [Product UI Design System](../../design/product-ui-design-system.md) (`#F5F7FA` canvas, `#FFFFFF` surfaces, `#14213D` primary ink, `#667085` secondary ink, `#2563EB` primary action, `#C9F43D` accent). Keep `>= 44 px` touch targets, `320 / 390 / 430 / 680 px` viewport checks, `mp-weixin` CSS compatibility, reuse `StatePanel` for loading/empty/error states (no bespoke skeletons). Superseded by the glass redesign on `feat/ui-glass-redesign`: the floating layer and card shells use the translucent treatment in `apps/student-app/src/styles/glass.css`, while inputs, timeline rows, tabs, badges, tables, long body text and semantic banners stay opaque. The earlier "ordinary cards bordered without extra shadows" rule no longer applies to card shells.
- **Student H5 Updates (`apps/student-app`)**:
  - Remove legacy duplicate `rpx` CSS blocks across the **6 non-prototype** affected pages (`planner/item.vue`, `planner/occurrence.vue`, `teams/create.vue`, `captain/review.vue`, `teams/recruitment.vue`, `applications/history.vue`) — **do NOT modify `prototype/recruitment-review.vue`**.
  - **Competition Hub (`index/index.vue`)**: Add a `#14213D`-accented hero search banner below the compact white `CsHeader`, pill filter bar, category badges, and deadline countdown chips (`"{N} days left"`, `"Closes today"`, or `"Closed"`).
  - **Competition Detail (`competition/detail.vue`) & Community (`community/post.vue`)**: Top summary banner, consistent bordered post cards with author/timestamp/interaction pills.
  - **Personal Center (`profile/index.vue`) & Planner (`planner/index.vue`)**: Grouped bordered cards for Account Security, My Favorites, My Posts, My Submissions, and Notifications; distinct left-border tokens defined in `uni.scss` for Courses (`#2563EB`), Timed Plans (`#0D9488`), and To-dos (`#D97706`) with `12 px` `k/N` repeat badges.
- **Admin Web Updates (`apps/admin-web`, desktop scope)**:
  - Apply CodeStrike deep-navy (`#14213D`) sidebar + lime (`#C9F43D`) active indicator + bordered white cards on `#F5F7FA` canvas across `App.vue`, `LoginView.vue`, `DashboardView.vue`, `CompetitionsView.vue`, `SkillsView.vue`, and `ModerationView.vue`.
  - Add quick-navigation buttons on `DashboardView.vue` KPI tiles to each moderation queue and `/skills`; add explicit `"Proposed"` and `"Effective"` column headers and skill tag pills in `ModerationView.vue`.

### 3.7 B7 — Full-Stack QA Regression, Live Deployment & Evidence Package

- **Full Regression Suite**: Execute all existing Alpha automated suites (`240+` cases) plus all new Beta unit, MySQL 8.4.7 `pytest` (`TEST_MYSQL_URL` set, non-parallel), live API E2E, OpenAPI DTO (`21` DTOs including `PlannerConfigOut` and `NotificationsReadAllOut`), `mp-weixin` build/compatibility, and `320 / 390 / 430 / 680 px` headless Edge visual checks.
- **Production Release & Demo Readiness**: Update `~/code-strike/.env.deploy` (including 1–12 `PERIOD_TIMES`) and redeploy `http://43.161.221.140` + `http://43.161.221.140:8080`, seed realistic competition/team/community demonstration data, generate a scannable mobile QR code pointing to `http://43.161.221.140`, and archive all verbatim logs, burn-up data, and before/after screenshots under `docs/evidence/assignment6-beta/`.

---

## 4. Detailed Implementation Plan

### 4.1 Work Breakdown, GitHub Issues & Branch Mapping

All Beta work branches from `sprint/beta` (cut from `sprint/alpha` commit `5515cd6`). Commit format remains `<type>(<scope>): <subject> (#<issue>)`. **B5** is executed in two increments (**B5a** on Day 3 alongside B3 to bring CI online mid-sprint, and **B5b** on Day 4 alongside B4 and Deploy v1).

| Task ID | GitHub Issue | Branch Name | Target Day | Scope Summary |
| --- | --- | --- | --- | --- |
| **B1** | [#19](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/19) | `fix/19-planner-config-weeks` | Day 1 (Dec 6) | Build atop PR #20 `/planner/timetable`: expand canonical 1–12 periods in Python & `.env.deploy`, add `occurrenceNumber/Count` (`k/N`), verify UTC+8 week calc & post-save focus, live verify & close `#19` |
| **B2** | [#22](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/22) | `feat/22-account-security-hub` | Day 2 (Dec 7) | Student Change Password (`clearSession` + login), Email Verify, Email-only Forgot Password, My Favorites, My Posts (`Pending/Approved/Rejected/Superseded`), Profile shortcuts, `zh-CN`/`en` i18n, `SMTP_*` compose wiring |
| **B3** | [#23](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/23) | `feat/23-admin-skills-bundle` | Day 3 (Dec 8) | Admin `SkillsView.vue` CRUD + `zh-CN`/`en` i18n, `ModerationView` skill-name lookup, `admin-web` `manualChunks` + lazy `DashboardView` |
| **B5a** | [#25](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/25) | `feat/25-ci-backend-hardening` | Day 3 (Dec 8) | `.github/workflows/ci.yml` (incl. `verify-wechat-method-support.mjs`), `/api/v1/ready` (keeping `/health` DB-free), proxy-aware register rate limit (before PBKDF2), inner `X-Request-ID`/500 middleware, conditional `private, no-cache` image `ETag` + capped client cache, `pool_recycle=1800`, worker `Event.wait` `SIGTERM` & logging |
| **B4** | [#24](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/24) | `feat/24-discovery-notifications-ux` | Day 4 (Dec 9) | Competition `q` search + cached-facet Category/Deadline/Sort filters, hide mock `Resources` tab in API mode, real unread badge (`limit=1`, cleared on logout) + `POST /notifications/read-all`, captain reject reason, safe `?back=1`/`?redirect=` login, Sign-in CTAs, `token-store.ts` memory fallback, `zh-CN`/`en` i18n |
| **B5b** | [#25](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/25) | `feat/25-deploy-nginx-hardening` | Day 4 (Dec 9) | Nginx `gzip`/headers/cache/mutating-auth `limit_req_status 429`, Docker Compose Python `healthcheck` (`start_period: 30s`)/non-root `appuser`/`PERIOD_TIMES: ${PERIOD_TIMES:-}`, safe `backup-db.sh`, `.env.deploy` 1–12 sync & Deploy v1 |
| **B6** | [#26](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/26) | `feat/26-frontend-ui-polish` | Day 5 (Dec 10) | Systematic H5 + Admin Web UI updates per design system (preserving `zh-CN`/`en` toggle), remove duplicate `rpx` CSS from 6 non-prototype files, 320–680 px & `mp-weixin` checks |
| **B7** | [#27](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/27) | `chore/27-beta-qa-deploy-evidence` | Day 5 (Dec 10) | Full MySQL 8.4.7 + E2E QA matrix, final Tencent Cloud deploy, rich demo seed data, H5 QR code, before/after screenshot archive |

### 4.2 Exact File Modification Map (Verified Against Repository)

#### B1 (Issue #19 — Planner Fix)
- **Backend**:
  - `apps/server/app/modules/planner/schemas.py`: Add `PlannerPeriodOut`, `PlannerConfigOut`; add `occurrenceNumber: int = 1`, `occurrenceCount: int = 1` to `ItemOut`.
  - `apps/server/app/modules/planner/service.py`: Add `get_planner_config(settings)` using `timezone(timedelta(hours=8))` (`503 PLANNER_CONFIG_MISSING` if invalid); enrich `list_items`, `get_item`, `create_item`, `update_item` with batched `WHERE recurrence_id IN (...)` rank ordered by `(date, start_time, id)`.
  - `apps/server/app/modules/planner/router.py`: Add `GET /planner/config`.
  - `apps/server/app/core/config.py`, `deploy/env.example`, `docker-compose.yml`: Put canonical 1–12 period default in Python `config.py`, set `PERIOD_TIMES: ${PERIOD_TIMES:-}` in `docker-compose.yml`, document 1–12 JSON in `deploy/env.example`.
  - `apps/server/tests/test_planner_config_and_weeks.py`: Test `/planner/config`, periods 9–12 creation, UTC+8 week calculation, and `occurrenceNumber/occurrenceCount` after single deletion.
- **Contracts & Student App**:
  - `packages/api-contracts/src/api/dto.ts`, `packages/api-contracts/src/adapters/index.ts`: Add `PlannerPeriodDto`, `PlannerConfigDto`; wire `occurrenceNumber/occurrenceCount` into `toPlannerOccurrence`.
  - `apps/student-app/src/api/planner.ts`, `apps/student-app/src/api/client.ts`: Add `getPlannerConfig()` with session cache; add `startPeriod <= endPeriod` & `startWeek >= 1` checks to `buildPlannerPatchPayload`.
  - `apps/student-app/src/pages/planner/course.vue`, `occurrence.vue`, `index.vue`: Compute default `startWeekNumber` & `weekdayIndex` from `options.date` + `semesterStartDate`; show `Period N (HH:MM–HH:MM)` and live resolved date preview; focus first created `actualDate` on return.
  - `scripts/verify-t2-openapi-contracts.mjs`: Add `PlannerConfigOut` (20 DTOs).
  - `apps/student-app/tests/notifications-planner.test.mjs`, `apps/student-app/tests/e2e/notifications-planner-e2e.test.mjs`: Add regression cases for periods 9–12 and current-week visibility.

#### B2 (Account Security & Personal Hub)
- **Contracts & Student App**:
  - `packages/api-contracts/src/api/dto.ts`: Verify/add wire DTOs for `PasswordChangeRequest`, `EmailCodeRequest`, `EmailVerifyRequest`, `PasswordRecoveryRequest`.
  - `apps/student-app/src/api/client.ts`, `apps/student-app/src/api/community.ts`: Expose `changePassword`, `requestEmailCode`, `verifyEmail`, `requestPasswordRecoveryCode`, `recoverPassword`, `listMyFavorites` (`/me/favorites`), and expose existing `myPosts` (`/me/posts`) cleanly (with safe Mock fallbacks).
  - `apps/student-app/src/pages/profile/security.vue` (new), `apps/student-app/src/pages/auth/recover.vue` (new), `apps/student-app/src/pages/profile/activity.vue` (new): Register all 3 in `apps/student-app/src/pages.json`.
  - `apps/student-app/src/pages/profile/index.vue`, `apps/student-app/src/pages/auth/login.vue`: Add entry cards/links for Account Security, My Favorites, My Posts, My Submissions, and Forgot Password (email-only).
  - `apps/student-app/src/api/error-presentation.ts`: Add explicit messages for `503 EMAIL_UNAVAILABLE` and `429`.
  - `docker-compose.yml`: Forward `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS`, `APP_ENV`, `LOG_LEVEL`.
  - Tests: Extend `apps/student-app/tests/e2e/auth-profile-e2e.test.mjs` and `community-e2e.test.mjs`.

#### B3 (Admin Skills Management & Bundle Optimization)
- **Contracts & Admin Web**:
  - `packages/api-contracts/src/api/dto.ts`, `packages/api-contracts/src/api/admin.ts`: Add `SkillCreateRequest` / `SkillUpdateRequest` DTOs matching `POST /skills` and `PATCH /skills/{id}`.
  - `apps/admin-web/src/api/client.ts`, `apps/admin-web/src/api/http-transport.ts`, `apps/admin-web/src/api/mock-transport.ts`: Implement `listSkills`, `createSkill`, `updateSkill`.
  - `apps/admin-web/src/views/SkillsView.vue` (new): Skill catalog CRUD table + create/edit dialog.
  - `apps/admin-web/src/views/ModerationView.vue`: Fetch `listSkills()` on mount and map recruitment `skillIds` to skill names.
  - `apps/admin-web/src/App.vue`, `apps/admin-web/src/router/index.ts`, `apps/admin-web/src/router/navigation.ts`: Add `/skills` route, lazy-load `DashboardView`, remove `PlaceholderView` from active router bundle.
  - `apps/admin-web/vite.config.ts`: Configure `manualChunks` (`element-plus`, `vue-vendor`).
  - Tests: Extend `apps/admin-web/tests/` unit suite and `apps/admin-web/tests/e2e/admin-e2e.test.mjs`.

#### B4 (Competition Discovery, Notifications & UX Fixes)
- **Backend**:
  - `apps/server/app/modules/notifications/router.py`, `service.py`, `schemas.py`: Add `POST /notifications/read-all` (`NotificationsReadAllOut`: `{ updatedCount, unreadCount }`).
  - `apps/server/tests/test_notifications.py`: Add pytest coverage for `read-all` and recipient isolation.
- **Contracts & Student App**:
  - `packages/api-contracts/src/api/notifications.ts`, `dto.ts`: Add `NotificationsReadAllDto`; update `scripts/verify-t2-openapi-contracts.mjs` (21 DTOs).
  - `apps/student-app/src/api/notifications.ts`, `apps/student-app/src/api/client.ts`, `apps/student-app/src/api/session.ts`: Wire `markAllNotificationsRead()`, throttled `limit=1` unread count store, and clear badge store inside `clearSession()`.
  - `apps/student-app/src/components/CsHeader.vue`: In API mode, render numeric badge (`1–99+`) only when signed in and `unreadCount > 0`.
  - `apps/student-app/src/pages/notifications/index.vue`: Add "Mark all as read" button.
  - `apps/student-app/src/pages/index/index.vue`: Pass `query` (`q`) to `listCompetitions`, add cached-facet Category filter, Deadline Status filter, and Sort selector.
  - `apps/student-app/src/pages/competition/detail.vue`: Hide `Resources` tab and remove mock card in API mode; fix `.identity__stats` grid layout.
  - `apps/student-app/src/pages/captain/review.vue`: Add optional rejection reason dialog passed to `decideApplication(..., reason)`.
  - `apps/student-app/src/pages/auth/login.vue`, `pages/teams/index.vue`, `pages/applications/history.vue`, `apps/student-app/src/api/token-store.ts`: Safe `?back=1`/`?redirect=` with `tabBar` handling, Sign-in CTA buttons, and fixed in-memory fallback variable.
  - Tests: Extend unit & live E2E suites for search/filter, `read-all`, badge reset on logout, and rejection reason.

#### B5a (Day 3 — CI & Backend Hardening)
- **CI**:
  - `.github/workflows/ci.yml` (new): `frontend` (Node 22 + pnpm 11.24.0 + WeChat compat audit) + `backend` (Python 3.13 + MySQL 8.4 + `ruff` + `alembic` + `pytest`).
- **Backend**:
  - `apps/server/app/api/v1/routes/health.py`: Keep `GET /health` DB-free (ADR 0001); add `GET /ready` running `SELECT 1` (`503` on failure).
  - `apps/server/app/modules/auth/service.py`, `router.py`, `apps/server/app/core/config.py`: Add proxy-aware rate limit check (`X-Real-IP` with `request.client.host` fallback, committed before `hash_password()`) to `POST /auth/register`.
  - `apps/server/app/main.py`, `apps/server/app/core/exceptions.py`, `apps/server/app/db/session.py`: Add inner ASGI middleware (inside `CORSMiddleware`) for `X-Request-ID` + catch-all 500 JSON handler, add `expose_headers=["X-Request-ID"]`, configure Python logging from `settings.log_level`, add `pool_recycle=1800` (alongside existing `pool_pre_ping=True`).
  - Keep PR #20's `POST .../update` WeChat-compatible partial-update routes enforced via `scripts/verify-wechat-method-support.mjs` in CI (do not rewrite callers to `PUT`).
  - `apps/server/app/modules/content/router.py`, `service.py` + `apps/student-app/src/api/community.ts`: Deferred metadata query (`defer(ContentImage.data)`), `ETag: "img-<id>"` + `304` + `Cache-Control: private, no-cache` for approved public images (`private, no-store` for private); capped base64 cache (`<= 20` entries / `<= 20 MB`) cleared on `clearSession()`.
  - `apps/server/scripts/expire_deadlines.py`: Structured logging, `threading.Event().wait(timeout)` woken by `SIGTERM`/`SIGINT`, bounded backoff (`<= 60s`).

#### B5b (Day 4 — Nginx, Docker & Deploy Hardening)
- **Deploy & Error Mapping**:
  - `deploy/nginx.conf`: Add `gzip`, static `/assets/` immutable caching, security headers, `X-Real-IP`, and `limit_req_zone` (`limit_req_status 429; burst=40 nodelay`) scoped strictly to mutating auth paths (`POST` `/register`, `/login`, `/password/*`, excluding `/auth/me`) with explicit `proxy_pass`/`proxy_set_header`.
  - `deploy/Dockerfile.api`, `docker-compose.yml`: Add non-root `appuser` (preserving perms on `/app` & `api-entrypoint.sh`), Python `api` `healthcheck` against `/api/v1/health` (`start_period: 30s`), `worker` `depends_on: api: condition: service_healthy`, `PERIOD_TIMES: ${PERIOD_TIMES:-}`, and `SMTP_*`/`APP_ENV`/`LOG_LEVEL` forwarding.
  - `deploy/backup-db.sh` (new): `--single-transaction --quick --set-gtid-purged=OFF`, `MYSQL_PWD` env, gzip, non-empty check, 7-backup retention.
  - `apps/admin-web/src/api/error-feedback.ts`: Add HTTP `429` title mapping.

#### B6 & B7 (Frontend UI Updates, QA & Live Release)
- **Student H5 & Admin Web UI**:
  - Remove duplicate `rpx` CSS blocks in the **6 non-prototype** Vue files (`planner/item.vue`, `planner/occurrence.vue`, `teams/create.vue`, `captain/review.vue`, `teams/recruitment.vue`, `applications/history.vue`); refine `apps/student-app/src/uni.scss`, `styles/community.css`, and core views (`index/index.vue`, `competition/detail.vue`, `profile/index.vue`, `planner/index.vue`, `notifications/index.vue`).
  - Refine `apps/admin-web/src/style.css`, `App.vue`, `LoginView.vue`, `DashboardView.vue`, `CompetitionsView.vue`, `SkillsView.vue`, `ModerationView.vue`.
- **Verification & Evidence**:
  - Re-run full verification matrix on local portable MySQL 8.4.7 (`TEST_MYSQL_URL` set, non-parallel) + `verify-t2-openapi-contracts.mjs` + `verify-t9-weixin-build.mjs` + `verify-t9-weixin-compatibility.mjs` + `320/390/430/680 px` headless Edge screenshots + live deployment verification on `http://43.161.221.140` and `http://43.161.221.140:8080`.
  - Archive all logs, charts, and screenshots under `docs/evidence/assignment6-beta/`.

### 4.3 Adjusted 10-Day Schedule (Dec 4 – Dec 13, 2026)

Every single one of the 5 sprint days (Dec 6 – Dec 10) produces distinct, real running UI screenshots for that day's Beta Sprint Blog. **Mandatory per-blog anti-penalty checklist** (applied to all 5 sprint blogs): each post MUST include (1) per-member Individual Progress Table, (2) GitHub Commit & Issue evidence (`-2 pts` if missing), (3) Testing / non-dev work evidence (`-2 pts` if missing), (4) a genuine, non-reused Scrum meeting photo (`0 pts` for the day if reused), (5) PM Report with Burn-up Chart & Scope Changes, and (6) latest running project screenshots/GIFs (`-2 pts` if missing).

| Date | Engineering & Deploy Work | Blog / Survey / Defense Deliverable | Daily Visual Screenshot Proof |
| --- | --- | --- | --- |
| **Dec 4** | Finalize design; cut `sprint/beta` from `sprint/alpha`; open Beta GitHub Issues (link `#19`, create B2–B7) | Publish **#1 Beta Stage Blog Collection**, **#2 Alpha Problem Summary (20 pts)**, **#3 Preparing for Everything (14 pts)**, **#4 Team Coding Standards** | GitHub branch & issue board |
| **Dec 5** | Create `docs/evidence/assignment6-beta/` scaffold; finalize User Usage Survey questionnaire | Verify pre-sprint blogs passed CSDN review & links updated in Collection | Retrospective & Beta plan verified |
| **Dec 6 (Day 1)** | Execute & merge **B1** (Fix `#19`: `/planner/config`, 1–12 periods, week alignment, `k/N` series); close `#19` | Publish **Beta Sprint Blog 1** + Scrum Photo #1 + Burn-up Day 1 | Student H5 Planner: 1–12 periods with clock times, resolved week/date preview, newly saved course visible in current week |
| **Dec 7 (Day 2)** | Execute & merge **B2** (Account Security: Change Password, Email Verify, Email-only Forgot Password; My Favorites, My Posts, Submissions hub) | Publish **Beta Sprint Blog 2** + Scrum Photo #2 + Burn-up Day 2 | Student H5 Profile Security screen, Forgot Password screen, My Favorites & My Posts tabs |
| **Dec 8 (Day 3)** | Execute & merge **B3** (Admin `SkillsView` CRUD, Moderation skill-name mapping, Vite chunk splitting) + **B5a** (GitHub Actions CI, `/ready`, proxy-aware register guard, inner `X-Request-ID`/500 middleware, `PUT` aliases, conditional `ETag` image cache, worker logging/`Event.wait`) | Publish **Beta Sprint Blog 3** + Scrum Photo #3 + Burn-up Day 3 | Admin Web Skills CRUD table/modal, Moderation queue showing real skill tag chips instead of UUIDs, Vite build chunk metrics & green GitHub Actions CI run |
| **Dec 9 (Day 4)** | Execute & merge **B4** (Competition `q` search & cached-facet filters, hide mock `Resources` tab, real unread badge + `read-all`, captain reject reason, safe login redirect) + **B5b** (Nginx/Docker hardening, Python `api` healthcheck, safe `backup-db.sh`); **Sync server `.env.deploy` `PERIOD_TIMES` (1–12) & Deploy v1 to `43.161.221.140`** | Publish **Beta Sprint Blog 4** + Scrum Photo #4 + Burn-up Day 4; **Distribute live H5 URL & QR code to collect real User Usage Survey responses (Dec 9–11)** | Live `http://43.161.221.140` Student H5 filtered competition list, real unread numeric notification badge + mark-all-read, captain rejection reason dialog, DevTools gzip/ETag/`/ready` verification |
| **Dec 10 (Day 5)** | Execute & merge **B6** (H5 + Admin Web UI updates & 320–680 px check) + **B7** (full MySQL 8.4.7 QA regression, **Final deploy to `43.161.221.140`**, rich demo data & mobile QR code) | Publish **Beta Sprint Blog 5** + Scrum Photo #5 + Burn-up Day 5 (100%) | Side-by-side before/after UI screenshots across Student H5 (390 px) & Admin Web (desktop) + live QR code |
| **Dec 11** | Code freeze (blocking bugfixes only); analyze real user survey responses | Publish **#6 User Usage Survey Report (10 pts)**; draft **#7 Beta Sprint Summary** & **#9 Defense PPT** | Survey charts & user feedback synthesis |
| **Dec 12** | Record backup demo video (network fallback for classroom); verify demo accounts on `43.161.221.140` | Publish **#7 Beta Sprint Summary (28 pts)**; update **#1 Blog Collection** with all final URLs; finalize **Defense PPT** & rehearse | Complete live feature demo deck |
| **Dec 13 (Buffer)** | Verify all Beta GitHub Issues closed and CI green | Confirm all CSDN posts pass review, verify class group forms (avoid -50% penalty), submit final assignment before **23:59** | Final checklist sign-off |

### 4.4 Verification & Acceptance Criteria

1. **Issue #19 Closure**: Selecting periods `9–12` succeeds (`201 Created`) locally and on `http://43.161.221.140` (after updating `~/code-strike/.env.deploy` `PERIOD_TIMES` to `1–12`), and opening Add Course from today's date in Planner defaults to the real current UTC+8 teaching week and immediately displays the created course upon return.
2. **SRS Closure**: Student can change password (revoking session and redirecting to login), view email binding/email-only recovery UI (with explicit `503 EMAIL_UNAVAILABLE` handling when SMTP is unset), and browse My Favorites & My Posts; Admin can create/rename skill tags in `SkillsView` and see human-readable skill names in `ModerationView`.
3. **Zero Regressions**: All existing Alpha automated suites (`240+` tests, including `test_health.py`, plus new Beta tests) pass on real MySQL 8.4.7 with **0 failures, 0 skips**; `pnpm type-check`, `pnpm build:student:h5`, `pnpm build:student:mp-weixin`, `pnpm build:admin`, and `ruff check` all pass cleanly (and pass in GitHub Actions CI); `verify-t9-weixin-compatibility.mjs` reports **0** undocumented `PATCH` calls; `admin-web` emits no `> 500 kB` chunk warnings; Assignment 4 prototype files remain untouched.
4. **Live Server Verification**: `http://43.161.221.140` and `http://43.161.221.140:8080` serve updated Beta builds with HTTP `200` on both `/api/v1/health` (liveness) and `/api/v1/ready` (DB-verified), gzip & conditional `private, no-cache` `ETag` active, and all 9 course deliverables traceable via `docs/evidence/assignment6-beta/`.

### 4.5 Teammate Handoff & Local Environment Quick-Start (Windows)

Teammates picking up any task B1–B7 from this document can bootstrap and run the full verification stack locally with these exact commands from the repo root (`code-strike-main`):

```powershell
# 1. Put portable pnpm on PATH (pnpm is not globally installed)
$env:PATH = "$PWD\apps\server\.tools;$env:PATH"

# 2. Start portable MySQL 8.4.7 on 127.0.0.1:33084 (root, empty password, max-connections=30)
# IMPORTANT: Never run two heavy MySQL test suites in parallel against this local instance.
.\apps\server\.tools\start-mysql.ps1

# 3. Run full real MySQL 8.4.7 backend pytest (0 skips required)
$env:TEST_MYSQL_URL = 'mysql+pymysql://root@127.0.0.1:33084/codestrike_test?charset=utf8mb4'
$env:PYTHONPATH = "$PWD\apps\server\.test-venv\Lib\site-packages;$PWD\apps\server"
.\apps\server\.tools\python313\python.exe -m pytest apps/server/tests -v -rs -rP

# 4. Run backend lint (line-length = 100)
.\apps\server\.tools\python313\python.exe -m ruff check apps/server

# 5. Run workspace type-check, unit tests, and production builds
pnpm type-check
pnpm --filter @codestrike/student-app test:mock
pnpm --filter @codestrike/admin-web test
pnpm build

# 6. Run OpenAPI contract & mp-weixin audits
node scripts/verify-t2-openapi-contracts.mjs
node scripts/verify-t9-weixin-build.mjs
node scripts/verify-t9-weixin-compatibility.mjs

# 7. Non-interactive git push (prevents Windows credential hang)
$env:GIT_TERMINAL_PROMPT = '0'
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin <branch>
```

**Tencent Cloud Production Redeploy Runbook (`43.161.221.140`)**:
```bash
# On Tencent Cloud server:
cd ~/code-strike
bash deploy/backup-db.sh
# Ensure PERIOD_TIMES in .env.deploy includes periods "1" through "12"
git checkout sprint/beta && git pull
docker compose --env-file .env.deploy up -d --build
docker compose ps
curl -fsS http://127.0.0.1/api/v1/health && curl -fsS http://127.0.0.1/api/v1/ready
```
