import './styles/variables.css';
import './styles/base.css';
import './styles/login.css';
import './styles/responsive.css';
import './styles/dashboard.css';
import { renderDashboard } from './views/dashboard/dashboard.js';
import { renderLogin } from './views/login.js';

const root = document.querySelector('#app');

// Each screen gets a fresh container, so its event listeners go away with it.
function mount() {
  const screen = document.createElement('div');
  root.replaceChildren(screen);
  return screen;
}

function showLogin() {
  document.title = 'Fixit — Admin sign-in';
  renderLogin(mount(), {
    onSignedIn: (admin) => renderDashboard(mount(), admin, { onSignedOut: showLogin }),
  });
}

// The token lives in memory only, so every page load starts signed out.
showLogin();
