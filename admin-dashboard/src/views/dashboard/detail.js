// One report: timeline, the user's reason, the reported exchange, the report /
// user / conversation facts and the status form.
import { getReport, updateReportStatus } from '../../api/reports.api.js';
import { animation, mountAnimations } from '../../utils/admin-animations.js';
import {
  REASONS,
  SESSION_STATUSES,
  STATUSES,
  VERDICTS,
  clock,
  errorText,
  escapeHtml,
  fullDate,
  reasonChip,
  relativeDate,
  shortId,
  statusPill,
} from '../../utils/format.js';
import { icon } from '../../utils/icons.js';
import { prefersReducedMotion } from '../../utils/motion.js';

const TRAIL_GLYPHS = { PENDING: '…', IN_REVIEW: '◎', RESOLVED: '✓', DISMISSED: '–' };

const copyButton = (value, label) =>
  `<button type="button" class="copy" data-copy="${escapeHtml(value)}" aria-label="Copy ${label}" title="Copy ${label}">${icon('copy')}</button>`;

const row = (term, value, { mono, copy, missing } = {}) => `
  <div><dt>${term}</dt><dd>${
    value
      ? `<span class="v${mono ? ' mono' : ''}">${escapeHtml(value)}</span>${copy ? copyButton(value, copy) : ''}`
      : `<span class="v na">${missing}</span>`
  }</dd></div>`;

const isChanged = (report) => report.status !== 'PENDING' || report.updatedAt !== report.createdAt;

function trail(report) {
  const { session, userMessage, aiMessage } = report;
  const steps = [
    { label: 'Chat started', time: relativeDate(session.createdAt), glyph: '●', tone: '' },
    userMessage && { label: 'User asked', time: clock(new Date(userMessage.createdAt)), glyph: '?', tone: '' },
    { label: 'AI answered', time: clock(new Date(aiMessage.createdAt)), glyph: 'AI', tone: '' },
    { label: 'Reported', time: relativeDate(report.createdAt), glyph: '!', tone: 'error' },
    {
      label: STATUSES[report.status].label,
      time: report.status === 'PENDING' ? 'Waiting' : relativeDate(report.updatedAt),
      glyph: TRAIL_GLYPHS[report.status],
      tone: report.status,
    },
  ].filter(Boolean);
  return `<ol class="trail">${steps
    .map(
      (step) =>
        `<li class="${step.tone}"><span class="stop" aria-hidden="true">${step.glyph}</span><b>${step.label}</b><small>${step.time}</small></li>`,
    )
    .join('')}</ol>`;
}

function explanation(report) {
  if (report.reason !== 'OTHER') {
    return '<div class="quote none">The user picked a preset reason. An explanation is only asked for when they choose Other.</div>';
  }
  const text = report.comment
    ? `<div class="quote">“${escapeHtml(report.comment)}”</div>`
    : '<div class="quote none">The user chose Other but did not add an explanation (it is optional).</div>';
  return `<div><div class="flabel">User’s explanation</div>${text}</div>`;
}

function exchange({ user, userMessage, aiMessage }) {
  const question = userMessage
    ? `<article class="msg user" aria-label="Original user message">
        <div class="mh"><span class="role"><span class="av">${escapeHtml(user.username.slice(0, 2).toUpperCase())}</span>Original user message</span>
          <span class="mid">ID <span class="mono">${shortId(userMessage.id)}</span>${copyButton(userMessage.id, 'user message ID')}</span></div>
        <div class="body">${escapeHtml(userMessage.content)}</div><div class="time">${fullDate(userMessage.createdAt)}</div>
      </article>
      <div class="link-arrow">Fix-It replied</div>`
    : '<div class="quote none">The message this answer replied to was not recorded.</div>';
  return `${question}
    <article class="msg ai" aria-label="Reported AI response">
      <div class="mh"><span class="role"><span class="av"><span class="app-icon"><img src="/fixit-icon.png" alt="" /></span></span>Reported AI response<span class="flag-tag">${icon('flag', 'xs')}REPORTED</span></span>
        <span class="mid">ID <span class="mono">${shortId(aiMessage.id)}</span>${copyButton(aiMessage.id, 'AI message ID')}</span></div>
      <div class="body">${escapeHtml(aiMessage.content)}</div><div class="time">${fullDate(aiMessage.createdAt)}</div>
    </article>`;
}

function statusForm(report) {
  const options = Object.entries(STATUSES).map(([key, status]) => {
    const isCurrent = key === report.status;
    return `<label class="status-opt${isCurrent ? ' sel' : ''}">
      <input type="radio" name="status" value="${key}"${isCurrent ? ' checked' : ''} /><span class="radio"></span>
      <span><span class="t"><i class="dot-${key}"></i>${status.label}</span><span class="d">${status.description}</span></span>
      ${isCurrent ? '<span class="cur">Current</span>' : ''}</label>`;
  });
  return `
    <form class="status-form">
      <div class="status-now"><span class="hint">Current</span>${statusPill(report.status, true)}</div>
      <div class="status-opts" role="radiogroup" aria-label="New status">${options.join('')}</div>
      <div class="change-note" hidden>${icon('alert')}This is an unsafe-advice report. You will be asked to confirm.</div>
      <div class="status-save">
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-brand" disabled>Choose a new status</button>
        <span class="saved-at">Last changed ${isChanged(report) ? fullDate(report.updatedAt) : 'never'}</span>
      </div>
    </form>`;
}

function page(report) {
  const { session, user } = report;
  const appliance = [session.appliance?.brand, session.appliance?.modelNumber].filter(Boolean).join(' ');
  const chatStatus = [SESSION_STATUSES[session.status], VERDICTS[session.verdict]].filter(Boolean).join(' · ');
  return `
    <div class="d-title rise d1">
      <h1 tabindex="-1">Report <span class="mono">${shortId(report.id)}</span></h1>${statusPill(report.status, true)}${reasonChip(report.reason, true)}
    </div>
    <div class="d-sub rise d1">Submitted ${fullDate(report.createdAt)} by ${escapeHtml(user.username)}${appliance ? ` · ${escapeHtml(appliance)}` : ''}</div>
    <div class="d-grid">
      <div class="d-main">
        <section class="card panel rise d2"><h2>${icon('route')}What happened</h2>${trail(report)}</section>
        <section class="card panel rise d2"><h2>${animation(report.reason === 'UNSAFE_ADVICE' ? 'unsafe' : 'flag')}Why the user reported it</h2>
          <div class="feedback"><div><div class="flabel">Reason</div>${reasonChip(report.reason, true)}</div>${explanation(report)}</div>
        </section>
        <section class="card panel rise d3"><div class="ph"><h2>${icon('chat')}The reported exchange</h2>
            <span class="hint">Conversation <span class="mono">${shortId(session.id)}</span>${copyButton(session.id, 'conversation ID')}</span></div>
          <div class="exchange">${exchange(report)}</div>
        </section>
      </div>
      <aside class="d-side">
        <section class="card panel rise d2"><h2>${icon('status')}Status</h2>${statusForm(report)}</section>
        <section class="card panel rise d3"><h2>${icon('flag')}Report</h2><dl class="kv">
          ${row('Issue ID', report.id, { mono: true, copy: 'issue ID' })}
          ${row('Submitted', fullDate(report.createdAt))}
          ${row('Reason', REASONS[report.reason].label)}
        </dl></section>
        <section class="card panel rise d3"><h2>${icon('user')}User</h2><dl class="kv">
          ${row('Username', user.username)}
          ${row('Email', user.email, { copy: 'email' })}
          ${row('User ID', user.id, { mono: true, copy: 'user ID' })}
        </dl></section>
        <section class="card panel rise d4"><h2>${icon('appliance')}Conversation</h2><dl class="kv">
          ${row('Conversation ID', session.id, { mono: true, copy: 'conversation ID' })}
          ${row('Appliance', appliance, { missing: 'Not recorded' })}
          ${row('Symptom', session.symptom, { missing: 'Not recorded' })}
          ${row('Error code', session.errorCode, { mono: true, missing: 'None entered' })}
          ${row('Chat status', chatStatus)}
          ${row('Started', fullDate(session.createdAt))}
        </dl></section>
      </aside>
    </div>
    <dialog class="dialog" role="alertdialog" aria-labelledby="dlgTitle" aria-describedby="dlgText">
      <div class="dh"><span class="ic">${animation('unsafe', 32)}</span>
        <div><h3 id="dlgTitle">Dismiss an unsafe-advice report?</h3>
          <p id="dlgText">The user said this answer could hurt someone. Dismiss it only if you have read the exchange and the advice is safe. You can change the status again later.</p></div></div>
      <form method="dialog" class="acts">
        <button class="btn btn-line btn-sm" value="cancel" autofocus>Keep current status</button>
        <button class="btn btn-danger btn-sm" value="dismiss">Dismiss report</button>
      </form>
    </dialog>`;
}

export function createDetailView(app, list) {
  let report = null;
  let around = { previous: null, next: null };
  // Changes whenever another report (or the list) takes over the screen.
  let run = 0;
  let body = null;

  const current = (token) => token === run && Boolean(body?.isConnected);
  const submitButton = () => body.querySelector('.status-form [type="submit"]');

  function renderNav() {
    for (const button of app.main.querySelectorAll('[data-step]')) {
      button.disabled = !around[button.dataset.step]?.id;
    }
  }

  function renderReport() {
    body.innerHTML = page(report);
    mountAnimations(body);
    if (prefersReducedMotion()) return;
    body.querySelectorAll('.trail li').forEach((step, i) => {
      step.animate(
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 300, delay: i * 150, fill: 'backwards' },
      );
    });
  }

  function renderError(error) {
    const missing = error.status === 404 || error.status === 400;
    body.innerHTML = `
      <div class="card empty" role="alert" style="margin-top:24px"><span class="em-ico">${icon('alert')}</span>
        <h3>${missing ? 'Report not found' : 'The report didn’t load'}</h3>
        <p>${missing ? 'It may have been removed with the user’s conversation.' : errorText(error)}</p>
        ${missing ? '' : '<button type="button" class="btn btn-line btn-sm" data-act="retry-report">Try again</button>'}</div>`;
  }

  async function load(id) {
    const token = ++run;
    report = null;
    around = { previous: null, next: null };
    body.innerHTML = `<div class="card skeleton" role="status" aria-label="Loading report" style="margin-top:24px">${'<span></span>'.repeat(6)}</div>`;
    renderNav();

    list.neighbours(id).then((found) => {
      if (!current(token)) return;
      around = found;
      renderNav();
    });

    try {
      const data = await app.api((accessToken) => getReport(accessToken, id));
      if (!current(token)) return;
      report = data;
      renderReport();
      body.querySelector('h1').focus({ preventScroll: true });
    } catch (error) {
      if (current(token)) renderError(error);
    }
  }

  function show(id) {
    app.main.innerHTML = `
      <div class="crumbs rise">
        <a class="btn btn-line btn-sm" href="#/reports">${icon('chevron-left')}All reports</a>
        <div class="nav2">
          <button type="button" class="btn btn-line btn-sm" data-step="previous" aria-label="Previous report">${icon('chevron-left')}<span class="lbl">Previous</span></button>
          <button type="button" class="btn btn-line btn-sm" data-step="next" aria-label="Next report"><span class="lbl">Next</span>${icon('chevron')}</button>
        </div>
      </div>
      <div class="d-body"></div>`;
    body = app.main.querySelector('.d-body');
    body.dataset.id = id;
    load(id);
  }

  async function save(status) {
    const token = run;
    const { id } = report;
    const button = submitButton();
    const errorNode = body.querySelector('.form-error');
    button.disabled = true;
    button.textContent = 'Saving…';
    errorNode.hidden = true;

    let saved;
    try {
      saved = await app.api((accessToken) => updateReportStatus(accessToken, id, status));
    } catch (error) {
      if (!current(token)) return;
      errorNode.textContent = `The status was not changed. ${errorText(error)}`;
      errorNode.hidden = false;
      button.disabled = false;
      button.textContent = `Change to ${STATUSES[status].label}`;
      return;
    }

    let fresh = null;
    try {
      fresh = await app.api((accessToken) => getReport(accessToken, id));
    } catch {
      // The change is saved; the PATCH response is applied below.
    }
    app.toast(`Status changed to ${STATUSES[saved.status].label}`);
    if (!current(token)) return;
    report = fresh ?? { ...report, status: saved.status, updatedAt: saved.updatedAt };
    renderReport();
  }

  app.main.addEventListener('click', (event) => {
    if (!body?.isConnected) return;
    const target = event.target.closest('[data-step], [data-copy], [data-act="retry-report"]');
    if (!target || target.disabled) return;

    if (target.dataset.step) {
      const found = around[target.dataset.step];
      if (found.page) list.usePage(found.page);
      location.hash = `#/reports/${found.id}`;
    } else if (target.dataset.copy !== undefined) {
      navigator.clipboard.writeText(target.dataset.copy).then(
        () => app.toast('Copied', 'copied'),
        () => app.toast('Couldn’t copy', 'unsafe'),
      );
    } else {
      load(body.dataset.id);
    }
  });

  app.main.addEventListener('change', (event) => {
    if (event.target.name !== 'status' || !report) return;
    const picked = event.target.value;
    const changed = picked !== report.status;
    body.querySelectorAll('.status-opt').forEach((option) => {
      option.classList.toggle('sel', option.contains(event.target));
    });
    submitButton().disabled = !changed;
    submitButton().textContent = changed ? `Change to ${STATUSES[picked].label}` : 'Choose a new status';
    body.querySelector('.change-note').hidden = !(
      changed && picked === 'DISMISSED' && report.reason === 'UNSAFE_ADVICE'
    );
  });

  app.main.addEventListener('submit', (event) => {
    if (!event.target.matches('.status-form')) return;
    event.preventDefault();
    const status = new FormData(event.target).get('status');
    if (status === report.status) return;
    if (status !== 'DISMISSED' || report.reason !== 'UNSAFE_ADVICE') {
      save(status);
      return;
    }
    const token = run;
    const dialog = body.querySelector('dialog');
    dialog.returnValue = '';
    dialog.addEventListener(
      'close',
      () => {
        if (current(token) && dialog.returnValue === 'dismiss') save(status);
      },
      { once: true },
    );
    dialog.showModal();
  });

  return {
    show,
    hide() {
      run += 1;
      body = null;
    },
  };
}
