# CLAUDE.md — PayrollPH web app

React 19 + TypeScript 6 + Vite 8 SPA backed by Firebase (Auth, Firestore, Storage,
Hosting). Lives in the Yarn workspaces monorepo under `apps/web`.

## Commands

Run from the repository root unless noted:

```bash
yarn dev          # turbo dev (all workspaces)
yarn build        # turbo build
yarn lint         # turbo lint
yarn test         # turbo test (watch mode)
yarn test:run     # turbo test:run (single run)
yarn type-check   # turbo type-check
```

Inside `apps/web` the same scripts map to the package scripts (`vite`,
`vitest`, `eslint .`, `tsc --noEmit`). Useful extras:

```bash
yarn test:coverage   # vitest run --coverage (thresholds: 50% lines/statements, 40% branches/functions)
yarn playwright test # E2E, needs dev server or `webServer` in playwright.config.ts
yarn size-check      # size-limit (150 kB brotli budget)
```

## Layout

- `src/components/` — shared UI (`ui/`), layout, and payroll output views
- `src/pages/<domain>/` — route-level pages, usually one folder per page with a
  container, `.types.ts`, and extracted subcomponents/hooks
- `src/services/` — Firebase/business logic (payroll, DTR, reports, audit, backup)
- `src/validation/` — Zod schemas and validated Firestore helpers
- `src/context/` — Auth and Company providers built on `utils/valueStore.ts`
- `e2e/` — Playwright specs
- Repo docs live at the repository root: `docs/` (guides, conventions, ops
  runbooks) and `docs/TASKS.md` (the single task backlog)

## Conventions

- Prefer the path alias `@/` over long relative imports.
- Keep files under ~300 lines; extract hooks/subcomponents instead of growing pages.
- Error handling: try/catch + `useToast` for user-facing failures. Never swallow errors.
- Do not use `any`; use `unknown` plus narrowing. Suppress ESLint only with a reason.
- Follow `docs/CONVENTIONS.md` for refactor rules and `docs/ops/` for deployment/runbooks.
- State is managed with React context + the custom `ValueStore` (not Zustand).
- Firestore documents are read through `src/services/firestore.ts`; prefer the
  validated helpers in `src/validation/` for new code.

## Testing gotchas

- Vitest uses `pool: "forks"` (jsdom + worker race workaround). Keep it.
- Firebase, `lucide-react`, and browser APIs are mocked in `src/test/setup.ts`
  and `src/__mocks__/`.
- `src/test/security.rules.test.ts` is skipped unless `FIRESTORE_EMULATOR_HOST`
  is set; run it with `firebase emulators:exec`.
- Excel export code uses `exceljs`, not the `xlsx` package. Mock `exceljs`.
