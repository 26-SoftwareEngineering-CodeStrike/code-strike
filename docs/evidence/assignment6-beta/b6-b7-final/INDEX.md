# Beta Sprint — B6/B7 Final Evidence Index

**Prepared:** 2026-12-10 (local acceptance)
**Baseline:** `8c60822e9af5a8fc7171cad4612d910426e8540a`, tree `26640c8`
**Candidate:** Day 5 B6 + B7 advance implementation (uncommitted)

> **This directory contains genuine LOCAL evidence only.** No production deployment has
> happened, no final CI run exists for the Day 5 candidate, and Issues #26/#27 are open.
> Nothing below may be read as production or completion evidence.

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
