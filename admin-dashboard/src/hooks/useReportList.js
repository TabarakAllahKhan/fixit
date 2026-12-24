// What must outlive the list screen: its filters, so returning from a report
// restores them, and the last page of results for Previous / Next.
import { useMemo, useRef, useState } from 'react';
import { listReports } from '../api/reports.api.js';

export const PAGE_SIZE = 8;

const INITIAL = { status: '', reason: '', q: '', sort: 'newest', page: 1 };

export const listParams = (filters) => ({ ...filters, limit: PAGE_SIZE });

export function useReportList(app) {
  const [filters, setFilters] = useState(INITIAL);
  const result = useRef(null);
  const latest = useRef(filters);
  latest.current = filters;

  const actions = useMemo(
    () => ({
      setFilters,
      remember(data) {
        result.current = data;
      },
      // The reports before and after `id`, fetching the next page at a page edge.
      async neighbours(id) {
        const index = result.current?.items.findIndex((item) => item.id === id) ?? -1;
        if (index < 0) return { previous: null, next: null };
        const { items, page, totalPages } = result.current;
        const across = async (target, pick) => {
          if (target < 1 || target > totalPages) return null;
          try {
            const data = await app.api((token) => listReports(token, { ...listParams(latest.current), page: target }));
            return { id: pick(data.items)?.id, page: data };
          } catch {
            return null;
          }
        };
        const [previous, next] = await Promise.all([
          index > 0 ? { id: items[index - 1].id } : across(page - 1, (reports) => reports.at(-1)),
          index < items.length - 1 ? { id: items[index + 1].id } : across(page + 1, (reports) => reports[0]),
        ]);
        return { previous, next };
      },
      // Called when Previous / Next crosses into another page.
      showPage(data) {
        result.current = data;
        setFilters((current) => ({ ...current, page: data.page }));
      },
    }),
    [app],
  );

  return { filters, ...actions };
}
