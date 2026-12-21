// Reports overview: status tiles (also the status filter), queue bar, search,
// reason filter, sort and the paged table. Filtering and paging are server-side.
import { listReports } from '../../api/reports.api.js';
import { animation, mountAnimations } from '../../utils/admin-animations.js';
import {
  REASONS,
  STATUSES,
  clock,
  errorText,
  escapeHtml,
  reasonChip,
  relativeDate,
  shortId,
  statusPill,
  timeAgo,
} from '../../utils/format.js';
import { icon } from '../../utils/icons.js';
import { renderQueue } from './queue.js';

const PAGE_SIZE = 8;
const SEARCH_DELAY_MS = 400;

const TILES = [
  { key: '', label: 'All reports', anim: 'all', sub: 'Every status' },
  { key: 'PENDING', label: 'Pending', anim: 'pending', sub: 'Waiting for review' },
  { key: 'IN_REVIEW', label: 'In review', anim: 'review', sub: 'Being checked' },
  { key: 'RESOLVED', label: 'Resolved', anim: 'resolved', sub: 'Problem handled' },
  { key: 'DISMISSED', label: 'Dismissed', anim: 'dismissed', sub: 'No action needed' },
];

const isUrgent = (report) => report.status === 'PENDING' && report.reason === 'UNSAFE_ADVICE';

export function createListView(app) {
  // Kept while a report is open, so returning restores the same filters and page.
  const state = { status: '', reason: '', q: '', sort: 'newest', page: 1 };
  // The last page of results, used by the details screen for Previous / Next.
  let result = null;
  // Each load takes a number; a response for an older one is ignored.
  let pageRun = 0;
  let countRun = 0;
  let searchTimer;
  let nodes = null;

  const params = () => ({ ...state, limit: PAGE_SIZE });
  // The list is on screen only while its table is still attached.
  const visible = () => Boolean(nodes?.table.isConnected);

  function show() {
    app.main.innerHTML = `
      <div class="view-head rise">
        <div><h1>AI response reports</h1><p>Answers that Fixit users flagged as unsafe, wrong or unhelpful. Open a report to read the exchange and set its status.</p></div>
        <div class="updated">${icon('history')}<span class="stamp"></span><button type="button" class="btn btn-line btn-sm" data-act="refresh">${icon('refresh')}Refresh</button></div>
      </div>
      <div class="stats rise d1" role="group" aria-label="Filter by status">
        ${TILES.map(
          (tile) => `<button type="button" class="qstat" data-status="${tile.key}" data-replay>
            <span class="lbl">${animation(tile.anim)}${tile.label}</span>
            <span class="num">…</span>
            <span class="sub">${tile.sub}</span></button>`,
        ).join('')}
      </div>
      <div class="card queue rise d2" hidden></div>
      <div class="card toolbar rise d2">
        <label class="search">${icon('search')}<input type="search" maxlength="254" placeholder="Search username, email, or a full report, conversation or AI message ID" aria-label="Search reports" /></label>
        <div class="field-sel"><label for="fReason">Reason</label><select id="fReason">
          <option value="">All reasons</option>${Object.entries(REASONS)
            .map(([key, reason]) => `<option value="${key}">${reason.label}</option>`)
            .join('')}</select></div>
        <div class="field-sel"><label for="fSort">Sort</label><select id="fSort">
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div>
      </div>
      <div class="filter-line" hidden></div>
      <div class="card table-card rise d3" aria-live="polite"></div>`;

    const view = app.main;
    nodes = {
      stamp: view.querySelector('.stamp'),
      tiles: [...view.querySelectorAll('.qstat')],
      queue: view.querySelector('.queue'),
      search: view.querySelector('.search input'),
      reason: view.querySelector('#fReason'),
      filters: view.querySelector('.filter-line'),
      table: view.querySelector('.table-card'),
    };
    nodes.search.value = state.q;
    nodes.reason.value = state.reason;
    view.querySelector('#fSort').value = state.sort;
    mountAnimations(view);
    loadCounts();
    loadPage();
  }

  // The API has no summary endpoint, so each count is the `total` of a one-row
  // query. They follow the search and reason filters, not the status filter.
  async function loadCounts() {
    const run = ++countRun;
    const { q, reason } = state;
    const count = (status, forReason) =>
      app.api((token) => listReports(token, { status, reason: forReason, q, limit: 1 })).then((data) => data.total);
    const statuses = Object.keys(STATUSES);

    try {
      const [unsafePending, ...totals] = await Promise.all([
        reason && reason !== 'UNSAFE_ADVICE' ? 0 : count('PENDING', 'UNSAFE_ADVICE'),
        ...statuses.map((status) => count(status, reason)),
      ]);
      if (run !== countRun || !visible()) return;

      const counts = Object.fromEntries(statuses.map((status, i) => [status, totals[i]]));
      const all = totals.reduce((sum, total) => sum + total, 0);
      nodes.tiles.forEach((tile) => {
        tile.querySelector('.num').textContent = tile.dataset.status ? counts[tile.dataset.status] : all;
      });
      const pendingSub = nodes.tiles[1].querySelector('.sub');
      pendingSub.classList.toggle('alert', unsafePending > 0);
      pendingSub.innerHTML = unsafePending ? `${icon('alert', 'xs')}${unsafePending} unsafe advice` : 'Nothing unsafe waiting';
      nodes.queue.hidden = false;
      renderQueue(nodes.queue, counts);
      if (!q && !reason) app.setPendingCount(counts.PENDING);
    } catch {
      if (run !== countRun || !visible()) return;
      nodes.tiles.forEach((tile) => {
        tile.querySelector('.num').textContent = '—';
      });
      nodes.tiles[1].querySelector('.sub').textContent = 'Counts unavailable';
      nodes.queue.hidden = true;
    }
  }

  async function loadPage() {
    const run = ++pageRun;
    renderFilters();
    nodes.table.setAttribute('aria-busy', 'true');
    if (!nodes.table.querySelector('.reports')) {
      nodes.table.innerHTML = `<div class="skeleton" role="status" aria-label="Loading reports">${'<span></span>'.repeat(5)}</div>`;
    }

    try {
      const data = await app.api((token) => listReports(token, params()));
      if (run !== pageRun || !visible()) return;
      // The page can empty out after a status change; step back to the last one.
      if (!data.items.length && data.total && state.page > data.totalPages) {
        state.page = data.totalPages;
        await loadPage();
        return;
      }
      result = data;
      nodes.stamp.textContent = `Updated ${clock(new Date())}`;
      renderTable();
    } catch (error) {
      if (run !== pageRun || !visible()) return;
      result = null;
      nodes.table.innerHTML = `
        <div class="empty" role="alert"><span class="em-ico">${icon('alert')}</span><h3>Reports didn’t load</h3>
          <p>${errorText(error)}</p><button type="button" class="btn btn-line btn-sm" data-act="retry">Try again</button></div>`;
    }
    nodes.table.setAttribute('aria-busy', 'false');
  }

  function renderFilters() {
    nodes.tiles.forEach((tile) => {
      const on = tile.dataset.status === state.status;
      tile.classList.toggle('on', on);
      tile.setAttribute('aria-pressed', String(on));
    });
    const active = [];
    if (state.status) active.push(`Status: <b>${STATUSES[state.status].label}</b>`);
    if (state.reason) active.push(`Reason: <b>${REASONS[state.reason].label}</b>`);
    if (state.q) active.push(`Search: <b>“${escapeHtml(state.q)}”</b>`);
    nodes.filters.hidden = !active.length;
    nodes.filters.innerHTML = active.length
      ? `${icon('filter')}${active.join(' · ')}<button type="button" class="link" data-act="clear">Clear filters</button>`
      : '';
  }

  function renderTable() {
    const { items, page, limit, total, totalPages } = result;

    if (!items.length) {
      const filtered = state.status || state.reason || state.q;
      nodes.table.innerHTML = `
        <div class="empty"><span class="em-ico" data-replay>${animation('searchEmpty', 48)}</span>
          <h3>${filtered ? 'No reports match' : 'No reports yet'}</h3>
          <p>${filtered ? 'Nothing matches these filters. Check the ID for typos, or clear the filters to see every report.' : 'When a user reports an answer in the app, it appears here.'}</p>
          ${filtered ? '<button type="button" class="btn btn-line btn-sm" data-act="clear">Clear filters</button>' : ''}</div>`;
      mountAnimations(nodes.table);
      return;
    }

    const rows = items.map(
      (report) => `
        <tr class="${isUrgent(report) ? 'flag' : ''}" data-open="${escapeHtml(report.id)}" tabindex="0" aria-label="Open report ${shortId(report.id)}">
          <td><span class="idc mono" title="${escapeHtml(report.id)}">${shortId(report.id)}</span></td>
          <td class="when">${relativeDate(report.createdAt)}<small>${timeAgo(report.createdAt)}</small></td>
          <td>${reasonChip(report.reason)}</td>
          <td><span class="conv mono" title="${escapeHtml(report.sessionId)}">${shortId(report.sessionId)}</span></td>
          <td class="usr">${escapeHtml(report.user.username)}<small>${escapeHtml(report.user.email)}</small></td>
          <td>${statusPill(report.status)}</td>
          <td><span class="row-link">${icon('chevron')}</span></td>
        </tr>`,
    );
    const cards = items.map(
      (report) => `
        <button type="button" class="rcard${isUrgent(report) ? ' flag' : ''}" data-open="${escapeHtml(report.id)}">
          <span class="top"><span class="idc mono">${shortId(report.id)}</span>${statusPill(report.status)}</span>
          <span>${reasonChip(report.reason)}</span>
          <span class="meta2"><span>${escapeHtml(report.user.username)}</span><span>·</span><span>${relativeDate(report.createdAt)}</span></span>
        </button>`,
    );

    // First, last and the pages next to the current one; gaps show as an ellipsis.
    const numbers = [...new Set([1, page - 1, page, page + 1, totalPages])]
      .filter((n) => n >= 1 && n <= totalPages)
      .sort((a, b) => a - b);
    const pager = numbers.map((n, i) => {
      const gap = i && n - numbers[i - 1] > 1 ? '<span aria-hidden="true">…</span>' : '';
      const current = n === page ? ' class="on" aria-current="page"' : '';
      return `${gap}<button type="button" data-page="${n}" aria-label="Page ${n}"${current}>${n}</button>`;
    });
    const from = (page - 1) * limit + 1;

    nodes.table.innerHTML = `
      <table class="reports">
        <thead><tr><th>Issue ID</th><th>Submitted</th><th>Reason</th><th>Conversation</th><th>User</th><th>Status</th><th><span class="sr">Open</span></th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      <div class="rcards">${cards.join('')}</div>
      <div class="table-foot"><span>Showing ${from}–${from + items.length - 1} of ${total} reports</span>
        <div class="pager">
          <button type="button" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''} aria-label="Previous page">${icon('chevron-left')}</button>
          ${pager.join('')}
          <button type="button" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''} aria-label="Next page">${icon('chevron')}</button>
        </div>
      </div>`;
  }

  function applyFilters(changes, { counts = false } = {}) {
    Object.assign(state, changes, { page: 1 });
    if (counts) loadCounts();
    loadPage();
  }

  app.main.addEventListener('click', async (event) => {
    if (!visible()) return;
    const target = event.target.closest('[data-open], [data-status], [data-page], [data-act]');
    if (!target || target.disabled) return;
    const { open, status, page, act } = target.dataset;

    if (open) location.hash = `#/reports/${open}`;
    else if (status !== undefined) applyFilters({ status });
    else if (page) {
      state.page = Number(page);
      loadPage();
    } else if (act === 'clear') {
      clearTimeout(searchTimer);
      nodes.search.value = '';
      nodes.reason.value = '';
      applyFilters({ status: '', reason: '', q: '' }, { counts: true });
    } else if (act === 'refresh' || act === 'retry') {
      loadCounts();
      await loadPage();
      if (act === 'refresh' && result && visible()) app.toast('Reports are up to date');
    }
  });

  app.main.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.matches('tr[data-open]')) {
      location.hash = `#/reports/${event.target.dataset.open}`;
    }
  });

  app.main.addEventListener('change', (event) => {
    if (event.target.id === 'fReason') applyFilters({ reason: event.target.value }, { counts: true });
    if (event.target.id === 'fSort') applyFilters({ sort: event.target.value });
  });

  app.main.addEventListener('input', (event) => {
    if (!visible() || event.target !== nodes.search) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (!visible()) return;
      const q = nodes.search.value.trim();
      if (q !== state.q) applyFilters({ q }, { counts: true });
    }, SEARCH_DELAY_MS);
  });

  return {
    show,
    // The reports before and after `id`, fetching the next page at a page edge.
    async neighbours(id) {
      const index = result?.items.findIndex((item) => item.id === id) ?? -1;
      if (index < 0) return { previous: null, next: null };
      const { items, page, totalPages } = result;
      const across = async (target, pick) => {
        if (target < 1 || target > totalPages) return null;
        try {
          const data = await app.api((token) => listReports(token, { ...params(), page: target }));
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
    usePage(data) {
      result = data;
      state.page = data.page;
    },
  };
}
