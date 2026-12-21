// Signed-in shell: top bar, hash routing between the list and one report, the
// toast, and the single place where an expired session returns to sign-in.
import { listReports } from '../../api/reports.api.js';
import { clearSession, getToken, signOut } from '../../auth/auth.js';
import { animation, mountAnimations } from '../../utils/admin-animations.js';
import { escapeHtml } from '../../utils/format.js';
import { icon } from '../../utils/icons.js';
import { createDetailView } from './detail.js';
import { createListView } from './list.js';

const DETAIL_HASH = /^#\/reports\/([0-9a-f-]{36})$/i;

export function renderDashboard(root, admin, { onSignedOut }) {
  const initials = admin.email.slice(0, 2).toUpperCase();
  root.innerHTML = `
    <div class="dash">
      <header class="topbar">
        <div class="brandmark"><span class="app-icon"><img src="/fixit-icon.png" alt="" /></span><b>Fixit</b><span class="tag">ADMIN</span></div>
        <nav class="topnav" aria-label="Admin sections"><a href="#/reports" aria-current="page">AI reports<span class="count" hidden></span></a></nav>
        <span class="sp"></span>
        <div class="who-admin"><span class="avatar">${escapeHtml(initials)}</span><span class="nm">${escapeHtml(admin.email)}<small>Admin</small></span>
          <button type="button" class="ghost-icon signout" aria-label="Sign out" title="Sign out">${icon('signout')}</button></div>
      </header>
      <main class="main"></main>
      <div class="toast" role="status" aria-live="polite"></div>
    </div>`;

  const main = root.querySelector('.main');
  const toastNode = root.querySelector('.toast');
  const navCount = root.querySelector('.topnav .count');
  let toastTimer;
  let active = true;

  function leave() {
    if (!active) return;
    active = false;
    clearTimeout(toastTimer);
    window.removeEventListener('hashchange', route);
    onSignedOut();
  }

  const app = {
    main,
    // Runs `call(token)`. A 401 ends the session; the caller's promise then never
    // settles, so nothing renders over the sign-in screen.
    async api(call) {
      if (active) {
        try {
          const data = await call(getToken());
          if (active) return data;
        } catch (error) {
          if (active && error.status !== 401) throw error;
          if (active) {
            clearSession();
            leave();
          }
        }
      }
      return new Promise(() => {});
    },
    setPendingCount(count) {
      navCount.textContent = count;
      navCount.hidden = false;
    },
    toast(message, anim = 'saved') {
      toastNode.innerHTML = `${animation(anim)}<span></span>`;
      toastNode.lastElementChild.textContent = message;
      mountAnimations(toastNode);
      toastNode.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastNode.classList.remove('show'), 2400);
    },
  };

  const list = createListView(app);
  const detail = createDetailView(app, list);

  function route() {
    const id = DETAIL_HASH.exec(location.hash)?.[1];
    window.scrollTo(0, 0);
    if (id) {
      document.title = 'Fixit — Report details';
      detail.show(id);
    } else {
      document.title = 'Fixit — AI response reports';
      detail.hide();
      list.show();
    }
  }

  root.querySelector('.signout').addEventListener('click', () => {
    // signOut drops the local token first, so a failed call still signs out here.
    signOut().catch((error) => console.warn('Server logout failed:', error.code));
    history.replaceState(null, '', location.pathname);
    leave();
  });

  window.addEventListener('hashchange', route);
  route();

  // A report opened directly has no list behind it to supply the badge.
  if (DETAIL_HASH.test(location.hash)) {
    app
      .api((token) => listReports(token, { status: 'PENDING', limit: 1 }))
      .then(({ total }) => app.setPendingCount(total))
      .catch(() => {});
  }
}
