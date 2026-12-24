// One report: timeline, the user's reason, the reported exchange, the report /
// user / conversation facts and the status form.
import { useEffect, useRef, useState } from 'react';
import { getReport, updateReportStatus } from '../../api/reports.api.js';
import { AnimatedIcon } from '../../components/AnimatedIcon.jsx';
import { Icon } from '../../components/Icon.jsx';
import { ReasonChip, StatusPill } from '../../components/Pills.jsx';
import { Clip } from '../../remotion/Clip.jsx';
import { REPORT_TRAIL_FRAMES, ReportTrail } from '../../remotion/ReportTrail.jsx';
import {
  REASONS,
  SESSION_STATUSES,
  STATUSES,
  VERDICTS,
  clock,
  errorText,
  fullDate,
  relativeDate,
  shortId,
} from '../../utils/format.js';

const TRAIL_GLYPHS = { PENDING: '…', IN_REVIEW: '◎', RESOLVED: '✓', DISMISSED: '–' };

const isChanged = (report) => report.status !== 'PENDING' || report.updatedAt !== report.createdAt;

function trailSteps(report) {
  const { session, userMessage, aiMessage } = report;
  return [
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
}

function CopyButton({ value, label, onCopy }) {
  return (
    <button type="button" className="copy" aria-label={`Copy ${label}`} title={`Copy ${label}`} onClick={() => onCopy(value)}>
      <Icon name="copy" />
    </button>
  );
}

function Row({ term, value, mono, copy, missing, onCopy }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>
        {value ? (
          <>
            <span className={`v${mono ? ' mono' : ''}`}>{value}</span>
            {copy && <CopyButton value={value} label={copy} onCopy={onCopy} />}
          </>
        ) : (
          <span className="v na">{missing}</span>
        )}
      </dd>
    </div>
  );
}

function Explanation({ report }) {
  if (report.reason !== 'OTHER') {
    return (
      <div className="quote none">
        The user picked a preset reason. An explanation is only asked for when they choose Other.
      </div>
    );
  }
  return (
    <div>
      <div className="flabel">User’s explanation</div>
      {report.comment ? (
        <div className="quote">“{report.comment}”</div>
      ) : (
        <div className="quote none">The user chose Other but did not add an explanation (it is optional).</div>
      )}
    </div>
  );
}

function Exchange({ report, onCopy }) {
  const { user, userMessage, aiMessage } = report;
  return (
    <div className="exchange">
      {userMessage ? (
        <>
          <article className="msg user" aria-label="Original user message">
            <div className="mh">
              <span className="role">
                <span className="av">{user.username.slice(0, 2).toUpperCase()}</span>Original user message
              </span>
              <span className="mid">
                ID <span className="mono">{shortId(userMessage.id)}</span>
                <CopyButton value={userMessage.id} label="user message ID" onCopy={onCopy} />
              </span>
            </div>
            <div className="body">{userMessage.content}</div>
            <div className="time">{fullDate(userMessage.createdAt)}</div>
          </article>
          <div className="link-arrow">Fix-It replied</div>
        </>
      ) : (
        <div className="quote none">The message this answer replied to was not recorded.</div>
      )}
      <article className="msg ai" aria-label="Reported AI response">
        <div className="mh">
          <span className="role">
            <span className="av">
              <span className="app-icon">
                <img src="/fixit-icon.png" alt="" />
              </span>
            </span>
            Reported AI response
            <span className="flag-tag">
              <Icon name="flag" size="xs" />
              REPORTED
            </span>
          </span>
          <span className="mid">
            ID <span className="mono">{shortId(aiMessage.id)}</span>
            <CopyButton value={aiMessage.id} label="AI message ID" onCopy={onCopy} />
          </span>
        </div>
        <div className="body">{aiMessage.content}</div>
        <div className="time">{fullDate(aiMessage.createdAt)}</div>
      </article>
    </div>
  );
}

// `onSave(status)` resolves when the change is shown, and rejects if it failed.
function StatusForm({ report, onSave }) {
  const [picked, setPicked] = useState(report.status);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const dialog = useRef(null);
  const changed = picked !== report.status;
  const unsafe = report.reason === 'UNSAFE_ADVICE';

  async function save() {
    setSaving(true);
    setFailure('');
    try {
      await onSave(picked);
    } catch (error) {
      setFailure(`The status was not changed. ${errorText(error)}`);
      setSaving(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!changed) return;
    if (picked !== 'DISMISSED' || !unsafe) {
      save();
      return;
    }
    dialog.current.returnValue = '';
    dialog.current.showModal();
  }

  let label = 'Choose a new status';
  if (saving) label = 'Saving…';
  else if (changed) label = `Change to ${STATUSES[picked].label}`;

  return (
    <>
      <form className="status-form" onSubmit={handleSubmit}>
        <div className="status-now">
          <span className="hint">Current</span>
          <StatusPill status={report.status} large />
        </div>
        <div className="status-opts" role="radiogroup" aria-label="New status">
          {Object.entries(STATUSES).map(([key, status]) => (
            <label key={key} className={`status-opt${key === picked ? ' sel' : ''}`}>
              <input type="radio" name="status" value={key} checked={key === picked} onChange={() => setPicked(key)} />
              <span className="radio" />
              <span>
                <span className="t">
                  <i className={`dot-${key}`} />
                  {status.label}
                </span>
                <span className="d">{status.description}</span>
              </span>
              {key === report.status && <span className="cur">Current</span>}
            </label>
          ))}
        </div>
        <div className="change-note" hidden={!(changed && picked === 'DISMISSED' && unsafe)}>
          <Icon name="alert" />
          This is an unsafe-advice report. You will be asked to confirm.
        </div>
        <div className="status-save">
          <p className="form-error" role="alert" hidden={!failure}>
            {failure}
          </p>
          <button type="submit" className="btn btn-brand" disabled={saving || !changed}>
            {label}
          </button>
          <span className="saved-at">Last changed {isChanged(report) ? fullDate(report.updatedAt) : 'never'}</span>
        </div>
      </form>
      <dialog
        ref={dialog}
        className="dialog"
        role="alertdialog"
        aria-labelledby="dlgTitle"
        aria-describedby="dlgText"
        onClose={() => {
          if (dialog.current.returnValue === 'dismiss') save();
        }}
      >
        <div className="dh">
          <span className="ic">
            <AnimatedIcon name="unsafe" size={32} />
          </span>
          <div>
            <h3 id="dlgTitle">Dismiss an unsafe-advice report?</h3>
            <p id="dlgText">
              The user said this answer could hurt someone. Dismiss it only if you have read the exchange and the advice is
              safe. You can change the status again later.
            </p>
          </div>
        </div>
        <form method="dialog" className="acts">
          <button className="btn btn-line btn-sm" value="cancel">
            Keep current status
          </button>
          <button className="btn btn-danger btn-sm" value="dismiss">
            Dismiss report
          </button>
        </form>
      </dialog>
    </>
  );
}

function ReportBody({ report, onSave, onCopy }) {
  const { session, user } = report;
  const appliance = [session.appliance?.brand, session.appliance?.modelNumber].filter(Boolean).join(' ');
  const chatStatus = [SESSION_STATUSES[session.status], VERDICTS[session.verdict]].filter(Boolean).join(' · ');
  const heading = useRef(null);

  return (
    <>
      <div className="d-title rise d1">
        <h1 ref={heading} tabIndex={-1}>
          Report <span className="mono">{shortId(report.id)}</span>
        </h1>
        <StatusPill status={report.status} large />
        <ReasonChip reason={report.reason} large />
      </div>
      <div className="d-sub rise d1">
        Submitted {fullDate(report.createdAt)} by {user.username}
        {appliance && ` · ${appliance}`}
      </div>
      <div className="d-grid">
        <div className="d-main">
          <section className="card panel rise d2">
            <h2>
              <Icon name="route" />
              What happened
            </h2>
            <Clip content={ReportTrail} duration={REPORT_TRAIL_FRAMES} steps={trailSteps(report)} />
          </section>
          <section className="card panel rise d2">
            <h2>
              <AnimatedIcon name={report.reason === 'UNSAFE_ADVICE' ? 'unsafe' : 'flag'} />
              Why the user reported it
            </h2>
            <div className="feedback">
              <div>
                <div className="flabel">Reason</div>
                <ReasonChip reason={report.reason} large />
              </div>
              <Explanation report={report} />
            </div>
          </section>
          <section className="card panel rise d3">
            <div className="ph">
              <h2>
                <Icon name="chat" />
                The reported exchange
              </h2>
              <span className="hint">
                Conversation <span className="mono">{shortId(session.id)}</span>
                <CopyButton value={session.id} label="conversation ID" onCopy={onCopy} />
              </span>
            </div>
            <Exchange report={report} onCopy={onCopy} />
          </section>
        </div>
        <aside className="d-side">
          <section className="card panel rise d2">
            <h2>
              <Icon name="status" />
              Status
            </h2>
            <StatusForm report={report} onSave={onSave} />
          </section>
          <section className="card panel rise d3">
            <h2>
              <Icon name="flag" />
              Report
            </h2>
            <dl className="kv">
              <Row term="Issue ID" value={report.id} mono copy="issue ID" onCopy={onCopy} />
              <Row term="Submitted" value={fullDate(report.createdAt)} />
              <Row term="Reason" value={REASONS[report.reason].label} />
            </dl>
          </section>
          <section className="card panel rise d3">
            <h2>
              <Icon name="user" />
              User
            </h2>
            <dl className="kv">
              <Row term="Username" value={user.username} />
              <Row term="Email" value={user.email} copy="email" onCopy={onCopy} />
              <Row term="User ID" value={user.id} mono copy="user ID" onCopy={onCopy} />
            </dl>
          </section>
          <section className="card panel rise d4">
            <h2>
              <Icon name="appliance" />
              Conversation
            </h2>
            <dl className="kv">
              <Row term="Conversation ID" value={session.id} mono copy="conversation ID" onCopy={onCopy} />
              <Row term="Appliance" value={appliance} missing="Not recorded" />
              <Row term="Symptom" value={session.symptom} missing="Not recorded" />
              <Row term="Error code" value={session.errorCode} mono missing="None entered" />
              <Row term="Chat status" value={chatStatus} />
              <Row term="Started" value={fullDate(session.createdAt)} />
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

// Remounted for each report id (see Dashboard).
export function ReportDetail({ id, app, list }) {
  // { report, version } | { error } | {} while loading
  const [state, setState] = useState({});
  const [around, setAround] = useState({ previous: null, next: null });
  const [attempt, setAttempt] = useState(0);
  const body = useRef(null);
  const shown = useRef(false);
  const focusHeading = useRef(false);
  const { neighbours, showPage } = list;

  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    neighbours(id).then((found) => {
      if (!cancelled) setAround(found);
    });
    return () => {
      cancelled = true;
    };
  }, [id, neighbours]);

  useEffect(() => {
    let cancelled = false;
    setState({});
    app
      .api((token) => getReport(token, id))
      .then(
        (report) => {
          if (cancelled) return;
          focusHeading.current = true;
          setState({ report, version: 0 });
        },
        (error) => {
          if (!cancelled) setState({ error });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [id, app, attempt]);

  useEffect(() => {
    if (!state.report || !focusHeading.current) return;
    focusHeading.current = false;
    body.current.querySelector('h1').focus({ preventScroll: true });
  }, [state]);

  async function save(status) {
    let saved;
    try {
      saved = await app.api((token) => updateReportStatus(token, id, status));
    } catch (error) {
      if (shown.current) throw error;
      return;
    }

    let fresh = null;
    try {
      fresh = await app.api((token) => getReport(token, id));
    } catch {
      // The change is saved; the PATCH response is applied below.
    }
    app.toast(`Status changed to ${STATUSES[saved.status].label}`);
    if (!shown.current) return;
    setState((current) => ({
      report: fresh ?? { ...current.report, status: saved.status, updatedAt: saved.updatedAt },
      version: current.version + 1,
    }));
  }

  function copy(value) {
    navigator.clipboard.writeText(value).then(
      () => app.toast('Copied', 'copied'),
      () => app.toast('Couldn’t copy', 'unsafe'),
    );
  }

  function step(direction) {
    const found = around[direction];
    if (found.page) showPage(found.page);
    location.hash = `#/reports/${found.id}`;
  }

  const { report, version, error } = state;
  const missing = error?.status === 404 || error?.status === 400;

  return (
    <>
      <div className="crumbs rise">
        <a className="btn btn-line btn-sm" href="#/reports">
          <Icon name="chevron-left" />
          All reports
        </a>
        <div className="nav2">
          <button
            type="button"
            className="btn btn-line btn-sm"
            aria-label="Previous report"
            disabled={!around.previous?.id}
            onClick={() => step('previous')}
          >
            <Icon name="chevron-left" />
            <span className="lbl">Previous</span>
          </button>
          <button
            type="button"
            className="btn btn-line btn-sm"
            aria-label="Next report"
            disabled={!around.next?.id}
            onClick={() => step('next')}
          >
            <span className="lbl">Next</span>
            <Icon name="chevron" />
          </button>
        </div>
      </div>
      <div className="d-body" ref={body}>
        {!report && !error && (
          <div className="card skeleton" role="status" aria-label="Loading report" style={{ marginTop: 24 }}>
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
        )}
        {error && (
          <div className="card empty" role="alert" style={{ marginTop: 24 }}>
            <span className="em-ico">
              <Icon name="alert" />
            </span>
            <h3>{missing ? 'Report not found' : 'The report didn’t load'}</h3>
            <p>{missing ? 'It may have been removed with the user’s conversation.' : errorText(error)}</p>
            {!missing && (
              <button type="button" className="btn btn-line btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            )}
          </div>
        )}
        {report && <ReportBody key={version} report={report} onSave={save} onCopy={copy} />}
      </div>
    </>
  );
}
