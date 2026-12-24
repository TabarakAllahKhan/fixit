// Reports overview: status tiles (also the status filter), queue bar, search,
// reason filter, sort and the paged table. Filtering and paging are server-side.
import { Fragment, useEffect, useRef, useState } from 'react';
import { listReports } from '../../api/reports.api.js';
import { AnimatedIcon } from '../../components/AnimatedIcon.jsx';
import { Icon } from '../../components/Icon.jsx';
import { ReasonChip, StatusPill } from '../../components/Pills.jsx';
import { listParams } from '../../hooks/useReportList.js';
import { Clip } from '../../remotion/Clip.jsx';
import { QUEUE_MIX_FRAMES, QueueMix } from '../../remotion/QueueMix.jsx';
import { REASONS, STATUSES, clock, errorText, relativeDate, shortId, timeAgo } from '../../utils/format.js';

const SEARCH_DELAY_MS = 400;

const TILES = [
  { key: '', label: 'All reports', anim: 'all', sub: 'Every status' },
  { key: 'PENDING', label: 'Pending', anim: 'pending', sub: 'Waiting for review' },
  { key: 'IN_REVIEW', label: 'In review', anim: 'review', sub: 'Being checked' },
  { key: 'RESOLVED', label: 'Resolved', anim: 'resolved', sub: 'Problem handled' },
  { key: 'DISMISSED', label: 'Dismissed', anim: 'dismissed', sub: 'No action needed' },
];

const isUrgent = (report) => report.status === 'PENDING' && report.reason === 'UNSAFE_ADVICE';

const openReport = (id) => {
  location.hash = `#/reports/${id}`;
};

// The API has no summary endpoint, so each count is the `total` of a one-row
// query. They follow the search and reason filters, not the status filter.
function useCounts(app, { q, reason }, reload) {
  const [counts, setCounts] = useState(null);
  const run = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const count = (status, forReason) =>
      app.api((token) => listReports(token, { status, reason: forReason, q, limit: 1 })).then((data) => data.total);
    const statuses = Object.keys(STATUSES);

    Promise.all([
      reason && reason !== 'UNSAFE_ADVICE' ? 0 : count('PENDING', 'UNSAFE_ADVICE'),
      ...statuses.map((status) => count(status, reason)),
    ]).then(
      ([unsafePending, ...totals]) => {
        if (cancelled) return;
        const byStatus = Object.fromEntries(statuses.map((status, i) => [status, totals[i]]));
        run.current += 1;
        setCounts({
          byStatus,
          all: totals.reduce((sum, total) => sum + total, 0),
          unsafePending,
          run: run.current, // Replays the queue clip on every load.
        });
        if (!q && !reason) app.setPendingCount(byStatus.PENDING);
      },
      () => {
        if (!cancelled) setCounts({ failed: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [app, q, reason, reload]);

  return counts;
}

function Tile({ tile, counts, selected, onSelect }) {
  const loaded = counts && !counts.failed;
  let number = '…';
  if (counts?.failed) number = '—';
  else if (loaded) number = tile.key ? counts.byStatus[tile.key] : counts.all;

  let subClass = 'sub';
  let sub = tile.sub;
  if (tile.key === 'PENDING' && counts?.failed) sub = 'Counts unavailable';
  else if (tile.key === 'PENDING' && loaded) {
    if (counts.unsafePending) {
      subClass = 'sub alert';
      sub = (
        <>
          <Icon name="alert" size="xs" />
          {counts.unsafePending} unsafe advice
        </>
      );
    } else sub = 'Nothing unsafe waiting';
  }

  return (
    <button type="button" className={`qstat${selected ? ' on' : ''}`} aria-pressed={selected} data-replay onClick={onSelect}>
      <span className="lbl">
        <AnimatedIcon name={tile.anim} />
        {tile.label}
      </span>
      <span className="num">{number}</span>
      <span className={subClass}>{sub}</span>
    </button>
  );
}

function Table({ data, onPage }) {
  const { items, page, limit, total, totalPages } = data;
  // First, last and the pages next to the current one; gaps show as an ellipsis.
  const numbers = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);
  const from = (page - 1) * limit + 1;

  return (
    <>
      <table className="reports">
        <thead>
          <tr>
            <th>Issue ID</th>
            <th>Submitted</th>
            <th>Reason</th>
            <th>Conversation</th>
            <th>User</th>
            <th>Status</th>
            <th>
              <span className="sr">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((report) => (
            <tr
              key={report.id}
              className={isUrgent(report) ? 'flag' : ''}
              tabIndex={0}
              aria-label={`Open report ${shortId(report.id)}`}
              onClick={() => openReport(report.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && event.target === event.currentTarget) openReport(report.id);
              }}
            >
              <td>
                <span className="idc mono" title={report.id}>
                  {shortId(report.id)}
                </span>
              </td>
              <td className="when">
                {relativeDate(report.createdAt)}
                <small>{timeAgo(report.createdAt)}</small>
              </td>
              <td>
                <ReasonChip reason={report.reason} />
              </td>
              <td>
                <span className="conv mono" title={report.sessionId}>
                  {shortId(report.sessionId)}
                </span>
              </td>
              <td className="usr">
                {report.user.username}
                <small>{report.user.email}</small>
              </td>
              <td>
                <StatusPill status={report.status} />
              </td>
              <td>
                <span className="row-link">
                  <Icon name="chevron" />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rcards">
        {items.map((report) => (
          <button
            key={report.id}
            type="button"
            className={`rcard${isUrgent(report) ? ' flag' : ''}`}
            onClick={() => openReport(report.id)}
          >
            <span className="top">
              <span className="idc mono">{shortId(report.id)}</span>
              <StatusPill status={report.status} />
            </span>
            <span>
              <ReasonChip reason={report.reason} />
            </span>
            <span className="meta2">
              <span>{report.user.username}</span>
              <span>·</span>
              <span>{relativeDate(report.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="table-foot">
        <span>
          Showing {from}–{from + items.length - 1} of {total} reports
        </span>
        <div className="pager">
          <button type="button" disabled={page === 1} aria-label="Previous page" onClick={() => onPage(page - 1)}>
            <Icon name="chevron-left" />
          </button>
          {numbers.map((n, i) => (
            <Fragment key={n}>
              {i > 0 && n - numbers[i - 1] > 1 && <span aria-hidden="true">…</span>}
              <button
                type="button"
                className={n === page ? 'on' : undefined}
                aria-current={n === page ? 'page' : undefined}
                aria-label={`Page ${n}`}
                onClick={() => onPage(n)}
              >
                {n}
              </button>
            </Fragment>
          ))}
          <button type="button" disabled={page >= totalPages} aria-label="Next page" onClick={() => onPage(page + 1)}>
            <Icon name="chevron" />
          </button>
        </div>
      </div>
    </>
  );
}

export function ReportList({ app, list }) {
  const { filters, setFilters, remember } = list;
  const [view, setView] = useState({ kind: 'loading' });
  const [busy, setBusy] = useState(true);
  const [stamp, setStamp] = useState('');
  const [reload, setReload] = useState(0);
  const [countReload, setCountReload] = useState(0);
  const [search, setSearch] = useState(filters.q);
  const searchTimer = useRef(undefined);
  const refreshing = useRef(false);
  const counts = useCounts(app, filters, countReload);

  useEffect(() => () => clearTimeout(searchTimer.current), []);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    // Keep the current rows (dimmed) while loading; otherwise show the skeleton.
    setView((current) => (current.kind === 'table' && current.data.items.length ? current : { kind: 'loading' }));

    app
      .api((token) => listReports(token, listParams(filters)))
      .then(
        (data) => {
          if (cancelled) return;
          // The page can empty out after a status change; step back to the last one.
          if (!data.items.length && data.total && filters.page > data.totalPages) {
            setFilters((current) => ({ ...current, page: data.totalPages }));
            return;
          }
          remember(data);
          setStamp(`Updated ${clock(new Date())}`);
          setView({ kind: 'table', data });
          setBusy(false);
          if (refreshing.current) app.toast('Reports are up to date');
          refreshing.current = false;
        },
        (error) => {
          if (cancelled) return;
          refreshing.current = false;
          remember(null);
          setView({ kind: 'error', error });
          setBusy(false);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [app, filters, reload, setFilters, remember]);

  const applyFilters = (changes) => setFilters((current) => ({ ...current, ...changes, page: 1 }));
  const goToPage = (page) => setFilters((current) => ({ ...current, page }));

  function handleSearch(event) {
    const { value } = event.target;
    setSearch(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const q = value.trim();
      if (q !== filters.q) applyFilters({ q });
    }, SEARCH_DELAY_MS);
  }

  function clearFilters() {
    clearTimeout(searchTimer.current);
    setSearch('');
    applyFilters({ status: '', reason: '', q: '' });
    setCountReload((n) => n + 1);
  }

  function refresh() {
    refreshing.current = true;
    setCountReload((n) => n + 1);
    setReload((n) => n + 1);
  }

  function retry() {
    setCountReload((n) => n + 1);
    setReload((n) => n + 1);
  }

  const filtered = Boolean(filters.status || filters.reason || filters.q);
  const activeFilters = [
    filters.status && ['Status', STATUSES[filters.status].label],
    filters.reason && ['Reason', REASONS[filters.reason].label],
    filters.q && ['Search', `“${filters.q}”`],
  ].filter(Boolean);
  const queueReady = counts && !counts.failed;

  return (
    <>
      <div className="view-head rise">
        <div>
          <h1>AI response reports</h1>
          <p>
            Answers that Fixit users flagged as unsafe, wrong or unhelpful. Open a report to read the exchange and set its
            status.
          </p>
        </div>
        <div className="updated">
          <Icon name="history" />
          <span className="stamp">{stamp}</span>
          <button type="button" className="btn btn-line btn-sm" onClick={refresh}>
            <Icon name="refresh" />
            Refresh
          </button>
        </div>
      </div>
      <div className="stats rise d1" role="group" aria-label="Filter by status">
        {TILES.map((tile) => (
          <Tile
            key={tile.key}
            tile={tile}
            counts={counts}
            selected={tile.key === filters.status}
            onSelect={() => applyFilters({ status: tile.key })}
          />
        ))}
      </div>
      <div className="card queue rise d2" hidden={!queueReady}>
        {queueReady && <Clip key={counts.run} content={QueueMix} duration={QUEUE_MIX_FRAMES} counts={counts.byStatus} />}
      </div>
      <div className="card toolbar rise d2">
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            maxLength={254}
            placeholder="Search username, email, or a full report, conversation or AI message ID"
            aria-label="Search reports"
            value={search}
            onChange={handleSearch}
          />
        </label>
        <div className="field-sel">
          <label htmlFor="fReason">Reason</label>
          <select id="fReason" value={filters.reason} onChange={(event) => applyFilters({ reason: event.target.value })}>
            <option value="">All reasons</option>
            {Object.entries(REASONS).map(([key, reason]) => (
              <option key={key} value={key}>
                {reason.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field-sel">
          <label htmlFor="fSort">Sort</label>
          <select id="fSort" value={filters.sort} onChange={(event) => applyFilters({ sort: event.target.value })}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>
      <div className="filter-line" hidden={!activeFilters.length}>
        {activeFilters.length > 0 && (
          <>
            <Icon name="filter" />
            {activeFilters.map(([term, value], i) => (
              <Fragment key={term}>
                {i > 0 && ' · '}
                {`${term}: `}
                <b>{value}</b>
              </Fragment>
            ))}
            <button type="button" className="link" onClick={clearFilters}>
              Clear filters
            </button>
          </>
        )}
      </div>
      <div className="card table-card rise d3" aria-live="polite" aria-busy={busy}>
        {view.kind === 'loading' && (
          <div className="skeleton" role="status" aria-label="Loading reports">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
        )}
        {view.kind === 'error' && (
          <div className="empty" role="alert">
            <span className="em-ico">
              <Icon name="alert" />
            </span>
            <h3>Reports didn’t load</h3>
            <p>{errorText(view.error)}</p>
            <button type="button" className="btn btn-line btn-sm" onClick={retry}>
              Try again
            </button>
          </div>
        )}
        {view.kind === 'table' && view.data.items.length > 0 && <Table data={view.data} onPage={goToPage} />}
        {view.kind === 'table' && !view.data.items.length && (
          <div className="empty">
            <span className="em-ico" data-replay>
              <AnimatedIcon name="searchEmpty" size={48} />
            </span>
            <h3>{filtered ? 'No reports match' : 'No reports yet'}</h3>
            <p>
              {filtered
                ? 'Nothing matches these filters. Check the ID for typos, or clear the filters to see every report.'
                : 'When a user reports an answer in the app, it appears here.'}
            </p>
            {filtered && (
              <button type="button" className="btn btn-line btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
