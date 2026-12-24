import { Icon } from './Icon.jsx';
import { LottieFile } from './LottieFile.jsx';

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
    text: 'Sign-in is paused to keep the dashboard safe.',
    countdown: true,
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

// One sign-in banner, or nothing. `wait` is the lock-out time left.
export function Banner({ kind, wait }) {
  const banner = BANNERS[kind];
  if (!banner) return null;
  return (
    <div className={`lalert ${banner.tone}`} role={kind === 'success' ? 'status' : 'alert'}>
      {banner.lottie ? <LottieFile name={banner.lottie} /> : <Icon name={banner.icon} />}
      <div>
        <b>{banner.title}</b>
        <span>
          {banner.text}
          {banner.countdown && (
            <>
              {' Try again in '}
              <b className="tabnum" aria-live="off">
                {wait}
              </b>
              .
            </>
          )}
        </span>
      </div>
    </div>
  );
}
