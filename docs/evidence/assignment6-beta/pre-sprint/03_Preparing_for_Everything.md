# CodeStrike Beta Sprint: Preparing for Everything

| Item | Content |
| --- | --- |
| Course | [EE308FZ Software Engineering Class Community](https://bbs.csdn.net/forums/2601_MU_SE_FZU) |
| Assignment Requirements | [Teamwork — Beta Sprint](https://bbs.csdn.net/topics/620628430) |
| Team Name | CodeStrike (Group 5) |
| Project Name | Campus Competition & Activity Community (竞伴校园) |
| Assignment Goal | Define our complete pre-sprint preparation across **assumptions, goals, plans, design, implementation, testing, release, and team division of labor** before Beta Sprint coding begins. |
| Project Leader | Zhaoyan Wang (832402220) |
| GitHub Organization | [26-SoftwareEngineering-CodeStrike](https://github.com/26-SoftwareEngineering-CodeStrike) |
| Code Repository | [code-strike](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike) (Beta Sprint branch: `sprint/beta`) |
| Live Deployment | Student H5: `http://43.161.221.140` \| Admin Web: `http://43.161.221.140:8080` |
| Related Blogs | [Beta Stage Blog Collection](<Insert Beta Collection CSDN URL>), [Alpha Stage Problem Summary](https://bbs.csdn.net/topics/620632150), [Team Coding Standards](https://bbs.csdn.net/topics/620633411) |

---

## Table of Contents

1. [Assumptions & Product Boundaries](#1-assumptions--product-boundaries)
2. [Beta Sprint Goals: Improvements vs. New Features](#2-beta-sprint-goals-improvements-vs-new-features)
3. [System Architecture & Module Design (B1–B7)](#3-system-architecture--module-design-b1b7)
4. [Implementation Plan, GitHub Issues & 10-Day Schedule](#4-implementation-plan-github-issues--10-day-schedule)
5. [Team Collaboration & 13-Member Division of Labor](#5-team-collaboration--13-member-division-of-labor)
6. [Testing, CI Automation & User Survey Strategy](#6-testing-ci-automation--user-survey-strategy)
7. [Release Runbook, Defense Preparation & Risk Mitigation](#7-release-runbook-defense-preparation--risk-mitigation)

---

## 1. Assumptions & Product Boundaries

Before writing a single line of Beta code on `sprint/beta` (cut from `sprint/alpha` commit `823fc26`), the team documented six explicit working assumptions so every engineering and schedule decision stays grounded in reality:

1. **Primary User & Access Assumption**: Our target audience is first- to third-year Fuzhou University students who need a zero-install way to browse campus competitions, form teams, exchange experience, and manage personal schedules. Because our Tencent Cloud Lighthouse server (`43.161.221.140`) is already live, **public mobile/desktop H5 (`http://43.161.221.140`, paired with a scannable QR code) and Admin Web (`http://43.161.221.140:8080`)** serve as our primary runnable Beta entrypoints.
2. **WeChat Mini Program & Domain Assumption (Explicit Non-Goal for Store Publication)**: Individual-entity community Mini Programs face lengthy review restrictions, and we do not hold an ICP-filed HTTPS domain. Therefore, we do **not** block Beta delivery on WeChat App Store review. However, we continue compiling and verifying `pnpm build:student:mp-weixin` and add backend `PUT` compatibility aliases so zero undocumented `PATCH` calls remain.
3. **Storage & Email Infrastructure Assumption**: Post images remain stored in MySQL 8.4 `MEDIUMBLOB` (avoiding external COS/OSS account dependencies during a 5-day sprint), accelerated via `ETag` / `Cache-Control` caching for approved public images and bounded client caching. Email verification and password recovery endpoints forward `SMTP_*` environment variables via Docker Compose; when SMTP is unconfigured, the frontend surfaces an explicit `503 EMAIL_UNAVAILABLE` notice rather than failing silently.
4. **Baseline Protection Assumption**: The `main` branch and all Assignment 4 prototype source/evidence files remain untouched. `apps/student-app` continues supporting dual-mode switching (`VITE_USE_MOCK=true` and `VITE_USE_MOCK=false`) so all 764 Assignment 4 Mock/HTML responsive assertions remain passing.
5. **Grading Alignment Assumption**: Because `Final Score = Defense Score × 60% + Blog Score × 40%`, every Beta feature must be demonstrably runnable on our live server during classroom defense, and every sprint day (Dec 6 – Dec 10) must produce real, distinct running UI screenshots, GitHub commit/Issue links, test results, burn-up data, and unique daily Scrum photos.
6. **SRS Scope Discipline**: Beta stays strictly faithful to SRS invariants—no WebSocket chat, no automatic generation of planner items from team membership (FR-19), no user banning, and no out-of-scope admin analytics (FR-15).

---

## 2. Beta Sprint Goals: Improvements vs. New Features

Building directly on our [Alpha Stage Problem Summary](https://bbs.csdn.net/topics/620632150), our Beta Sprint (active execution **Dec 4 – Dec 13, 2026**, deadline **Dec 13, 23:59**) sets four overarching goals:

1. **Resolve Issue #19 completely** so the personal planner schedules courses accurately against server-configured teaching weeks and periods `1–12`.
2. **Close mandatory SRS frontend gaps** (FR-01 account security UI, student Favorites/Posts/Submissions personal hub, FR-03/FR-15 admin skill catalog CRUD, readable moderation skill tags).
3. **Elevate live-demo usability and visual quality** across both Student H5 and Admin Web (competition search/filters, accurate unread notification badge + mark-all-read, captain rejection reasons, removal of live mock remnants, and systematic UI beautification).
4. **Upgrade engineering processes and production reliability** via GitHub Actions CI, Docker/Nginx/FastAPI hardening, live redeployment to `43.161.221.140`, a real student User Usage Survey, and on-time delivery of all 9 course artifacts.

### Improvements to Existing Features vs. New Beta Capabilities

| Category | Work Items | Expected User & Engineering Value |
| --- | --- | --- |
| **Improvements to Existing Features** | • **Planner Timetable & Week Alignment (B1 / #19)**: Server-authoritative 1–12 periods with wall-clock times, auto-calculated current teaching week, post-save focus, and true `k/N` recurrence series badges.<br>• **Moderation & Bundle Optimization (B3)**: Resolve raw `skillIds` UUIDs into readable skill tag chips in `ModerationView.vue`; split `admin-web` vendor chunks below 500 kB.<br>• **Discovery, Notifications & Auth Fixes (B4)**: Wire server `q` search, remove fake mock card on `competition/detail.vue`, fix permanently lit notification dot, respect `?back=1` login redirects, add unauthenticated Sign-in CTAs, fix `token-store.ts` memory fallback.<br>• **Systematic UI Beautification (B6)**: Remove legacy duplicate `rpx` CSS across 7 pages; unify H5 and Admin Web styling with `product-ui-design-system.md`. | Eliminates live production defects, removes mock leftovers before classroom defense, cuts Admin Web initial bundle bloat, and makes mobile/desktop screens look like a cohesive product. |
| **New Beta Features & Tools** | • **Student Account Security Screens (B2)**: Change Password, Email Binding & Verification, and Forgot Password recovery flows (`security.vue`, `recover.vue`).<br>• **Personal Asset Hub (B2)**: Dedicated **My Favorites**, **My Posts**, and **My Competition Submissions** hub (`activity.vue`) accessible from Profile.<br>• **Admin Skill Catalog Management (B3)**: New `/skills` page (`SkillsView.vue`) supporting full tag listing, creation, and safe renaming (AC-08).<br>• **Competition Filters, Sorting, Mark-All-Read & Captain Reject Reasons (B4)**: Category & deadline-status filter chips, sorting, `POST /api/v1/notifications/read-all`, numeric unread badge (`1–99+`), and optional captain rejection reason dialog.<br>• **GitHub Actions CI & Production Ops Tooling (B5a/B5b)**: Automated `.github/workflows/ci.yml` (Node 22 + Python 3.13 + MySQL 8.4), DB-probing `/health`, `X-Request-ID` tracing, `PUT` compatibility aliases, approved-image `ETag` caching, Nginx `gzip`/headers/`limit_req`, Python container healthcheck, non-root `appuser`, and `deploy/backup-db.sh`. | Closes all remaining mandatory SRS frontend features, introduces automated CI quality gates for every PR, and turns the live server into a resilient classroom-demo environment. |

---

## 3. System Architecture & Module Design (B1–B7)

### 3.1 Runtime Topology & Cross-Cutting Rules
- **Live Stack (`43.161.221.140`)**: Nginx (`code-strike-web-1`) serves static Student H5 on port `80` and Admin Web on port `8080`, reverse-proxying `/api/` to FastAPI (`code-strike-api-1`, `UVICORN_WORKERS=2`), backed by MySQL 8.4 (`code-strike-db-1`, `InnoDB`, `utf8mb4`, `READ-COMMITTED`) and the deadline-expiration worker (`code-strike-worker-1`).
- **Contract-First Discipline**: All shared DTOs live in `packages/api-contracts` and are verified automatically against live OpenAPI 3.1.0 via `scripts/verify-t2-openapi-contracts.mjs` (expanded from 19 to 20 DTOs).
- **WeChat & Error Compatibility**: Backend routers expose `PUT` aliases alongside `PATCH` routes for student mutation endpoints, and all unhandled backend errors emit structured `ApiErrorPayload` JSON with `X-Request-ID`; both frontends map HTTP `429` and `503 EMAIL_UNAVAILABLE` explicitly.

### 3.2 Module Design Summary (B1–B7)

- **B1 — Planner Config, Teaching-Week Alignment & Recurrence Metadata (`#19`)**:
  - Add `GET /api/v1/planner/config` returning `semesterStartDate`, `currentTeachingWeek`, and ordered `periods` (`1–12` with wall-clock times).
  - Expand `PERIOD_TIMES` to 1–12 in backend defaults, `deploy/env.example`, `docker-compose.yml` fallback, **and live server `~/code-strike/.env.deploy`**.
  - Update `course.vue` / `occurrence.vue` to compute default `startWeekNumber` & `weekdayIndex` from `?date=YYYY-MM-DD`, preview resolved calendar dates live, validate period order & week bounds on both create and edit, focus the newly created `actualDate` on save, and display true `occurrenceNumber / occurrenceCount` (`k/N`).
- **B2 — Student Account Security (FR-01) & Personal Asset Hub**:
  - Add `pages/profile/security.vue` (Change Password + Email Binding/Verification with 60 s cooldown), `pages/auth/recover.vue` (Forgot Password), and `pages/profile/activity.vue` (My Favorites via `GET /api/v1/me/favorites` + My Posts via `GET /api/v1/me/posts` + shortcut to Competition Submissions).
  - Forward `SMTP_*`, `APP_ENV`, and `LOG_LEVEL` in `docker-compose.yml` with explicit `503 EMAIL_UNAVAILABLE` guidance when SMTP is unset.
- **B3 — Admin Skill Catalog Management (FR-03 / FR-15) & Bundle Optimization**:
  - Add `apps/admin-web/src/views/SkillsView.vue` (`/skills`) wired to `GET/POST /skills` and `PATCH /skills/{id}` (preserving references per AC-08).
  - Resolve `skillIds` UUIDs to human-readable skill tags inside `ModerationView.vue`.
  - Add lazy route imports and Vite `manualChunks` (`element-plus`, `vue`/`vue-router`) to eliminate `> 500 kB` bundle warnings.
- **B4 — Competition Discovery, Unread Notification Accuracy & UX Fixes**:
  - Pass debounced `q` to `GET /api/v1/competitions` and add Category chips, Deadline Status filters, and sorting on `pages/index/index.vue`.
  - Remove the hardcoded mock resource card in API mode on `pages/competition/detail.vue` and fix the stats grid layout.
  - Add `POST /api/v1/notifications/read-all`; upgrade `CsHeader.vue` to show a real numeric badge (`1–99+`) only when logged in with `unreadCount > 0`, refreshed on `onShow`.
  - Add optional rejection reason input in `captain/review.vue`, honor `?back=1` / safe internal redirects in `login.vue`, add Sign-in CTA buttons to unauthenticated `teams` / `applications` views, and fix `token-store.ts` memory fallback.
- **B5a & B5b — CI Pipeline & Production Hardening (Split Across Days 3–4)**:
  - **B5a (Day 3 — CI & Backend)**: `.github/workflows/ci.yml` (`frontend` + `backend` with MySQL 8.4 service container), DB-probing `/api/v1/health`, proxy-aware register rate limiting (`X-Real-IP` with local fallback), `X-Request-ID` + catch-all 500 JSON handler, `PUT` route aliases, approved-image `ETag` caching + bounded client cache, and worker structured logging/`SIGTERM`/readiness backoff.
  - **B5b (Day 4 — Nginx, Docker & Deploy v1)**: `deploy/nginx.conf` (`gzip`, immutable `/assets/` cache, security headers, `X-Real-IP`, `limit_req_zone` on `/api/v1/auth/`), `Dockerfile.api` non-root `appuser`, Python-based `api` container healthcheck (since `python:3.13-slim` has no `curl`), `worker`/`web` `service_healthy` dependencies, `deploy/backup-db.sh`, and HTTP `429` mapping in `admin-web`.
- **B6 — Systematic Frontend UI Beautification (H5 + Admin Web)**:
  - Clean duplicate `rpx` CSS blocks across 7 student pages; refine Competition Hub cards (category chips + deadline countdown pills), Detail/Community headers & loading states, Profile grouped cards, and Planner color-coded Day/Week views (`#2563EB` Courses, `#0D9488` Timed Plans, `#D97706` To-dos).
  - Unify `apps/admin-web` with CodeStrike's deep-navy (`#14213D`) sidebar, lime (`#C9F43D`) active indicator, upgraded Dashboard KPI tiles, and clearer Moderation Proposed vs. Effective diff panels.
- **B7 — Full-Stack QA Regression, Final Live Release & Evidence Archive**:
  - Re-run all `240+` Alpha tests plus new Beta tests on real MySQL 8.4.7 (`0` failed, `0` skipped), run `320/390/430/680 px` headless browser visual audits, deploy final release to `43.161.221.140`, seed realistic demo data, generate a scannable H5 QR code, and archive all verbatim evidence in `docs/evidence/assignment6-beta/`.

---

## 4. Implementation Plan, GitHub Issues & 10-Day Schedule

### 4.1 Task Breakdown & GitHub Traceability

All tasks branch from `sprint/beta` using `fix/<id>-<slug>` or `feat/<id>-<slug>` and merge via Pull Request after CI and peer review.

| Task ID | Priority | GitHub Issue | Branch Name | Target Day | Acceptance Summary |
| :-: | :-: | --- | --- | --- | --- |
| **B1** | P0 | [#19](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/19) | `fix/19-planner-config-weeks` | Day 1 (Dec 6) | `/planner/timetable` + 1–12 periods live, periods 9–12 succeed (`201`), current-week course visible immediately, `k/N` badges accurate |
| **B2** | P0 | [#22](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/22) | `feat/22-account-security-hub` | Day 2 (Dec 7) | Change Password, Email Verify, Forgot Password, My Favorites & My Posts pass E2E; `SMTP_*` forwarded |
| **B3** | P1 | [#23](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/23) | `feat/23-admin-skills-bundle` | Day 3 (Dec 8) | Admin `/skills` CRUD passes AC-08, Moderation renders skill tag names, `admin-web` main chunk `< 500 kB` |
| **B5a** | P0 | [#25](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/25) | `feat/25-ci-backend-hardening` | Day 3 (Dec 8) | GitHub Actions CI green on PRs; `/ready`, register guard, `requestId`, conditional image caching & worker logging verified |
| **B4** | P1 | [#24](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/24) | `feat/24-discovery-notifications-ux` | Day 4 (Dec 9) | Competition search/filters live, mock card removed, real unread badge + `read-all` working, rejection reason & login redirects fixed |
| **B5b** | P0 | [#25](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/25) | `feat/25-deploy-nginx-hardening` | Day 4 (Dec 9) | Nginx gzip/headers/`limit_req`, Docker Python healthcheck, `backup-db.sh`, `.env.deploy` 1–12 sync & Deploy v1 live |
| **B6** | P1 | [#26](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/26) | `feat/26-frontend-ui-polish` | Day 5 (Dec 10) | H5 & Admin Web visually upgraded within design system; 320–680 px & Mock/prototype checks 100% green |
| **B7** | P0 | [#27](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/27) | `chore/27-beta-qa-deploy-evidence` | Day 5 (Dec 10) | Full MySQL 8.4.7 QA matrix (`0` fail/`0` skip), final deploy to `43.161.221.140`, demo data, QR code & evidence archived |

### 4.2 10-Day Execution & Blog Publication Schedule (Dec 4 – Dec 13, 2026)

Our schedule is deliberately structured so that **all pre-sprint blogs publish before Day 1**, **all 5 Beta Sprint Blogs publish on 5 distinct days (Dec 6–10) with fresh, distinct running UI screenshots**, and **Dec 13 serves as a dedicated CSDN review and submission buffer**:

| Date | Engineering & Deployment Focus | Blog / Survey / Defense Deliverables | Daily Visual Screenshot Proof |
| --- | --- | --- | --- |
| **Dec 4** | Finalize Beta spec; cut `sprint/beta` from `sprint/alpha`; open Beta GitHub Issues (`#19` + B2–B7) | Publish **#1 Beta Stage Blog Collection** | GitHub branch & issue board |
| **Dec 5** | Create `docs/evidence/assignment6-beta/` scaffold; finalize User Usage Survey questionnaire | Publish **#2 Alpha Stage Problem Summary (20 pts)**, **#3 Preparing for Everything (14 pts)**, **#4 Team Coding Standards** | Retrospective table & Beta plan |
| **Dec 6 (Day 1)** | Execute & merge **B1**; close Issue `#19` | **Beta Sprint Blog 1** + Scrum Photo #1 + Burn-up Day 1 | Student H5 Planner: 1–12 clock-timed periods, resolved week preview, course visible in current week |
| **Dec 7 (Day 2)** | Execute & merge **B2** | **Beta Sprint Blog 2** + Scrum Photo #2 + Burn-up Day 2 | Student H5 Account Security, Forgot Password, My Favorites & My Posts tabs |
| **Dec 8 (Day 3)** | Execute & merge **B3** + **B5a** (CI online mid-sprint) | **Beta Sprint Blog 3** + Scrum Photo #3 + Burn-up Day 3 | Admin Web Skills CRUD, Moderation readable skill tags, Vite chunk metrics & green GitHub Actions CI |
| **Dec 9 (Day 4)** | Execute & merge **B4** + **B5b**; sync live `.env.deploy` (1–12 periods) & **Deploy v1 to `43.161.221.140`** | **Beta Sprint Blog 4** + Scrum Photo #4 + Burn-up Day 4; **Launch User Usage Survey via live H5 URL & QR code (Dec 9–11)** | Live `43.161.221.140` competition filters, unread numeric notification badge + mark-all-read, captain rejection dialog, gzip/healthcheck proof |
| **Dec 10 (Day 5)** | Execute & merge **B6** + **B7**; **Final Deploy to `43.161.221.140`** + seed demo data + generate QR code | **Beta Sprint Blog 5** + Scrum Photo #5 + Burn-up Day 5 (100%) | Side-by-side before/after UI beautification across H5 (390 px) & Admin Web + mobile QR code |
| **Dec 11** | Code freeze (blocking bugs only); analyze real user survey responses | Publish **#6 User Usage Survey Report (10 pts)**; draft **#7 Beta Sprint Summary** & **#9 Defense PPT** | Survey charts & feedback analysis |
| **Dec 12** | Record backup classroom demo video; verify demo accounts on `43.161.221.140` | Publish **#7 Beta Sprint Summary (28 pts)**; update **#1 Blog Collection** with all final URLs; finalize **Defense PPT** & rehearse | Full live demo script & slides |
| **Dec 13 (Buffer)** | Verify all Beta Issues closed & CI green | Verify all CSDN posts passed review, complete any class-group forms (avoid -50% penalty), submit assignment before **23:59** | Final checklist verification |

---

## 5. Team Collaboration & 13-Member Division of Labor

To fix Alpha's late-stage bottleneck, our 13-member team retains its proven five-group structure led by **Zhaoyan Wang (832402220)** while enforcing **daily Scrum ownership, per-task GitHub Issue assignment, and dedicated User Survey + Defense owners**:

| Functional Group | Group Lead | Members | Beta Sprint Responsibilities |
| --- | --- | --- | --- |
| **Frontend Dev (4)** | Quanyan Tan (`832402218`) | Jianhao Liu (`832402216`), Zhiqiang Wu (`832402224`), Maoping Wu (`832402221`) | **Quanyan Tan**: `packages/api-contracts` updates, B1 Planner UI & B4 discovery/notification state; **Jianhao Liu**: B3 Admin `SkillsView`, `ModerationView` skill mapping & Vite chunk splitting; **Zhiqiang Wu**: B2 `security.vue`, `recover.vue`, `activity.vue` & B4 captain rejection reason; **Maoping Wu**: B6 H5 & Admin UI beautification, duplicate `rpx` cleanup & 320–680 px visual verification. |
| **Backend Dev (4)** | Guanxin Lai (`832402211`) | Yu Lei (`832402212`), He Huang (`832401308`), Zhaoyan Wang (`832402220`) | **Guanxin Lai**: B5a backend hardening (`health`, proxy-aware register guard, `X-Request-ID`/500 handler, `PUT` aliases, worker logging); **Yu Lei**: B2 `SMTP_*` integration check & auth security E2E; **He Huang**: B1 `/planner/config`, 1–12 periods, `occurrenceNumber/Count` & B4 `POST /notifications/read-all`, image `ETag`; **Zhaoyan Wang**: PR reviews, contract sync & live demo data seeding. |
| **Product Design & Testing (3)** | Maoping Wu (`832402221`) | Zhengyang Wu (`832402223`), Zhaoyuan Zhang (`832402227`) | **Maoping Wu**: Design-system compliance & B6 visual QA; **Zhengyang Wu**: User Usage Survey questionnaire design, campus distribution (Dec 9–11) & feedback statistics; **Zhaoyuan Zhang**: Manual acceptance checklist across B1–B6 and edge-case regression testing. |
| **Ops & Testing (3)** | Haogang Huang (`832402209`) | Haochen Huang (`832402208`), Guanxin Lai (`832402211`) | **Haogang Huang**: B5a `.github/workflows/ci.yml`, B5b Nginx/Docker Compose hardening, `backup-db.sh` & Tencent Cloud deployments; **Haochen Huang**: B7 full MySQL 8.4.7 `pytest` + live E2E runs, `mp-weixin` checks & QA evidence archiving; **Guanxin Lai**: Production `.env.deploy` verification & DB health checks. |
| **Docs & Presentation (3)** | Zhaoyan Wang (`832402220`) | Zihan Lin (`832402215`), Quanyan Tan (`832402218`) | **Zhaoyan Wang**: PM reports, daily burn-up charts, Blog Collection & live defense orchestration; **Zihan Lin**: Daily Scrum photo/log compilation, User Usage Survey Report & Beta Summary proofreading; **Quanyan Tan**: Before/after UI screenshots, Defense PPT visuals & backup demo recording. |

### Planned Workload Tiers (100% Total, Consistent with Team Governance)
- **Tier 1 (10% each, 40%)**: Zhaoyan Wang (`832402220`), Maoping Wu (`832402221`), Quanyan Tan (`832402218`), Guanxin Lai (`832402211`)
- **Tier 2 (8% each, 24%)**: Haogang Huang (`832402209`), Yu Lei (`832402212`), Jianhao Liu (`832402216`)
- **Tier 3 (6% each, 36%)**: Zhengyang Wu (`832402223`), Zihan Lin (`832402215`), Haochen Huang (`832402208`), Zhiqiang Wu (`832402224`), Zhaoyuan Zhang (`832402227`), He Huang (`832401308`)

---

## 6. Testing, CI Automation & User Survey Strategy

1. **Automated GitHub Actions CI (`.github/workflows/ci.yml`)**: Every Push/PR to `sprint/beta` triggers two parallel jobs:
   - `frontend`: Node 22 + pnpm 11.24.0 → `pnpm install --frozen-lockfile`, `pnpm type-check`, student & admin unit tests, `pnpm build:student:h5`, `pnpm build:student:mp-weixin`, `pnpm build:admin`.
   - `backend`: Python 3.13 + MySQL 8.4 service container → `ruff check apps/server`, `alembic upgrade head`, `pytest` with `TEST_MYSQL_URL` (0 skipped MySQL tests).
2. **Full Pre-Release Local & Live QA Matrix (B7)**:
   - Real MySQL 8.4.7 (`127.0.0.1:33084`, `TEST_MYSQL_URL` set, non-parallel) running all `240+` Alpha tests plus new Beta unit/pytest/E2E suites (`0` failed, `0` skipped).
   - `scripts/verify-t2-openapi-contracts.mjs` (expanded to 20 DTOs), `scripts/verify-t9-weixin-build.mjs`, `scripts/verify-t9-weixin-compatibility.mjs` (`0` undocumented `PATCH` calls), and `320 / 390 / 430 / 680 px` headless Edge visual checks (preserving all 764 Assignment 4 Mock/HTML assertions).
3. **Real User Usage Survey (Dec 9 – Dec 11)**:
   - Immediately after Deploy v1 on Dec 9, distribute `http://43.161.221.140` + QR code to classmates and junior FZU students with guided tasks (discover & filter competitions, register/update profile, schedule an evening course in Planner, post/favorite in community, check notifications) and collect structured quantitative scores + qualitative improvement suggestions for the **User Usage Survey Report (10 pts)**.

---

## 7. Release Runbook, Defense Preparation & Risk Mitigation

### 7.1 Tencent Cloud Production Update Runbook
Before deploying Beta updates to `43.161.221.140`, Ops executes this mandatory checklist:
1. Back up the live MySQL database using `deploy/backup-db.sh`.
2. **Sync `~/code-strike/.env.deploy`**: Explicitly update `PERIOD_TIMES` to include periods `"1"` through `"12"` (because `docker-compose.yml` fallbacks do not override an existing key in `.env.deploy`), and configure `SMTP_*` if an SMTP relay is enabled.
3. Pull and rebuild:
   ```bash
   cd ~/code-strike && git checkout sprint/beta && git pull && docker compose --env-file .env.deploy up -d --build
   ```
4. Verify `docker compose ps` shows all 4 containers (`db`, `api`, `worker`, `web`) healthy/Up, verify `HTTP 200` on `http://43.161.221.140/api/v1/health`, and smoke-test creating an evening course (Period 9–10) in the deployed H5 Planner.

### 7.2 Key Risks & Mitigations

| Risk | Likelihood | Impact | Concrete Mitigation |
| --- | :-: | :-: | --- |
| Live `.env.deploy` still defines only periods 1–8 after redeploy | Medium | High | Explicit pre-deploy runbook check + post-deploy smoke test on `GET /api/v1/planner/config` verifying 12 periods returned |
| UI beautification (B6) breaks 320–680 px or Assignment 4 Mock assertions | Medium | High | Keep Assignment 4 prototype files strictly untouched; run all 4 H5/HTML verification scripts immediately after B6 |
| Classroom Wi-Fi drops or lags during the 60%-weighted live defense | Medium | High | Prepare seeded live demo accounts on `43.161.221.140` AND record a local high-definition backup walkthrough video on Dec 12 |
| CSDN blog review delay causes temporary 404 near Dec 13 23:59 | High | Medium | Publish all blogs by Dec 12 (leaving Dec 13 as buffer) and submit valid links to the class assignment page ahead of deadline |
| Missing daily Scrum evidence or reused photo triggers penalty | Low | High | Apply mandatory 6-point pre-publish checklist to every Sprint Blog (Day 1–5) before posting |
