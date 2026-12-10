# Package 04 — Responsive Verification Evidence (Zhiqiang Wu)

**Scope: local verification only.** Nothing here is production evidence.
**Baseline:** `8c60822` (Day 4) · **Candidate:** Day 5 B6 integration
**Browser:** headless Microsoft Edge over CDP · **Viewports:** 320 / 390 / 430 / 680 CSS px

---

## 1. What was measured, and how

Screenshots alone do not prove touch-target size, so geometry was **measured in the browser**,
not inferred from images. `measure-responsive.mjs` records, per view per width:

- `documentElement.clientWidth` vs `scrollWidth` (horizontal overflow)
- the smallest rendered height of every interactive element
- `.content` horizontal padding (the alignment line)
- labels whose text is wider than their box and do not wrap (clipping)
- the rendered bottom-navigation labels

Raw output: `student-responsive-measurements.json`.

Views: Competition Hub, Competition Detail, Personal Center, Planner Day, Planner Week,
Notifications — 6 views × 4 widths = **24 measurements**.

---

## 2. Results

| View | 320 | 390 | 430 | 680 |
|---|---|---|---|---|
| hub | pass | pass | pass | pass |
| detail | pass | pass | pass | pass |
| profile | pass | pass | pass | pass |
| planner-day | pass | pass | pass | pass |
| planner-week | pass | pass | pass | pass |
| notifications | pass | pass | pass | pass |

**Horizontal overflow:** none at any width on any view.
**Clipped bilingual labels:** none at any width on any view.
**Bottom navigation labels:** `Competitions | Teams | Planner | Me` at every width.

---

## 3. Touch targets — one genuine defect found and corrected

The first measurement pass found the Competition Hub below the 44 px requirement:

| Element | Before | Requirement | Action |
|---|---|---|---|
| `.chip` (category / deadline / sort filter chips) | **40 px** | ≥ 44 px | **Corrected to 44 px** |
| `.search-box__clear` (search clear button) | **38 px** | ≥ 44 px | **Corrected to 44 px** |

Both live in `apps/student-app/src/pages/index/index.vue`, which is **Package 02's file**.
Ownership was coordinated: Package 02 applies the change, Package 04 verifies it. The change
is included in Package 02's patch so no file is owned by two packages.

After the correction every measured interactive target is **≥ 44 px**.

### One measurement artifact, not a defect

Planner at 680 px reports a 32 px element. It is
`uni-picker-system_input.chrome` — uni-app's internal `<input>` inside `<picker>`, rendered
`position: absolute; opacity: 0`. The visible tap target is `.date`, measured at **44 px**.
This is a framework-internal element, not a practical touch target, and was left unchanged.

---

## 4. Protected prototype verification

All four protected Mock/HTML suites pass on the corrected candidate:

| Suite | Result |
|---|---|
| `verify-h5-design-d1.mjs` | 232 PASS / 0 FAIL |
| `verify-h5-design-d2.mjs` | 253 PASS / 0 FAIL |
| `verify-h5-wave4.mjs` | 52 PASS / 0 FAIL |
| `verify-html-wave4.mjs` | 227 PASS / 0 FAIL |
| **Total** | **764 PASS / 0 FAIL** |

`apps/student-app/src/pages/prototype/recruitment-review.vue` is **unchanged** from `8c60822`.

The D1 suite already measures `.hero` against a 14 px alignment line, which is why the
Competition Hub hero is an **inset banner rather than a full-bleed band**. That design is
intentional and must be preserved.

---

## 5. Bilingual findings

Verified by toggling the language control at runtime and reading `document.body.innerText`:

- Competition Hub renders `days left` (en) and `天后截止` (zh); search placeholder renders in
  both languages.
- `Closes today` / `今天截止` could **not** be exercised — no fixture competition closes on the
  current UTC day. The code path is present and unit-covered, but it was not observed live.
- The Personal Center hub is not rendered in unauthenticated Mock mode, so the new
  Notifications row was not observable there. It is covered by the admin/student E2E suites
  only in authenticated API mode.

---

## 6. Known limitations

- `Closes today` not observed live (no fixture closes today).
- Personal Center hub not observable in unauthenticated Mock mode.
- Only the six listed views were measured; other pages are covered by the protected suites.
- No real-device measurement — all measurements are headless Edge emulation.

---

## 7. Before / after screenshot references

- Before (Day 4 baseline): `Advance-Development-Evidence/screenshots/before-responsive/` (24)
- After (Day 5 candidate): `Advance-Development-Evidence/screenshots/after/` (24)
- Admin before/after: `Final-Local-Acceptance/screenshots/admin-before/` and `admin-after/`

---

## 8. Review record (to be completed by the reviewer)

```
Reviewer:
Date:
Package reviewed:
[ ] Read the measurement JSON and confirmed the 24 measurements
[ ] Confirmed the chip / search-clear correction is applied and is >= 44 px
[ ] Confirmed no horizontal overflow at 320 / 390 / 430 / 680
[ ] Confirmed no clipped bilingual labels
[ ] Confirmed the inset hero is preserved
[ ] Ran the four protected suites and confirmed 764 / 764
[ ] Confirmed prototype/recruitment-review.vue is unchanged

Findings / corrections made by the reviewer:


Time spent (hours):
```

> This template is deliberately blank. No review, sign-off or hour count is recorded here,
> because none has happened yet.
