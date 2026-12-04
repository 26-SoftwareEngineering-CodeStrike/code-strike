# CodeStrike Beta Sprint: Alpha Stage Problem Summary & Retrospective

| Item | Content |
| --- | --- |
| Course | [EE308FZ Software Engineering Class Community](https://bbs.csdn.net/forums/2601_MU_SE_FZU) |
| Assignment Requirements | [Teamwork — Beta Sprint](https://bbs.csdn.net/topics/620628430) |
| Team Name | CodeStrike (Group 5) |
| Project Name | Campus Competition & Activity Community (竞伴校园) |
| Assignment Goal | Conduct an honest, evidence-backed team retrospective of the Alpha Sprint, diagnose technical, product, deployment, and collaboration issues discovered after deployment, and establish traceable Beta improvement plans. |
| Project Leader | Zhaoyan Wang (832402220) |
| GitHub Organization | [26-SoftwareEngineering-CodeStrike](https://github.com/26-SoftwareEngineering-CodeStrike) |
| Code Repository | [code-strike](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike) (`sprint/alpha` baseline `823fc26` → `sprint/beta`) |
| Live Alpha Deployment | Student H5: `http://43.161.221.140` \| Admin Web: `http://43.161.221.140:8080` |
| Related Blogs | [Beta Stage Blog Collection](<Insert Beta Collection CSDN URL>), [Alpha Sprint Summary Essay](https://bbs.csdn.net/topics/620623963), [Alpha Testing Essay](https://bbs.csdn.net/topics/620624543) |

---

## Table of Contents

1. [Retrospective Meeting Overview & Alpha Baseline](#1-retrospective-meeting-overview--alpha-baseline)
2. [Problem Category 1 — Production-Blocking Defect Discovered After Deployment (Issue #19)](#2-problem-category-1--production-blocking-defect-discovered-after-deployment-issue-19)
3. [Problem Category 2 — Mandatory SRS Capabilities Unwired on the Frontend](#3-problem-category-2--mandatory-srs-capabilities-unwired-on-the-frontend)
4. [Problem Category 3 — Live-Demo Usability, Visual Consistency & Mock Remnants](#4-problem-category-3--live-demo-usability-visual-consistency--mock-remnants)
5. [Problem Category 4 — Engineering Workflow, CI/CD & Production Hardening Gaps](#5-problem-category-4--engineering-workflow-cicd--production-hardening-gaps)
6. [Problem Category 5 — Team Collaboration, Task Pacing & Evidence Management](#6-problem-category-5--team-collaboration-task-pacing--evidence-management)
7. [Traceable Beta Improvement Plan Matrix (IMP-01 to IMP-08)](#7-traceable-beta-improvement-plan-matrix-imp-01-to-imp-08)

---

## 1. Retrospective Meeting Overview & Alpha Baseline

During the Alpha Sprint (Nov 21 – Nov 28, 2026), Team CodeStrike integrated our Assignment 4 frontend prototype (`apps/student-app`, `apps/admin-web`, `packages/api-contracts`) with the FastAPI + SQLAlchemy 2 + MySQL 8.4 backend (`apps/server`) on `sprint/alpha`, passed **240 / 240 automated test cases** (including 13 real MySQL 8.4 concurrency/constraint tests and a 20-user load benchmark at `P95 = 0.7473 s`), and deployed the full Docker Compose stack to our Tencent Cloud Lighthouse server (`43.161.221.140`).

However, passing automated Alpha suites did **not** mean the deployed product was ready for real student use or a 60%-weighted live classroom demonstration. Immediately following Alpha deployment, our team held a full retrospective meeting and performed an end-to-end audit of the live H5 site (`http://43.161.221.140`), the live Admin Web console (`http://43.161.221.140:8080`), our SRS acceptance checklist, and our team collaboration workflow.

That audit uncovered **real production bugs, unwired SRS endpoints, visual/UX rough edges, missing CI automation, and process bottlenecks** that must be solved systematically in the Beta Sprint.

---

## 2. Problem Category 1 — Production-Blocking Defect Discovered After Deployment (Issue #19)

The single sharpest lesson from Alpha came on November 29, when live testing on `http://43.161.221.140` surfaced [Issue #19](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/19): **the personal planner in the deployed H5 client could not reliably add courses**.

### 2.1 Root Cause Analysis

Code inspection pinpointed two compounding architectural mistakes:

1. **Client-Server Timetable Drift (`422 PLANNER_PERIOD_UNKNOWN`)**:
   - The backend (`apps/server/app/modules/planner/router.py`) exposed item CRUD and day/week listing, but **never exposed a timetable configuration endpoint** for `SEMESTER_START_DATE` or `PERIOD_TIMES`.
   - As a workaround, `apps/student-app/src/api/planner.ts` hardcoded `DEFAULT_PERIOD_COUNT = 12` with blank wall-clock strings (`startTime: ''`, `endTime: ''`).
   - Meanwhile, our production environment template (`deploy/env.example`) and live server `.env.deploy` only configured periods `"1"` through `"8"` (`08:00–17:40`). Whenever a student picked evening periods `9–12`, `planner/service.py` strictly rejected the request with `422 PLANNER_PERIOD_UNKNOWN`.
2. **Courses Silently Saved Into Teaching Week 1 (September 2026)**:
   - When opening **Add Course** from the current week (`pages/planner/index.vue` passes `?date=YYYY-MM-DD`), `pages/planner/course.vue` only consumed `options.date` in Mock mode.
   - In live API mode, `course.vue` ignored `options.date` and defaulted to `startWeekNumber = '1'` and `weekdayIndex = 1` (Tuesday). Because the server anchors `SEMESTER_START_DATE=2026-09-07`, pressing Save created courses on **September 8–29, 2026**—completely invisible in the student's current November/December week view.
3. **Missing Recurrence Series Position Metadata**:
   - Backend `ItemOut` returned `recurrenceId` without the occurrence index or total count, causing Day/Week views to render every repeating item as `1/1`.

### 2.2 Why Alpha QA Missed It

Looking honestly at our T7 browser script (`scripts/verify-t7-h5-browser.mjs`), the automated test left the default Period 1–2 untouched and asserted only the green toast message (`"Created 4 occurrence(s)..."`) without navigating back to Planner to verify that the created course appeared in the current week.

**Lesson Learned**: Automated toast assertions do not prove end-to-end user visibility. Beta QA must verify **state visibility in the target calendar view** and test boundary inputs (periods 9–12, real current dates) against live configuration.

---

## 3. Problem Category 2 — Mandatory SRS Capabilities Unwired on the Frontend

Auditing all 79 FastAPI endpoints against both frontends revealed high-value SRS capabilities that were already implemented and tested on the backend during Alpha, yet remained **0% wired in the UI**:

| SRS Area | Backend Endpoints Already Built | Alpha Frontend Gap | User / Grading Impact |
| --- | --- | --- | --- |
| **Account Security (FR-01 / AC-02, AC-03)** | `POST /auth/password/change`, `POST /auth/email/code`, `POST /auth/email/verify`, `POST /auth/password/recovery/code`, `POST /auth/password/recovery` | Zero UI in `student-app`; `docker-compose.yml` did not forward `SMTP_*` env vars to `api` | Students cannot change passwords, bind/verify email addresses, or recover forgotten passwords in H5 |
| **Admin Skill Catalog (FR-03 / FR-15 / AC-08)** | `POST /skills`, `PATCH /skills/{id}` | No Skills page in `admin-web` (sidebar only has Dashboard, Competitions, Moderation) | Administrators cannot maintain the predefined skill catalog through the portal; must run DB scripts |
| **Moderation Skill Readability (FR-14 / FR-15)** | `GET /skills` | `ModerationView.vue` never loads the skill dictionary and prints raw `skillIds` UUID strings | Reviewers reviewing team recruitment proposals see cryptic UUIDs instead of skill tags like `Python` or `Vue` |
| **Student Personal Asset Hub (FR-06)** | `GET /me/favorites`, `GET /me/posts` | `GET /me/favorites` is 0% wired; `GET /me/posts` has no global profile entry; Profile only links to Notifications | Students cannot easily revisit their saved/favorited posts, monitor all their posts across competitions, or jump directly to their competition submissions |

---

## 4. Problem Category 3 — Live-Demo Usability, Visual Consistency & Mock Remnants

Because classroom demonstration and defense account for **60% of the final Beta grade**, every rough edge in the live H5 and Admin Web UI directly affects our score:

1. **Mock Remnant in Live Production (`competition/detail.vue`)**: Even with `VITE_USE_MOCK=false`, the Resources tab still rendered a hardcoded static mock card (`"Campus innovation submission checklist"`), while hiding two mock metric counters left a single orphan card inside a 3-column grid.
2. **Permanently Lit Notification Red Dot (`CsHeader.vue`)**: The header bell displayed `.header__notification-dot` unconditionally on every page—even when logged out or when `unreadCount === 0`—with no numeric unread count, no foreground refresh, and no "Mark all as read" action.
3. **Weak Competition Discovery & Auth UX**:
   - `pages/index/index.vue` loaded a single unsearched page (`limit: 100`) without passing `q` to the backend, and offered no category filter, deadline-status filter, or sorting.
   - `pages/captain/review.vue` never prompted for or sent the `reason` field when rejecting an applicant, even though `POST /applications/{id}/decision` supports it.
   - `pages/auth/login.vue` ignored `?back=1`, always calling `reLaunch('/pages/profile/index')`.
   - `pages/teams/index.vue` and `pages/applications/history.vue` showed dead-end error panels without a direct "Sign in" CTA button when logged out; `token-store.ts` claimed an in-memory fallback when storage failed but returned `null`.
4. **Inconsistent Visual Polish & Redundant CSS**:
   - Seven student pages still carried legacy `rpx` CSS blocks overridden immediately by `px` rules below them.
   - `apps/admin-web` relied on unstyled default Element Plus chrome rather than CodeStrike's deep-navy (`#14213D`) + blue (`#2563EB`) + lime (`#C9F43D`) visual identity defined in `docs/design/product-ui-design-system.md`.

---

## 5. Problem Category 4 — Engineering Workflow, CI/CD & Production Hardening Gaps

Alpha proved the core business logic locally, but several engineering and operational practices were still manual or immature:

1. **No Automated CI Pipeline**: `.github/workflows/` did not exist. Running `pnpm type-check`, `ruff`, frontend tests, and MySQL 8.4 `pytest` depended entirely on manual execution on a single developer machine before merging PRs.
2. **Oversized Admin Web Bundle**: Importing all of Element Plus globally without `manualChunks` or full route code-splitting produced an **`866.76 kB` (`275.61 kB` gzip)** `index.js` chunk with Vite build warnings.
3. **Production Deployment & Security Gaps**:
   - `deploy/nginx.conf` lacked `gzip` compression, immutable caching for hashed `/assets/`, security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), and auth endpoint rate limiting.
   - `POST /api/v1/auth/register` lacked proxy-aware rate limiting despite running PBKDF2-HMAC-SHA256 at 600,000 iterations per request.
   - `GET /api/v1/health` returned static JSON without checking MySQL connectivity; `docker-compose.yml` lacked a container healthcheck for `api`, allowing `worker` (`expire_deadlines.py`) to start before `alembic upgrade head` finished, and `worker` lacked structured logging and `SIGTERM` graceful exit.
   - Unhandled backend exceptions bypassed `ApiErrorPayload` formatting and lacked `X-Request-ID` tracing; frontend error presenters omitted explicit HTTP `429` titles.
   - Post images returned `Cache-Control: private, no-store` even for approved public posts, forcing full re-downloads on every view; no automated `mysqldump` backup script existed.
   - Seven student API call sites used `PATCH` (one more than T9's regex script caught), which remains outside WeChat `wx.request`'s documented method union.
4. **Honest External Platform Boundary (WeChat Mini Program vs. Public H5)**:
   - Because individual-entity WeChat Mini Programs face strict social/community category review hurdles and we do not yet hold an ICP-filed HTTPS domain, Beta cannot gamble classroom demo availability on WeChat App Store review approval. Instead, we lock **public H5 (`http://43.161.221.140`) + mobile QR code + Admin Web (`http://43.161.221.140:8080`)** as the primary runnable delivery while keeping `mp-weixin` compiling cleanly with `PUT` compatibility aliases.

---

## 6. Problem Category 5 — Team Collaboration, Task Pacing & Evidence Management

Reflecting on how our 13-member team worked across the 8-day Alpha Sprint, four process issues stood out:

1. **Late Integration & QA Bottleneck**: Core P0 wiring (`T1–T4`) moved briskly in Days 1–4, but `T7` (Notifications/Planner), `T8` (full MySQL QA), and `T9` (deployment & blog wrap-up) converged tightly on Days 7–8, placing disproportionate load on integration and ops leads.
2. **Evidence & Blog Packaging Lagged Behind Code Commits**: Several blog drafts and burn-up charts were compiled at the end of two-day blocks rather than updated daily as PRs merged. In Beta—where **five sprint blogs must be published on five distinct calendar days** with non-reused Scrum photos and daily running screenshots—batching blogs at the end is strictly impossible.
3. **Missing Real-User Feedback Loop**: Alpha testing was purely internal (developer automated suites + team manual walkthroughs). No outside FZU students tried the deployed H5 site to surface real confusion points like Issue #19 earlier.
4. **Cross-Group Synchronization on Environment Config**: Changing backend config (`deploy/env.example` vs. live server `~/code-strike/.env.deploy`) lacked a written deployment runbook checklist, allowing `PERIOD_TIMES` drift between code and the live server.

---

## 7. Traceable Beta Improvement Plan Matrix (IMP-01 to IMP-08)

Every problem identified above maps directly to an executable Beta Sprint work package (`B1`–`B7`) and will be audited for completion in our **Beta Sprint Summary** blog:

| Improvement ID | Alpha Problem Addressed | Concrete Beta Action | Linked Beta Task | Verifiable Completion Criterion |
| :---: | --- | --- | :---: | --- |
| **IMP-01** | Issue #19 Planner periods 9–12 rejected & courses saved to Week 1 | Add `GET /api/v1/planner/config`, expand default `PERIOD_TIMES` to 1–12 (and sync live `.env.deploy`), auto-compute teaching week & weekday from viewed date, return `occurrenceNumber/occurrenceCount`, and jump/focus to created date on save | **B1** (`#19`) | Creating a period 9–12 course from today's date succeeds (`201`) and appears immediately in the current week view on `43.161.221.140` |
| **IMP-02** | Unwired SRS FR-01 Account Security & Student Personal Hub | Build Change Password, Email Binding/Verification, Forgot Password (`security.vue`, `recover.vue`) and My Favorites / My Posts / Submissions hub (`activity.vue`), forward `SMTP_*` in Compose, and surface explicit `503 EMAIL_UNAVAILABLE` guidance | **B2** | Password change, Favorites, Posts, and Submissions pass live API E2E; email endpoints handle configured SMTP or `503` cleanly |
| **IMP-03** | Unwired Admin Skill Catalog (FR-03/FR-15), UUIDs in Moderation, 866 kB bundle | Add `SkillsView.vue` CRUD (`/skills`), resolve `skillIds` to names in `ModerationView.vue`, add lazy routes & Vite `manualChunks` splitting | **B3** | Admin creates/renames skills without breaking references (AC-08); Moderation shows readable tags; no `> 500 kB` Vite chunk warning |
| **IMP-04** | Mock card remnant, always-on red dot, weak search/filters & auth UX | Wire server `q` search + category/deadline filters & sort, remove fake resource card in API mode, add real unread numeric badge + `POST /notifications/read-all`, add captain rejection reason, fix `?back=1` redirect & unauthenticated CTAs | **B4** | Zero mock remnants in API mode; badge hides at 0 unread and updates via `read-all`; rejection reason persists |
| **IMP-05** | Manual-only QA & zero GitHub Actions CI | Add `.github/workflows/ci.yml` running `pnpm type-check`, frontend unit tests & builds, `ruff check`, and MySQL 8.4 `pytest` on every Push/PR (landed mid-sprint on Day 3) | **B5a** | Green GitHub Actions CI check on `sprint/beta` PRs with 0 skipped MySQL tests |
| **IMP-06** | Production security, Nginx, worker race, `PATCH` compat & backup gaps | Add DB-probing `/health`, proxy-aware register rate limit, `X-Request-ID` + catch-all 500 handler, `PUT` aliases (0 `PATCH` calls), approved-image `ETag` caching, worker logging/graceful stop, Nginx `gzip`/headers/`limit_req`, Python `api` healthcheck, non-root `appuser`, and `deploy/backup-db.sh` | **B5a + B5b** | Live `43.161.221.140` serves gzip + security headers + healthy `api` container; `verify-t9-weixin-compatibility.mjs` reports 0 `PATCH` calls |
| **IMP-07** | Visual inconsistency & duplicate `rpx` CSS across H5 & Admin Web | Execute systematic UI beautification anchored to `product-ui-design-system.md` across Student H5 (cleaning 7 duplicate `rpx` files, upgrading cards/Planner/Profile) and Admin Web (brand navy sidebar, KPI tiles, diff panels) | **B6** | Before/after screenshots verified across `320/390/430/680 px` + desktop with 0 Mock/prototype regressions |
| **IMP-08** | Uneven pacing, late blogs & lack of real student user feedback | Enforce daily Scrum stand-ups (5 unique photos), publish 5 sprint blogs on 5 distinct days (Dec 6–10) with daily live screenshots, deploy v1 on Day 4 (Dec 9) to collect real student feedback via QR code for the User Usage Survey Report (Dec 9–11), and maintain a written `.env.deploy` runbook | **B7 + Process** | All 11 blogs + User Usage Survey Report + Defense PPT completed before Dec 13 23:59 with zero penalty deductions |
