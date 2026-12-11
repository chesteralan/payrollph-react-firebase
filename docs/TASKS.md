# PayrollPH — Task Backlog

**Single source of truth for outstanding work.** Last audited: 2026-12-12.

Completed work and historical maintenance notes are archived in
[`docs/archive/TASKS-history.md`](archive/TASKS-history.md). Superseded plans are in
[`docs/archive/`](archive/) and are not authoritative.

Priority legend: **P0** correctness/data-loss/deploy blocker · **P1** high impact ·
**P2** maintainability/quality · **P3** polish.

Verification baseline at audit time: `tsc --noEmit` clean, ESLint clean,
`yarn build` succeeds, 2111 tests pass / 9 skipped, `size-check` passes
(83 kB brotli), `firestore.rules` tests are **not** executed in CI.

---

## P0 — Correctness & deployment blockers

- [ ] **Implement `generateReportData` (currently a stub)**
  - `apps/web/src/services/reportGenerator.ts` returns `[]` for every report
    type; `reportGenerator.test.ts` asserts the empty behaviour.
  - Impact: scheduled reports and report-run records are always empty.
  - Do: implement per `reportType` (`payroll-summary`, `attendance`,
    `employee-list`, `13th-month`, `earnings-deductions`, `year-end`) using the
    existing page-level report hooks/services, then rewrite the tests to assert
    real rows and empty-result cases.

- [ ] **Make scheduled reports actually run end-to-end**
  - `processDueReports()` in `src/services/reportScheduling.ts` is exported but
    never invoked — there is no `functions/` directory, Cloud Function, or
    scheduler. The comment says "called by Cloud Function".
  - It also emails `URL.createObjectURL(...)` links (browser-only blob URLs),
    which are dead for recipients.
  - Do: add a deployable function/scheduler (or an explicit documented manual
    trigger), upload generated files to Firebase Storage, and email
    `getDownloadURL()` links. Cover with an integration test.

- [ ] **Add missing Firebase deploy configuration**
  - `firebase.json` references `firestore.indexes.json`, which does not exist.
  - There is no `.firebaserc`, although hosting targets `production` and
    `staging` are declared.
  - Impact: `firebase deploy` (and `yarn deploy:rules`) fails/does not resolve
    the project. Add `.firebaserc` targets (or drop targets), add the indexes
    file, and test a dry-run deploy.

- [ ] **Fix CI deploy steps for the monorepo**
  - `.github/workflows/ci-cd.yml` runs `firebase deploy` with
    `working-directory: apps/web`. `firebase.json` is at the repo root, so the
    CLI will not find it.
  - Do: run deploy from the repo root, and deploy `--only hosting:<target>`
    (or hosting) after installing the Firebase CLI.

- [ ] **Run Firestore security-rules tests in CI**
  - `src/test/security.rules.test.ts` skips all 9 tests unless
    `FIRESTORE_EMULATOR_HOST` is set; CI never starts the emulator.
  - Do: add a job using `firebase emulators:exec --only firestore "yarn test:run ..."`
    and make skipped rules tests visible.

---

## P1 — High impact

- [ ] **Split `EmployeesPage.tsx` (820 lines)**
  - `apps/web/src/pages/employees/EmployeesPage/EmployeesPage.tsx` is the
    largest page and the only one far above the 300-line convention. Extract
    the table, form/modal, filters, and a `useEmployees` hook.

- [ ] **Reduce remaining oversized modules**
  - `usePayrollDetail.ts` (801), `useDTRPage.ts` (637),
    `DatabasePage.tsx` (619), `HealthCheckPage.tsx` (563),
    `BenefitsUtilizationReportPage.tsx` (555), `PayrollSummaryPage.tsx` (545),
    `UsersPage.tsx` (530). Extract query/formatting helpers and presentational
    sections; target <400 lines each.

- [ ] **Fix ineffective test mocks**
  - `PayrollOutputView.test.tsx`, `useEmployeeReport.test.ts`, and
    `useEarningsDeductionsReport.test.ts` call `vi.mock("xlsx", ...)`, but the
    production code imports `exceljs`. The mocks never apply.
  - Do: mock `exceljs` (or inject an exporter) and assert export output.

- [ ] **Fix or make CI test sharding real**
  - The three `unit-tests` matrix jobs all run the full suite (no `--shard`),
    and `unit-tests-fast`, `coverage-check`, and the performance job each run it
    again — roughly six full 105-second runs per pipeline.
  - Do: `vitest run --shard=${{ matrix.shard }}/3`; make `coverage-check` use
    the downloaded artifacts or run once; drop the timing job or gate it.

- [ ] **Complete the email delivery path**
  - `sendEmail` requires `VITE_EMAIL_API_URL`; unset in every environment
    example. Scheduled report email delivery will always fail with
    "not configured".
  - Do: deploy/point an email endpoint (or Cloud Function), document it in
    `docs/ops/ENVIRONMENT_CONFIG.md`, and surface failures in the UI.

- [ ] **Trim the report-page bundles**
  - Production build emits `exceljs.min-*.js` at 930 kB raw (257 kB gzip) and a
    626 kB vendor chunk; `exceljs` is already dynamically imported in one path
    but statically imported in several report pages/hooks.
  - Do: centralize export in one lazily-loaded module and import it on demand
    for all downloads; re-run `size-check` and track chunk budgets.

- [ ] **Add authenticated E2E coverage**
  - `e2e/` covers login UI and page smoke checks only. There is no data-seeding
    or authenticated payroll/DTR/report flow. Add at least one end-to-end
    payroll-run flow against the emulator, and run E2E in CI with the emulator.

---

## P2 — Maintainability & quality

- [ ] **Finish the docs consolidation**
  - `apps/web/README.md` and `docs/deployment-guide.md` still refer to the old
    `payroll-web` directory/commands. Update paths to `apps/web` and the root
    workspace commands.
  - `docs/ops/` now holds the runbooks moved out of `apps/web/docs/`; check
    internal links after the move.

- [ ] **Add composite Firestore indexes from real queries**
  - There are ~33 `where(...)` query sites and no `firestore.indexes.json`.
    Run the app/emulator with query logging and commit the indexes needed for
    payroll, DTR, reports, and audit lookups.

- [ ] **Type-safety cleanup**
  - Remove the remaining non-null assertions (`Stepper`, `Breadcrumb`,
    `useDTRPage`, `NamesListPage`, `useCustomReportBuilder`, `EmployeeProfilePage`,
    `seed.ts`) and the 3 `any` suppressions in `twoFactorAuth.ts`.
  - Enable `"strict": true` explicitly in `tsconfig.app.json`.

- [ ] **Consolidate duplicate DTR/calendar logic**
  - `CalendarGrid` is shared, but `DTRCalendar` and the system `CalendarPage`
    still implement separate day/event rendering and date helpers. Extract day
    cell, event chip, and month-navigation primitives.

- [ ] **Raise coverage on excluded/hot code**
  - Coverage thresholds are 50/40 and `offline.ts`, `twoFactorAuth.ts`, and
    `src/config/**` are excluded. Add tests for offline queue replay, 2FA
    setup/verify failure paths, and Sentry initialisation/config.

- [ ] **Standardize error reporting and PII handling**
  - `sendEmail` logs raw errors; Sentry `classifyError` receives arbitrary
    context. Audit events and Sentry payloads for employee/payroll PII, and add
    scrubbing before events leave the browser.

- [ ] **Replace `firebase firestore:backups` scripts**
  - `backup:create`/`backup:list` in `apps/web/package.json` use a removed/
    deprecated Firebase CLI command. Point them at the supported managed backup
    or export workflow documented in `docs/ops/ROLLBACK.md`.

- [ ] **Accessibility pass on interactive tables/modals**
  - Run an axe sweep over payroll detail, DTR, and system pages. Verify focus
    traps in `ConfirmDialog`/modals, table sort announcements, and keyboard
    navigation for inline editing.

---

## P3 — Polish & cleanup

- [ ] Add `engines` (`node >=24`) to the root `package.json` to match CI.
- [ ] Add a `format`/`format:check` task to `turbo.json` and run Prettier check
      in CI.
- [ ] Add a `LICENSE` and a short `docs/archive/README.md` explaining what is
      historical.
- [ ] Remove unused `@types/*`/dev dependencies flagged by `npm audit`/knip.
- [ ] Re-audit `src/config/sentry.ts` `classifyError` (41 cyclomatic complexity)
      and split into rule tables.
- [ ] Add a bundle-size budget per route/chunk to `size-limit`.

---

## Completed in this cleanup (2026-12-12)

- [x] Pulled `main` and created branch `chore/repo-cleanup-audit`.
- [x] Removed the stale, gitignored 468 MB `payroll-web/` directory left over
      from the monorepo migration.
- [x] Untracked generated artifacts: `apps/web/lint.txt`,
      `apps/web/playwright-report/index.html`, `apps/web/test-results/.last-run.json`.
- [x] Fixed the malformed `apps/web/.gitignore` last line and ignored
      Playwright/coverage/lint artifacts at the repo root.
- [x] Consolidated all task/todo sources into this file; archived
      `docs/TASKS.md` history, `docs/RECOMMENDATIONS.md`,
      `apps/web/todos/plan.md`, and the legacy `.agents/plan/` set that
      described a non-existent PHP/controller architecture.
- [x] Moved runbooks from `apps/web/docs/` to `docs/ops/`; renamed
      `docs/REFACTOR.md` → `docs/CONVENTIONS.md`.
- [x] Removed stale generated `apps/web/.cursorrules`; rewrote
      `apps/web/CLAUDE.md` to match the actual stack (React/Firebase, ValueStore,
      exceljs, monorepo commands).
