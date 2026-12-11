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

- [x] **Implement `generateReportData` (was a stub)**
  - `apps/web/src/services/reportGenerator.ts` now builds company-scoped rows
    for `payroll_summary`, `employee_report`, `earnings_breakdown`,
    `attendance`, and `benefits`, with optional field projection.
  - Requires `filters.companyId` to prevent cross-tenant leakage; unsupported
    types (`custom`) throw so a scheduled run is recorded as failed instead of
    silently producing an empty file.
  - Tests rewritten in `reportGenerator.test.ts` (9 cases) — watched red first.
  - Follow-up: define `custom` report semantics and add a UI preview.

- [ ] **Align `firestore.rules` with the collections the app actually uses**
  - **Blocks the app if rules are deployed.** The rules match `users`,
    `payrolls`, `inclusiveDates`, `auditLogs`, `templates`, `terms`,
    `contacts`, `documents`, `settings`, `restrictions`, while the code reads
    and writes `user_accounts`, `payroll`, `payroll_inclusive_dates`,
    `system_audit`, `payroll_templates`, `payroll_terms`, `employeeContacts`,
    `employee_documents`, `user_settings`, `user_restrictions`, and more.
    There is no catch-all rule, so unmatched collections default to deny.
  - The (now-runnable) rules tests use `user_accounts` and will fail against
    the current rules — that is the failing proof.
  - Do: inventory collections from `src/services` and `src/pages`, rewrite
    match blocks/field checks to the real names, and run the emulator suite.

- [ ] **Make scheduled reports actually run**
  - `processDueReports()` is exported but never invoked: there is no
    `functions/` directory, Cloud Function, or scheduler.
  - [x] Export files are now uploaded to Firebase Storage and the real
    download URL is recorded/emailed (was a browser-only blob URL).
  - [ ] Add a deployable scheduler/Cloud Function (or a documented manual
    admin trigger) and cover the end-to-end run with a test.

- [x] **Add missing Firebase deploy configuration**
  - [x] Added `firestore.indexes.json` (empty baseline) so the
    `firebase.json` reference resolves.
  - [x] Collapsed duplicate hosting `targets` into one config and deploy via
    `--project`, since there was no `.firebaserc` to map targets to sites.
  - [x] Added `.firebaserc.example`, ignored `.firebaserc`, documented
    `firebase use --add` in `docs/deployment-guide.md`.
  - Follow-up: verify with a real dry-run deploy against a project.

- [x] **Fix CI deploy steps for the monorepo**
  - Deploy steps now run from the repo root, use `--only hosting` (staging)
    and `--only hosting,firestore:rules` (production), and pass
    `--non-interactive`.

- [ ] **Run Firestore security-rules tests in CI**
  - Fixed the rules path in `security.rules.test.ts` (it pointed at
    `apps/firestore.rules` after the monorepo move; now resolves the repo root).
  - Blocked on the rules-alignment item above: add the
    `firebase emulators:exec` job only after the suite passes locally.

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
