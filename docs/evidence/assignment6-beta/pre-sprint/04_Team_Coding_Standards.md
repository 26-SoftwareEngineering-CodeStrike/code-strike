# CodeStrike Beta Sprint: Team Coding Standards

| Item | Content |
| --- | --- |
| Course | [EE308FZ Software Engineering Class Community](https://bbs.csdn.net/forums/2601_MU_SE_FZU) |
| Assignment Requirements | [Teamwork — Beta Sprint](https://bbs.csdn.net/topics/620628430) |
| Team Name | CodeStrike (Group 5) |
| Project Name | Campus Competition & Activity Community (竞伴校园) |
| Assignment Goal | Establish and enforce Team CodeStrike's upgraded Beta Sprint coding, UI design, API contract, Git, CI/CD, and verification standards across our `pnpm` + FastAPI/MySQL 8.4 monorepo. |
| Project Leader | Zhaoyan Wang (832402220) |
| GitHub Organization | [26-SoftwareEngineering-CodeStrike](https://github.com/26-SoftwareEngineering-CodeStrike) |
| Code Repository | [code-strike](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike) (Beta Sprint branch: `sprint/beta`) |
| Related Blogs | [Beta Stage Blog Collection](<Insert Beta Collection CSDN URL>), [Alpha Code Standards (v1)](https://bbs.csdn.net/topics/620614150), [Preparing for Everything](https://bbs.csdn.net/topics/620632152) |

---

## Table of Contents

1. [Evolution from Alpha to Beta Standards](#1-evolution-from-alpha-to-beta-standards)
2. [Core Engineering Principles](#2-core-engineering-principles)
3. [Repository Formatting & Editor Rules](#3-repository-formatting--editor-rules)
4. [Frontend & UI Design-System Standards (Vue 3 / TypeScript / uni-app / Element Plus)](#4-frontend--ui-design-system-standards-vue-3--typescript--uni-app--element-plus)
5. [Backend & Database Standards (Python 3.13 / FastAPI / SQLAlchemy 2 / MySQL 8.4)](#5-backend--database-standards-python-313--fastapi--sqlalchemy-2--mysql-84)
6. [API Contract, Compatibility & Security Standards](#6-api-contract-compatibility--security-standards)
7. [Git Workflow, CI Quality Gates & Deployment Hygiene](#7-git-workflow-ci-quality-gates--deployment-hygiene)
8. [Testing, Evidence & Sprint Blog Compliance Rules](#8-testing-evidence--sprint-blog-compliance-rules)

---

## 1. Evolution from Alpha to Beta Standards

Our Alpha Sprint coding standards ([v1 published Nov 21](https://bbs.csdn.net/topics/620614150)) kept 9 tasks cleanly integrated with 0 TypeScript errors and 240/240 passing tests. Based on our post-Alpha retrospective, this **Beta Edition (v2)** preserves all proven Alpha conventions and adds **five mandatory upgrades**:

1. **Automated CI Enforcement**: Every PR to `sprint/beta` is gated by `.github/workflows/ci.yml` instead of relying on manual local runs alone.
2. **Strict UI Design-System & CSS Hygiene**: Eliminates duplicate legacy `rpx` blocks, mandates compliance with `docs/design/product-ui-design-system.md`, and enforces `< 500 kB` chunk budgets in `apps/admin-web`.
3. **Production Observability & Error Uniformity**: Standardizes `X-Request-ID` tracing, catch-all `500 INTERNAL_ERROR` `ApiErrorPayload` responses, explicit HTTP `429`/`503` frontend mapping, and structured worker logging.
4. **WeChat `PUT` Compatibility Discipline**: Eliminates undocumented `PATCH` calls from `apps/student-app` by pairing FastAPI `PUT` aliases with `student-app` client calls.
5. **Environment & Runbook Parity**: Enforces explicit sync checks between `deploy/env.example`, `docker-compose.yml`, and server `.env.deploy` so configuration drift like Issue #19 (`PERIOD_TIMES`) cannot recur.

---

## 2. Core Engineering Principles

| Engineering Area | CodeStrike Beta Monorepo Standard |
| --- | --- |
| **Naming & Semantics** | Prohibit leading/trailing `_` or `$` in public identifiers and prohibit pinyin-English mixing. Use clear English names across `packages/api-contracts`, Vue components, and Python modules: `PascalCase` for classes/Pydantic schemas/SQLAlchemy models/Vue components, `snake_case` for Python functions/variables/DB columns, `camelCase` for JSON API fields and TypeScript variables, `UPPER_SNAKE_CASE` for constants and env vars. |
| **Exceptions & Transactions** | Never swallow exceptions silently, expose raw stack traces to clients, or `return` inside `finally`. FastAPI `service.py` owns explicit `with session.begin():` transaction boundaries with rollback on error (see ADR 0001). Every API error returns structured `{ code, message, details?, requestId? }`, and both frontends surface clear `StatePanel` / Element Plus feedback. |
| **Database & Query Safety** | Use MySQL 8.4 `InnoDB` + `utf8mb4`, lowercase `snake_case` tables/columns, explicit primary keys and foreign keys, parameterized SQLAlchemy 2 queries (zero SQL string concatenation), and versioned Alembic migrations (`alembic upgrade head`). Avoid `> 3`-table joins and unbounded `LIMIT` scans. |
| **Security & Privacy** | Never store plaintext secrets or commit `.env` / `.env.deploy`. Hash passwords with salted PBKDF2-HMAC-SHA256 (600,000 iterations) and store bearer tokens as SHA-256 digests. Enforce role, ownership, and captain/member privacy checks server-side on every request—never rely on UI hiding alone. |
| **Function Size & Boundaries** | Keep functions focused on a single responsibility (target `<= 50` lines, cyclomatic complexity `<= 10`). Keep FastAPI `router.py` handlers and Vue `.vue` pages thin; place business rules in `service.py` and wire mapping in `src/api/` + `packages/api-contracts`. |
| **Comments & Cleanliness** | Use spaces only (no Tabs), delete dead commented-out code, and write comments explaining *why* an invariant exists rather than restating *what* the syntax does. |

---

## 3. Repository Formatting & Editor Rules

Enforced consistently across all editors via root `.editorconfig` and `apps/server/pyproject.toml`:

- **Encoding & Line Endings**: `charset = utf-8`, `end_of_line = lf`, `insert_final_newline = true`.
- **Indentation**:
  - `2 spaces` for TypeScript (`.ts`), JavaScript (`.js`/`.mjs`), Vue (`.vue`), JSON, YAML, HTML, and CSS/SCSS.
  - `4 spaces` for all Python files (`*.py`).
- **Line Width & Trailing Whitespace**:
  - Python: `ruff` enforces `target-version = "py313"` and `line-length = 100`.
  - `trim_trailing_whitespace = true` for all code files (`false` for `*.md`).

---

## 4. Frontend & UI Design-System Standards (Vue 3 / TypeScript / uni-app / Element Plus)

1. **Shared Contract Single Source of Truth (`@codestrike/contracts`)**:
   - All shared wire DTOs, enums, and view-model adapters MUST live in `packages/api-contracts` (`@codestrike/contracts`), never duplicated locally in `apps/student-app` or `apps/admin-web`.
   - Zero TypeScript errors are permitted before commit or PR: `pnpm type-check` (`vue-tsc --noEmit` for `student-app`, `vue-tsc -b` for `admin-web` and `contracts`) must exit `0`.
2. **Component & View Structure**:
   - Use `<script setup lang="ts">` with explicit `defineProps<...>()` and `defineEmits<...>()` types; avoid `any`.
   - Reusable student primitives live in `apps/student-app/src/components/` (`CsHeader.vue`, `CsBottomNav.vue`, `CompetitionCard.vue`, `RecruitmentCard.vue`, `StatePanel.vue`, `StatusBadge.vue`, `CommunityImage.vue`).
   - Page files under `apps/student-app/src/pages/` and `apps/admin-web/src/views/` delegate network/transport calls to `src/api/` rather than issuing raw `fetch` or `uni.request` calls inline.
3. **Dual-Mode & Protected Baseline Invariants**:
   - Preserve the `Transport` abstraction (`MockTransport` vs. `HttpTransport` controlled by `VITE_USE_MOCK`). Never render hardcoded mock cards or demo artifacts when `VITE_USE_MOCK=false`.
   - **Never modify** Assignment 4 prototype artifacts or break the 764 Mock/HTML responsive assertions (`verify-h5-wave4.mjs`, `verify-h5-design-d1.mjs`, `verify-h5-design-d2.mjs`, `verify-html-wave4.mjs`).
4. **Cross-Platform (`H5` + `mp-weixin`) & Bundle Standards**:
   - Do not reference browser-only globals (`window`, `document`) directly inside shared `student-app` views/components; use `uni.*` wrappers or isolated platform guards so `pnpm build:student:mp-weixin` stays green and within the `2048 KiB` main package budget.
   - Use `apps/admin-web/vite.config.ts` `manualChunks` and lazy route imports so no production JS chunk triggers Vite's `> 500 kB` warning.
5. **Beta UI Design-System & CSS Discipline (`docs/design/product-ui-design-system.md`)**:
   - Use centralized tokens (`apps/student-app/src/uni.scss` and `apps/admin-web/src/style.css`): `#F5F7FA` canvas, `#FFFFFF` card surfaces, `#14213D` primary ink/brand navy, `#667085` secondary ink, `#2563EB` primary actions, `#C9F43D` brand accent.
   - Maintain `>= 44 CSS px` interactive touch targets, clear non-color status labels, and clean rendering across `320 / 390 / 430 / 680 px` H5 review viewports.
   - Remove redundant legacy `rpx` CSS blocks when superseded by standardized `px` rules so styles remain single-source and maintainable.

---

## 5. Backend & Database Standards (Python 3.13 / FastAPI / SQLAlchemy 2 / MySQL 8.4)

1. **Linting & Typing**:
   - Run `ruff check apps/server` before every commit (`line-length = 100`, `target-version = "py313"`).
   - Provide complete Python 3.13 type annotations on all FastAPI routers, Pydantic schemas, service functions, and helper utilities.
2. **Modular Monolith Layering (`apps/server/app/modules/<domain>/`)**:
   - Each domain (`auth`, `profiles`, `skills`, `competitions`, `teams`, `content`, `moderation`, `notifications`, `planner`) cleanly separates `router.py` (HTTP routing, OpenAPI models, dependency injection), `schemas.py` (Pydantic v2 validation with strict bounds), `models.py` (ORM models/enums), and `service.py` (transactional business rules).
3. **Database, Migrations & Connection Health**:
   - Every schema change requires a versioned Alembic migration verified by `alembic upgrade head`.
   - Normalize backend audit/deadline timestamps without offsets to **UTC**; preserve local wall-clock times for planner schedules and anchor teaching-week calculation consistently to `Asia/Shanghai` relative to `SEMESTER_START_DATE`.
   - Configure SQLAlchemy connection pooling with `pool_pre_ping=True` and `pool_recycle=1800` for multi-worker MySQL stability.
4. **Background Worker Standards (`apps/server/scripts/expire_deadlines.py`)**:
   - Configure structured timestamped logging from `LOG_LEVEL`, handle `SIGTERM`/`SIGINT` cleanly, wait for database/schema readiness on startup, and apply bounded exponential backoff on transient failures.

---

## 6. API Contract, Compatibility & Security Standards

- **Versioning & Authentication**: All endpoints live under `/api/v1`. Protected routes require `Authorization: Bearer <accessToken>` validated via SHA-256 token digests on every request.
- **Structured Errors & Request Tracing**:
  - Every error (including unhandled `500 INTERNAL_ERROR` via catch-all exception handling) returns `ApiErrorPayload` (`{ code, message, details?, requestId? }`) with an `X-Request-ID` response header and accurate HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `503`).
  - Never fake success when an external service (such as SMTP) is unconfigured—return `503 EMAIL_UNAVAILABLE` and surface an explicit user-facing notice on the frontend.
- **WeChat `PUT` Compatibility**: Student mutation endpoints expose `PUT` aliases alongside existing `PATCH` routes; `apps/student-app` uses `PUT` so `scripts/verify-t9-weixin-compatibility.mjs` reports `0` undocumented `PATCH` calls.
- **Rate Limiting & Image Caching**:
  - Protect PBKDF2-intensive auth routes (`/api/v1/auth/register`, `/login`, `/password/*`) with proxy-aware rate limiting (Nginx `limit_req_zone $binary_remote_addr` forwarding `X-Real-IP`, plus backend register guard keying off `X-Real-IP` with local fallback).
  - Enforce post image limits: PNG/JPEG only, max `9` images per post, max `5 MiB` per image. Approved public images support `ETag` / `304 Not Modified` caching; unapproved, pending, or removed private images MUST return `Cache-Control: private, no-store`.

---

## 7. Git Workflow, CI Quality Gates & Deployment Hygiene

1. **Branching Strategy**:
   - `main`: Protected stable baseline (**never push or modify during sprint execution**).
   - `sprint/alpha`: Frozen Alpha Sprint baseline (`823fc26`).
   - `sprint/beta`: Active Beta Sprint integration branch (branched from `sprint/alpha`).
   - Task branches: `feat/<issue-id>-<short-slug>`, `fix/<issue-id>-<short-slug>`, or `chore/<issue-id>-<short-slug>` merged into `sprint/beta` via Pull Request after CI + peer review.
2. **Conventional Commit Format**:
   - Required format: `<type>(<scope>): <subject> (#<issue>)`
   - Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`.
   - Every sprint development commit MUST reference its GitHub Issue number (e.g., `fix(planner): expose server timetable config and align teaching weeks (#19)`).
3. **Automated CI Quality Gates (`.github/workflows/ci.yml`)**:
   - Every Push and Pull Request to `sprint/beta` must pass:
     1. `pnpm type-check`
     2. Student & Admin unit tests (`pnpm --filter @codestrike/student-app test:mock`, `pnpm --filter @codestrike/admin-web test`)
     3. Full workspace production builds (`pnpm build:student:h5`, `pnpm build:student:mp-weixin`, `pnpm build:admin`)
     4. `ruff check apps/server`
     5. `alembic upgrade head` and `pytest` against a real MySQL 8.4 container (`0` failed, `0` skipped)
4. **Secret & Deployment Hygiene**:
   - Never commit `.env`, `.env.deploy`, `.venv/`, `.test-venv/`, `node_modules/`, `dist/`, `*.log`, or raw SQL dumps.
   - Always update `deploy/env.example` whenever adding/changing environment variables, and verify server `~/code-strike/.env.deploy` parity (e.g., 1–12 `PERIOD_TIMES`) before running `docker compose --env-file .env.deploy up -d --build`.
   - Run `deploy/backup-db.sh` before production schema/data updates; run API containers as non-root `appuser` with Python healthchecks verified.

---

## 8. Testing, Evidence & Sprint Blog Compliance Rules

1. **Honest Verification Discipline**:
   - Never claim SQLite test passes as MySQL 8.4 proof. Local backend verification MUST set `TEST_MYSQL_URL='mysql+pymysql://root@127.0.0.1:33084/codestrike_test?charset=utf8mb4'` against portable MySQL 8.4.7 (executed non-parallel to respect `max-connections=30`).
   - Archive verbatim logs, OpenAPI contract checks, screenshots, and `burnup-data.csv` files under `docs/evidence/assignment6-beta/`.
2. **Daily Beta Sprint Blog Standards (Anti-Penalty Checklist)**:
   - Publish all 5 Beta Sprint Blogs on **5 distinct calendar days** (Dec 6 – Dec 10, 2026).
   - Every Sprint Blog MUST include:
     1. Per-member Individual Progress Table (Student ID, completed tasks, time spent, estimated remaining, difficulties, planned tasks);
     2. Verified GitHub Commit links/screenshots & Issue records;
     3. Concrete testing or non-development work outputs;
     4. A genuine, unstaged, **non-reused** Scrum meeting photo for that day;
     5. PM Report with accurate workload totals, Burn-up Chart, and Scope Changes;
     6. Latest live running project screenshots/GIFs demonstrating that day's completed changes.
   - Never edit published assignment blogs after the **Dec 13, 2026, 23:59** deadline.
