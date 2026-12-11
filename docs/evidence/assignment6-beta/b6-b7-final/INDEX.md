# Beta Sprint — B6/B7 Final Evidence Index

**Prepared:** 2026-12-10 (local acceptance)
**Baseline:** `8c60822e9af5a8fc7171cad4612d910426e8540a`, tree `26640c8`
**Candidate:** Day 5 B6 + B7 advance implementation (uncommitted)

> **Superseded header — read §6 first.** Sections 1–5 below are the record as prepared on
> 2026-12-10 against the `8c60822` baseline. They were accurate when written and are preserved
> unchanged as provenance. Two statements in them are now out of date: Issue #26 has since been
> **closed** (PR #49 merged into `sprint/beta` at `aa00321`, post-merge CI run
> `48494373042`), and the Day 5 candidate is no longer uncommitted. §6 records the final
> integration state. Issue #27 remains **open**.

---

## 1. What is here

| File | What it is |
|---|---|
| `student-h5-qr.png` | QR code for `http://43.161.221.140/`. 592×592 px, 25 modules, error correction M. **Decoded by an independent decoder (OpenCV `QRCodeDetector`) to exactly `http://43.161.221.140/`.** Contains no credentials — the payload is the bare URL. |

---

## 2. Local evidence held outside the repository

The repository must not carry credentials, database dumps or large binaries. The full local
evidence set lives in the handoff area:

`D:\Project\VSCode\CodeStrike-Beta-Handoff\Day5\`

| Path | Contents |
|---|---|
| `Final-Local-Acceptance/logs/` | Verbatim regression logs (see §3) |
| `Final-Local-Acceptance/screenshots/admin-before/` | Admin BEFORE screenshots from the Day 4 baseline |
| `Final-Local-Acceptance/screenshots/admin-after/` | Admin AFTER screenshots from the Day 5 candidate |
| `Final-Local-Acceptance/student-responsive-measurements.json` | Real measured geometry, 6 views × 4 widths |
| `Final-Local-Acceptance/RESPONSIVE_VERIFICATION.md` | Package 04 evidence and review template |
| `Advance-Development-Evidence/screenshots/before-responsive/` | Student BEFORE, 24 shots |
| `Advance-Development-Evidence/screenshots/after/` | Student AFTER, 24 shots |
| `Advance-Development-Evidence/protected-shots/` | Protected-suite screenshots |
| `FINAL_RELEASE_RUNBOOK.md` | Deployment procedure (not executed) |
| `MEMBER_SUBMISSION_WORKFLOW.md` | Member submission procedure |
| `Delivery-Packages/` | The six role-based ZIPs |

---

## 3. Regression actually executed

| Check | Result |
|---|---|
| Ruff | All checks passed |
| Backend pytest (real MySQL 8.4.6, serial) | 204 passed / 0 failed / 0 skipped |
| Alembic upgrade + table parity | 26 model / 27 database tables (only `alembic_version` extra) |
| Workspace type-check | clean |
| Student unit tests | 169 passed |
| Admin unit tests | 53 passed |
| Student H5 build | success |
| mp-weixin build | success |
| Admin build | success |
| Student live E2E (`--test-concurrency=1`) | 74 passed / 0 failed / 0 skipped |
| Admin live E2E | 3 passed / 0 failed / 0 skipped |
| OpenAPI contract verification | PASS — 68 paths / 88 operations / 53 schemas |
| Planner route aliases | PASS — 0 differences |
| WeChat build audit | PASS — 551.7 KiB of 2048 KiB |
| WeChat static compatibility | PASS |
| Admin bundle gate | PASS — 254.60 kB ≤ 500.00 kB |
| Protected Mock/HTML suites | **764 PASS / 0 FAIL** |
| Admin browser smoke | **21 checks / 0 failures** |
| Student responsive measurements | 24 measurements, no overflow, no clipping |
| Bilingual runtime check | en + zh verified on the Hub |
| Demo seed safety + idempotency | verified on an isolated database |

### Not executed / blocked

| Check | Status |
|---|---|
| WeChat Developer Tools method probe | **BLOCKED** — DevTools returns `需要重新登录 (code 10)`. The re-login belongs to the account holder and cannot be performed here. The dynamic simulator probe did **not** run. |
| Production deployment | Not performed. |
| Final CI on the Day 5 candidate | Not performed — nothing has been committed or pushed. |
| Admin BEFORE screenshots | See §4. |

---

## 4. Outstanding production-dependent evidence

These can only be produced after the events actually occur, and **must not be pre-generated**:

- Production deployment verification on `43.161.221.140` and `:8080`.
- `/api/v1/health` and `/api/v1/ready` on the live host.
- Container, worker and non-root identity checks (never verified anywhere — Docker is not
  installed on the preparation machine).
- gzip, `ETag`/`304` and security-header checks on the live host.
- Demo-data initialisation on production.
- Final CI run on the merged B6+B7 head SHA.
- 7/7 issue-completion evidence — **not generated, because it is not true yet.**

---

## 5. Inherited limitations

1. `alembic downgrade base` fails (MySQL 1553). Recovery must use `deploy/backup-db.sh`.
2. The real university calendar date is unconfirmed; `SEMESTER_START_DATE` must not be invented.
3. Production is cleartext HTTP. Real users must not submit real passwords or sensitive
   personal data without HTTPS or a restricted demo-account arrangement.
4. The student live E2E has a cross-file race under the default parallel run; it must be run
   with `--test-concurrency=1`. This is a harness race, not a product defect, and the
   assertion must not be weakened to hide it.

---

## 6. Final integration status — 2026-12-10

**B7 task branch:** `chore/27-beta-qa-deploy-evidence`, created from `sprint/beta` @
`aa003210e92ec99d4df2381b741dc13dbefb83ff` (tree `776e239b508dc41d6f93d173b3bdfed5e893c81c`)
after B6 PR #49 was merged. Issue #26 is **closed**; Issue #27 is **open**.

### 6.1 Member submissions

| PR | Member | GitHub | Branch | Head | Files |
|---|---|---|---|---|---|
| #50 | Guanxin Lai (赖冠欣) | `lyweee859-arch` | `chore/b7-beta-demo-seed` | `146659de99aeef757aae38f2d39a6125881c3598` | `apps/server/scripts/seed_beta_demo.py` |
| #51 | Zhaoyan Wang (王昭妍) | `w1457344108-coder` | `docs/b7-final-evidence-qr` | `7705e551d3f121d11b7d3fb4b6fe6f4b292e6730` | `INDEX.md`, `student-h5-qr.png` (this directory) |

Both PRs targeted the B7 branch, were non-draft and mergeable, and their content is
**byte-identical** to the prepared packages `05-GuanxinLai-BetaDemoSeed.zip` and
`06-ZhaoyanWang-FinalEvidenceAndQR.zip`. The original member commits are preserved unchanged;
no member commit was recreated or rewritten.

### 6.2 Integration-owner corrections

One separate commit sits on top of the preserved member commits:

`fix(seed): protect demo account ownership and cross-date idempotency (#27)`

It corrects four defects that were reproduced against isolated real MySQL databases before
being fixed:

1. `ensure_user` adopted **any** account that merely shared the demo username, so a pre-existing
   account received a `[DEMO]` profile, planner rows, a membership, an application and a post.
   A username the script did not create is now rejected, and an existing role is never changed.
   Passwords were already preserved and still are.
2. The demo planner rows used the current UTC date inside their deterministic identity, so a run
   on a later day seeded a second set of rows. The date is now resolved once from
   `BETA_DEMO_PLANNER_DATE` or from the demo rows already seeded for the owner, without updating
   or deleting anything.
3. A successful `--dry-run` raised `SystemExit` with a string and therefore exited **1**. It now
   exits **0**, states that nothing was committed, and reports the rows it would create. A
   rejected run still exits nonzero.
4. `parse_target` split the URL by hand and read
   `mysql+pymysql://user@127.0.0.1:3307@evil.example.com/db` as loopback, which skipped the
   remote-host guard while the driver connected elsewhere. It now uses SQLAlchemy's parser. The
   reported created-row counts were a boolean per table and are now real row-count differences.

`apps/server/tests/test_b7_seed_safety.py` adds 12 targeted regression tests. All 12 pass
against the corrected script; 10 of them fail against the original PR #50 script.

### 6.3 Changed files against the B7 baseline

| File | Origin |
|---|---|
| `apps/server/scripts/seed_beta_demo.py` | PR #50, then the integration-owner correction |
| `apps/server/tests/test_b7_seed_safety.py` | integration-owner correction |
| `docs/evidence/assignment6-beta/b6-b7-final/INDEX.md` | PR #51, then this section |
| `docs/evidence/assignment6-beta/b6-b7-final/student-h5-qr.png` | PR #51 |

No other file changed. **No Assignment 4 evidence and no prototype source was modified:**
`git diff --quiet 8c60822 -- apps/student-app/src/pages/prototype/recruitment-review.vue`
reports byte-identical, and `git diff --name-only <B7 baseline> HEAD -- apps/student-app/src/pages/prototype/`
is empty.

### 6.4 Final regression actually executed

Verbatim logs are archived outside the repository under
`D:\Project\VSCode\CodeStrike-Beta-Handoff\Day5\B7-Final-Integration-Evidence\logs\`. Each log
records the exact commit and tree SHA it was produced from.

| # | Check | Result |
|---|---|---|
| 1 | Ruff (`ruff==0.12.0`, the CI pin) | All checks passed |
| 2 | Backend pytest, real MySQL 8.4.6, non-parallel | **216 passed, 0 failed, 0 errors, 0 skipped** |
| 3 | New targeted seed safety tests | 12 passed (subset of #2) |
| 4 | Alembic upgrade + model/table parity | head `0001`; 26 model / 27 database, missing `[]`, extra `['alembic_version']` |
| 5 | Workspace type-check | clean (contracts, student-app, admin-web) |
| 6 | Student unit tests | 169 pass, 0 fail |
| 7 | Admin unit tests | 53 pass, 0 fail |
| 8 | Student H5 production build | success |
| 9 | Student mp-weixin production build | success |
| 10 | Admin production build | success, largest chunk 254.60 kB |
| 11 | Student live API E2E (`--test-concurrency=1`) | 74 pass, 0 fail, 0 skipped |
| 12 | Admin live API E2E | 3 pass, 0 fail, 0 skipped |
| 13 | OpenAPI DTO contract verification | PASS — 68 paths / 88 operations / 53 schemas / 24 DTO mappings, 0 failures |
| 14 | Planner route-alias verification | PASS — 0 differences |
| 15 | WeChat static method compatibility | PASS — every method in the documented set |
| 16 | WeChat production build audit | PASS — 551.7 KiB of 2048 KiB, 24 pages |
| 17 | Four protected Mock/HTML suites | **764 PASS / 0 FAIL** (232 + 253 + 52 + 227) |
| 18 | Admin bundle budget (default and API-mode builds) | PASS — 254.60 kB ≤ 500.00 kB, 13 chunks |
| 19 | Admin browser smoke | **21 PASS / 0 FAIL** |
| 20 | Student responsive 320/390/430/680 | 24 measurements, no overflow, no clipped labels |
| 21 | English + Simplified Chinese runtime | **12 PASS / 0 FAIL** |
| 22 | Seed dry-run, collision protection, same-day idempotency | verified by CLI log and by #3 |
| 23 | Independent QR decode | PASS — 1 code, exactly `http://43.161.221.140/` |

The backend count rose from the B6 reference of 204 to **216** because of the 12 new seed tests.

The fresh responsive measurements are **byte-identical** to both the B6 reference and the
submitted Package 04 evidence
(`docs/b6-responsive-qa/evidence/student-responsive-measurements.json`).

### 6.5 Still not executed

| Check | Status |
|---|---|
| Authenticated WeChat Developer Tools method probe | **BLOCKED** — `cli.bat islogin` returns `{"login":false}` and the IDE answers `需要重新登录 (code 10)`. All five methods reported "no answer from the simulator". **Not counted as a pass.** The re-login belongs to the account holder. |
| Production deployment | Not performed. |
| Production demo-data initialisation | Not performed. |
| Final CI on the B7 head | Recorded in the task PR, not here. |
| 7/7 issue-completion evidence | **Not generated, because it is not true yet.** |

### 6.6 QR verification

`student-h5-qr.png` — 592×592, 1-bit grayscale, sha256
`0514dba588813dcab553e7bd90078cae08df205a55486853ebb8506d5eac99e8`. Independently decoded on
2026-12-10 with OpenCV `QRCodeDetector`: exactly one QR code, payload
`http://43.161.221.140/`. This is a different decoder from the member's macOS CoreImage check.
A decode proves the image encodes the right URL; it does **not** prove the site is reachable.
