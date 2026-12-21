import { icon } from './icons.js';
import { mountLottie } from './motion.js';

const BANNERS = {
  invalid: {
    tone: 'err',
    lottie: 'alert',
    title: 'Those details don’t match an admin account',
    text: 'Check the email and password, then try again.',
  },
  locked: {
    tone: 'warn',
    lottie: 'timer',
    title: 'Too many sign-in attempts',
    text: 'Sign-in is paused to keep the dashboard safe. Try again in <b class="tabnum" data-countdown aria-live="off"></b>.',
  },
  unavailable: {
    tone: 'info',
    lottie: 'plug',
    title: 'Admin sign-in is turned off',
    text: 'This server has no admin access set up. Ask the project owner to turn it on.',
  },
  offline: {
    tone: 'info',
    lottie: 'plug',
    title: 'Can’t reach the server',
    text: 'Check your connection and that the Fixit server is running, then try again.',
  },
  server: {
    tone: 'info',
    lottie: 'plug',
    title: 'The server couldn’t sign you in',
    text: 'Something went wrong on the server. Wait a moment, then try again.',
  },
  success: {
    tone: 'ok',
    icon: 'shield',
    title: 'Signed in',
    text: 'Taking you to AI reports…',
  },
};

// Shows one banner in `slot`, or clears it. All copy is static.
export function showBanner(slot, kind) {
  const banner = BANNERS[kind];
  if (!banner) {
    slot.replaceChildren();
    return;
  }
  const art = banner.lottie ? '<span class="lottie" aria-hidden="true"></span>' : icon(banner.icon);
  const role = kind === 'success' ? 'status' : 'alert';
  slot.innerHTML = `
    <div class="lalert ${banner.tone}" role="${role}">
      ${art}
      <div><b>${banner.title}</b><span>${banner.text}</span></div>
    </div>`;
  if (banner.lottie) mountLottie(slot.querySelector('.lottie'), banner.lottie);
}
