# Planner production hotfix — issue #19

This directory records the investigation and the fix of the Planner failure that was
reported against the deployed software on 2026-11-29.

| Field | Value |
| --- | --- |
| Issue | [#19](https://github.com/26-SoftwareEngineering-CodeStrike/code-strike/issues/19) — `[BUG] Planner in the deployed H5 cannot be used` |
| Branch | `fix/19-planner-production`, branched from `sprint/alpha` at `823fc26` |
| Deployment | `http://43.161.221.140/` (H5), `:8080` (admin), `/api/v1` (API behind nginx) |
| Database | MySQL 8.4, single Alembic revision `0001` (27 tables), applied |
| Executed | 2026-11-29 (UTC timestamps are inside every log) |

## What the user reported and what was found

The report was that the Planner does not work in the deployed software. That is
**reproduced**. The backend is healthy: every Planner endpoint of the live deployment
answers correctly, including the creation of the three item kinds, the read of one item,
the partial update and the deletion.

The failure is in the **client**. Two client defects together make the planner unusable,
and both are invisible to the student:

1. The client assumed **twelve** school periods and never asked the server for the
   timetable, while the deployed container is configured with periods **1–8**. A student
   who picked period 9, 10, 11 or 12 got `PLANNER_PERIOD_UNKNOWN` and no course. The
   pickers also carried no clock times, because the hardcoded list had empty ones.
2. The course form defaulted to **teaching week 1** and to **Tuesday**, whatever date
   the planner was left on. A course saved while looking at 2026-11-29 was created on
   **2026-09-08**, twelve weeks earlier, where the student could not find it. The screen
   still answered "Created 4 occurrence(s)".

A third defect made the planner unusable whenever the session could not be restored: a
network failure or a server error rejected the initial load and left the screen on
"Loading planner" for good, and every failure was reported as the same "Planner access
denied".

## The evidence of the failure

### The live deployment answers, and it refuses the periods the client offers

`logs/01-production-planner-api.txt` is the request matrix against the live deployment,
produced by `scripts/verify-planner-production-api.mjs`. The status codes are the real
ones:

| Request | Result |
| --- | --- |
| `GET /planner/day?date=2026-11-29` | `200` |
| `GET /planner/week?date=2026-11-29` | `200` |
| `GET /planner/timetable?date=2026-11-29` | `404` — the route does not exist yet |
| `POST /planner/items` (periods 1–2) | `201` |
| `POST /planner/items` (periods 9–12) | `422 {"code":"PLANNER_PERIOD_UNKNOWN"}` |
| `POST /planner/items` (TimedPlan, Todo) | `201`, `201` |
| `GET /planner/items/{id}` | `200` |
| `POST /planner/items/{id}/update` | `404` — the route does not exist yet |
| `DELETE /planner/items/{id}` | `204` |

The two `404` lines are the routes this hotfix adds; they are recorded as they were on
the deployment on the day of the investigation.

### The browser reproduces it

`logs/11-production-browser-reproduction.txt` is a real browser session against the live
H5, signed in with a dedicated test student, on a 390×844 phone viewport. It opens the
planner on 2026-11-29, opens the course form and reads what the form offers:

```
course page inputs:  [ ..., {"value":"1"}, ... ]        <- the teaching week
course page pickers: ["Tuesday","Period 1","Period 2","4 weeks"]
```

The start period picker offers `1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12` and no clock
times. After saving, the course is not on the date the planner was showing:

```
planner entries for today: ["Anytime | To-do | ProbeTodo | 2026-11-29 | Complete"]
```

and the course sits in the first week of the semester:

```
GET /api/v1/planner/week?date=2026-09-07
  2026-09-08  Course  ProductionReproCourse  week=1  wd=2  08:00:00 - 09:40:00
```

## The fix

| File | Change |
| --- | --- |
| `apps/server/app/modules/planner/service.py` | the configured timetable is read through one validated function, and the teaching week of a date is computed by the server |
| `apps/server/app/modules/planner/router.py` | `GET /planner/timetable` serves the periods and the teaching week; `POST /planner/items/{id}/update` is the partial update over POST |
| `apps/server/app/modules/planner/schemas.py` | the timetable response |
| `apps/server/app/modules/profiles/router.py` | `POST /profiles/me/update` |
| `apps/server/app/modules/content/router.py` | `POST /posts/{id}/update`, `POST /comments/{id}/update` |
| `apps/server/app/modules/competitions/router.py` | `POST /competition-submissions/{id}/update` |
| `apps/server/app/modules/notifications/router.py` | `POST /notifications/{id}/update` |
| `packages/api-contracts/src/types.ts` | the timetable type |
| `apps/student-app/src/api/planner.ts` | the hardcoded period list is gone; the timetable is read from the server; the partial updates are sent over POST |
| `apps/student-app/src/api/client.ts` | the period list comes from the timetable; the profile update is sent over POST |
| `apps/student-app/src/api/community.ts`, `apps/student-app/src/api/notifications.ts` | the partial updates are sent over POST |
| `apps/student-app/src/pages/planner/course.vue` | the form starts from the week and the weekday of the selected date and shows the date the course lands on |
| `apps/student-app/src/pages/planner/index.vue` | a failed load no longer spins for ever, and the cause is named |
| `apps/student-app/src/pages/planner/occurrence.vue` | a failed period load is reported instead of leaving the page blank |

The `PATCH` routes stay exactly as they were. The new `POST` routes call the same
service functions, so they keep the partial-update semantics: a field the client does
not send keeps its stored value. `PUT` was **not** used, because `PUT /profiles/me`
falls back to the empty default for every field the client omits.

## The behaviour after the fix

`logs/12-fixed-browser-verification.txt` is the same browser session against the
rebuilt H5 and the local FastAPI with MySQL 8.4:

```
course page inputs:  [ ..., {"value":"12"}, ... ]       <- the teaching week of 2026-11-29
course page pickers: ["Sunday","Period 1 · 08:00:00","Period 2 · 09:40:00","4 weeks"]
planner entries for today: ["08:00 | Course | ProductionReproCourse | 2026-11-29 · until 09:40"]
```

The course lands on the date the student was looking at, the periods carry their clock
times, and the period the server does not have is no longer offered at all.

## The mini program and PATCH

The WeChat documentation lists `OPTIONS, GET, HEAD, POST, PUT, DELETE, TRACE, CONNECT`
for `wx.request` and does not list PATCH, which the student client used on seven routes.
`logs/10-wechat-method-support.txt` records what was **measured** on 2026-11-29 with
`scripts/verify-wechat-method-support.mjs`, which runs a probe inside the developer
tools simulator:

```
PATCH    accepted   POST /report?PATCH-ok {"method":"PATCH","statusCode":200}
POST     accepted   POST /report?POST-ok {"method":"POST","statusCode":200}
PUT      accepted   POST /report?PUT-ok {"method":"PUT","statusCode":200}
DELETE   accepted   POST /report?DELETE-ok {"method":"DELETE","statusCode":200}
GET      accepted   POST /report?GET-ok {"method":"GET","statusCode":200}
```

**The simulator accepts PATCH, so it does not reproduce a refusal.** A physical device
was not available on this machine, so **the behaviour on a phone is NOT VERIFIED**. The
documentation gap stands, and developer reports describe `request fail method is
invalid` on real devices while the simulator keeps working. The fix does not depend on
the outcome: the client sends its partial updates over POST, which works on both.

## The regression run

Every log carries the command, the branch, the SHA, the UTC time, the raw output and the
real exit code.

| Log | What it ran | Result |
| --- | --- | --- |
| `01-production-planner-api.txt` | the request matrix against the live deployment | PASS |
| `02-type-check.txt` | `pnpm type-check` over the three workspaces | PASS |
| `03-frontend-unit-tests.txt` | the student app unit tests | PASS — 98 tests, 0 failed |
| `04-admin-web-tests.txt` | the administration console unit tests | PASS — 22 tests, 0 failed |
| `05-backend-pytest-mysql84.txt` | the backend tests against **MySQL 8.4** | PASS — 85 passed |
| `06-student-app-e2e.txt` | the student app end-to-end tests against **MySQL 8.4** | PASS — 58 passed, 0 skipped |
| `07-build-student-h5.txt` | the H5 production build | PASS |
| `08-build-student-mp-weixin.txt` | the mini program production build | PASS |
| `09-build-admin.txt` | the administration console production build | PASS |
| `10-wechat-method-support.txt` | the mini program method probe in the simulator | PASS |
| `11-production-browser-reproduction.txt` | the browser session against the live deployment | PASS |
| `12-fixed-browser-verification.txt` | the browser session against the rebuilt H5 | PASS |
| `13-post-route-aliases.txt` | the POST compatibility routes compared with the PATCH routes they mirror | PASS — 0 differences |

The end-to-end files read the administrator credentials under two different names, and
the environment file holds only one of them. The collection script exports the second
name from the first, so every end-to-end test runs; none of them is skipped.

### What the new tests cover

`apps/server/tests/test_planner_production.py` (10 tests) covers the timetable endpoint,
its authorisation, the missing-configuration answer, a course landing on the requested
date, the refused periods, and the partial-update semantics of every new POST route.

`apps/student-app/tests/planner-production.test.mjs` (6 tests) covers the period list
coming from the server, the teaching week of a date, the course payload, the missing
configuration, and that the client never sends PATCH.

`apps/student-app/tests/e2e/planner-production-e2e.test.mjs` (8 tests) covers the
planner end to end against MySQL 8.4: the timetable, a course saved for the selected
date, the repeating course, a refused period, the timed plan and the to-do with their
edit, completion, undo and deletion, the reload, the isolation between two students,
the missing and the invalid session, the absence of PATCH, and the missing
configuration answered by a second backend that runs without a timetable.

## The screenshots

| File | What it shows |
| --- | --- |
| `A5_PF_01_production-planner-before.png` | the planner of the live deployment on 2026-11-29 |
| `A5_PF_02_production-course-form-before.png` | the course form of the live deployment: week 1, Tuesday, `Period 1` without a time |
| `A5_PF_03_production-period-picker-before.png` | the period picker of the live deployment, offering 1 to 12 |
| `A5_PF_04_production-planner-after-save-before.png` | the planner after the save on the live deployment: the course is not there |
| `A5_PF_05_fixed-course-form-after.png` | the course form after the fix: week 12, Sunday, `Period 1 · 08:00:00` |
| `A5_PF_06_fixed-period-picker-after.png` | the period picker after the fix |
| `A5_PF_07_fixed-planner-after.png` | the planner after the fix, with the course on 2026-11-29 |

## What was not verified

- **The behaviour of the mini program on a physical device.** No phone was attached to
  this machine. Only the developer tools simulator was measured.
- **The state of the Docker containers of the live deployment.** The workspace has no
  shell on that host and Docker is not installed here, so the container list, the image
  digests and the logs of the running containers were **not** read. The deployment was
  verified over its public HTTP surface instead, and the deployed source was narrowed
  from the fact that `docker-compose.yml` and `deploy/` only exist from commit `6f81c03`
  on, while the deployment serves exactly the three services that file describes.
- **A redeployment of the fixed build.** The hotfix is committed and the evidence is
  here; the deployment itself is a separate step and was not performed.
- The mock transport of the prototype is unchanged, and the mock mode of the student
  app still serves its own example period table.

## Secrets

No password, token, AppSecret or database credential appears in this directory. The
browser sessions used a throwaway test student; its credentials are in the git ignored
`.tools/` directory and are not part of the repository.
