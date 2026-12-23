import './styles/variables.css';
import './styles/base.css';
import './styles/login.css';
import './styles/responsive.css';
import './styles/dashboard.css';
import { getAdmin } from './auth/auth.js';
import { renderDashboard } from './views/dashboard/dashboard.js';
import { renderLogin } from './views/login.js';

const root = document.querySelector('#app');

// Each screen gets a fresh container, so its event listeners go away with it.
function mount() {
  const screen = document.createElement('div');
  root.replaceChildren(screen);
  return screen;
}

function showDashboard(admin) {
  renderDashboard(mount(), admin, { onSignedOut: showLogin });
}

function showLogin() {
  document.title = 'Fixit — Admin sign-in';
  renderLogin(mount(), { onSignedIn: showDashboard });
}

// A stored session survives a refresh.
const admin = getAdmin();
if (admin) showDashboard(admin);
else showLogin();
