// Signed-in shell: top bar, hash routing between the list and one report, the
// toast, and the single place where an expired session returns to sign-in.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { listReports } from '../../api/reports.api.js';
import { clearSession, getToken, signOut } from '../../auth/auth.js';
import { AnimatedIcon } from '../../components/AnimatedIcon.jsx';
import { Icon } from '../../components/Icon.jsx';
import { useReportId } from '../../hooks/useHashRoute.js';
import { useReportList } from '../../hooks/useReportList.js';
import { ReportDetail } from './ReportDetail.jsx';
import { ReportList } from './ReportList.jsx';

export function Dashboard({ admin, onSignedOut }) {
  const id = useReportId();
  const [pendingCount, setPendingCount] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', anim: null, key: 0 });
  const toastTimer = useRef(undefined);
  const active = useRef(true);
  const signedOut = useRef(onSignedOut);

  useLayoutEffect(() => {
    active.current = true;
    signedOut.current = onSignedOut;
    return () => {
      active.current = false;
      clearTimeout(toastTimer.current);
    };
  }, [onSignedOut]);

  const leave = useCallback(() => {
    if (!active.current) return;
    active.current = false;
    signedOut.current();
  }, []);

  const app = useMemo(
    () => ({
      // Runs `call(token)`. A 401 ends the session; the caller's promise then never
      // settles, so nothing renders over the sign-in screen.
      async api(call) {
        if (active.current) {
          try {
            const data = await call(getToken());
            if (active.current) return data;
          } catch (error) {
            if (active.current && error.status !== 401) throw error;
            if (active.current) {
              clearSession();
              leave();
            }
          }
        }
        return new Promise(() => {});
      },
      setPendingCount,
      toast(message, anim = 'saved') {
        setToast((current) => ({ show: true, message, anim, key: current.key + 1 }));
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast((current) => ({ ...current, show: false })), 2400);
      },
    }),
    [leave],
  );

  const list = useReportList(app);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = id ? 'Fixit — Report details' : 'Fixit — AI response reports';
  }, [id]);

  // A report opened directly has no list behind it to supply the badge.
  const openedOnReport = useRef(Boolean(id));
  useEffect(() => {
    if (!openedOnReport.current) return;
    app
      .api((token) => listReports(token, { status: 'PENDING', limit: 1 }))
      .then(({ total }) => setPendingCount(total))
      .catch(() => {});
  }, [app]);

  function handleSignOut() {
    // signOut drops the local token first, so a failed call still signs out here.
    signOut().catch((error) => console.warn('Server logout failed:', error.code));
    history.replaceState(null, '', location.pathname);
    leave();
  }

  return (
    <div className="dash">
      <header className="topbar">
        <div className="brandmark">
          <span className="app-icon">
            <img src="/fixit-icon.png" alt="" />
          </span>
          <b>Fixit</b>
          <span className="tag">ADMIN</span>
        </div>
        <nav className="topnav" aria-label="Admin sections">
          <a href="#/reports" aria-current="page">
            AI reports
            <span className="count" hidden={pendingCount === null}>
              {pendingCount}
            </span>
          </a>
        </nav>
        <span className="sp" />
        <div className="who-admin">
          <span className="avatar">{admin.email.slice(0, 2).toUpperCase()}</span>
          <span className="nm">
            {admin.email}
            <small>Admin</small>
          </span>
          <button type="button" className="ghost-icon signout" aria-label="Sign out" title="Sign out" onClick={handleSignOut}>
            <Icon name="signout" />
          </button>
        </div>
      </header>
      <main className="main">
        {id ? <ReportDetail key={id} id={id} app={app} list={list} /> : <ReportList app={app} list={list} />}
      </main>
      <div className={`toast${toast.show ? ' show' : ''}`} role="status" aria-live="polite">
        {toast.anim && (
          <>
            <AnimatedIcon key={toast.key} name={toast.anim} />
            <span>{toast.message}</span>
          </>
        )}
      </div>
    </div>
  );
}
