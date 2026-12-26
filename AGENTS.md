# Project Engineering & Automatic Quality Gate Rules (GVUB LCS Residence Management)

Every major code change in this repository (new feature, refactor, architecture update, database/API change, pagination/sort/filter update, or UI/layout change) MUST automatically execute the full verification pipeline below before committing locally. The user does not need to repeat these instructions.

## 1. Mandatory Verification Pipeline Before Every Local Commit

Run `npm run verify:major` (and add or update targeted tests for every changed module). All five gates must pass with zero errors:

1. **Unit Tests**: Verify core business rules, parsers, formatters, URL builders, and adapters in isolation.
2. **Edge-Case Tests**: Verify empty datasets, `null`/`undefined`, `NaN`/`Infinity`, negative/overflow page numbers, invalid or hostile query parameters (SQL/XSS strings), malformed dates, boundary limits, and input immutability.
3. **Stress Tests**: Verify high-volume datasets (10,000 to 20,000 rows for sorting, pagination, URL parsing, and domain calculations) complete accurately within strict latency budgets.
4. **Regression Tests**: Run the entire Vitest suite across all test files to prove existing features remain unbroken.
5. **Architecture, Type-Check & Build Audit**:
   - Clean Architecture boundary check (`src/core/` must have zero imports from `astro`, `@supabase`, `src/infrastructure`, or `src/pages`).
   - Mobile accessibility check (zero touch targets below `44px`, e.g., no `min-h-[20px..43px]`).
   - `astro check` with 0 errors and 0 warnings.
   - `astro build` completes cleanly.

## 2. Commit & Release Policy

- **Commit locally only after 100% of all verification gates pass.**
- Never commit broken tests, type errors, or failed builds.
- Never `git push` or deploy to Vercel unless the user explicitly asks to push or deploy.
- Keep commits atomic and scoped to the completed task using Conventional Commits (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`).

## 3. Clean Architecture & SOLID Standards

- **Core Domain (`src/core/`)**: Pure TypeScript, framework-agnostic, immutable functions, zero database or Astro imports.
- **Application Layer (`src/application/`)**: Declarative use-case and table specifications (`src/application/tables/specs.ts`).
- **Infrastructure Layer (`src/infrastructure/`)**: External service and Supabase PostgREST adapters depending only on minimal core interfaces (ISP/DIP).
- **Presentation Layer (`src/components/`, `src/pages/`)**: Thin Astro views reusing shared components (`DataTableToolbar.astro`, `SortableTh.astro`, `PaginationNav.astro`, `MediaPopupModal.astro`, `CashflowChart.astro`).
- **Dynamic Table Standard**: Any new paginated/filterable/sortable table MUST declare a `TableQuerySpec` in `src/application/tables/specs.ts` and reuse `DataTableToolbar`, `SortableTh`, and `PaginationNav` instead of duplicating query parsing, sort branches, or pagination markup.
- **Per-Column Sorting Standard**: Every sortable data column must be clickable on its table header (`SortableTh`) with `aria-sort` and `asc`/`desc` toggle, while preserving active filters and `per_page` (`10/20/30/50/100`, default `10`).
