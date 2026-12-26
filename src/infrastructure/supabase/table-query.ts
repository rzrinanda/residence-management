import type { ColumnSortSpec, SortDirection } from '../../core/table';

interface OrderableQuery<TQuery> {
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): TQuery;
}

/**
 * Infrastructure adapter that translates declarative ColumnSortSpec.dbColumns
 * into Supabase PostgREST `.order(...)` clauses.
 *
 * If a dbColumn specifies `ascending` explicitly, it is treated as a fixed tie-breaker;
 * otherwise it follows the user's selected `dir` ('asc' | 'desc').
 */
export function applySupabaseColumnSort<TQuery extends OrderableQuery<TQuery>>(
  query: TQuery,
  sortKey: string,
  dir: SortDirection,
  columns: readonly ColumnSortSpec<unknown>[],
  tieBreakerDbColumns?: ReadonlyArray<{ column: string; ascending?: boolean }>,
): TQuery {
  const colSpec = columns.find((c) => c.key === sortKey) ?? columns[0];
  const primaryAscending = dir === 'asc';
  let current = query;

  const dbCols = colSpec?.dbColumns ?? [];
  for (const col of dbCols) {
    const asc = col.ascending === undefined ? primaryAscending : col.ascending;
    current = current.order(col.column, { ascending: asc });
  }

  if (tieBreakerDbColumns && tieBreakerDbColumns.length > 0) {
    const appliedNames = new Set(dbCols.map((c) => c.column));
    for (const tie of tieBreakerDbColumns) {
      if (!appliedNames.has(tie.column)) {
        current = current.order(tie.column, { ascending: tie.ascending ?? true });
      }
    }
  }

  return current;
}
