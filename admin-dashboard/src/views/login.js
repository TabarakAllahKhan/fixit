import { signIn } from '../auth/auth.js';
import { DEFAULT_RETRY_AFTER_SECONDS } from '../config.js';
import { icon, renderIcons } from '../utils/icons.js';
import { mountLottie, prefersReducedMotion } from '../utils/motion.js';
import { showBanner } from '../utils/notifications.js';
import template from './login.html?raw';
import { mountQueuePreview } from './queue-preview.js';

// Mirrors adminLoginSchema; the server stays authoritative.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(email, password) {
  const errors = {};
  if (!EMAIL_PATTERN.test(email)) errors.email = 'Enter a valid email address';
  else if (email.length > 254) errors.email = 'Email address is too long';
  if (!password) errors.password = 'Password is required';
  else if (password.length > 72) errors.password = 'Password is too long';
  return errors;
}

const formatWait = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function renderLogin(root, { onSignedIn }) {
  root.innerHTML = template;
  renderIcons(root);

  const form = root.querySelector('.lf');
  const { email: emailInput, password: passwordInput } = form.elements;
  const submit = form.querySelector('.lf-submit');
  const eye = form.querySelector('.eye');
  const headerArt = form.querySelector('.lf-ico .lottie');
  const bannerSlot = form.querySelector('.banner-slot');

  // idle | loading | locked | unavailable | success
  let status = 'idle';
  let countdown;

  function setFieldError(input, message) {
    const field = input.closest('.fld');
    const output = field.querySelector('.err');
    field.classList.toggle('bad', Boolean(message));
    input.setAttribute('aria-invalid', String(Boolean(message)));
    output.innerHTML = message ? icon('alert', 'xs') : '';
    if (message) output.append(message);
  }

  function startCountdown(seconds) {
    // Count against the clock: background tabs throttle intervals.
    const endsAt = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      if (left <= 0) {
        showBanner(bannerSlot, null);
        setStatus('idle');
        return;
      }
      form.querySelectorAll('[data-countdown]').forEach((node) => {
        node.textContent = formatWait(left);
      });
    };
    countdown = setInterval(tick, 1000);
    tick();
  }

  function setStatus(next, waitSeconds) {
    status = next;
    clearInterval(countdown);

    const busy = next === 'loading';
    form.setAttribute('aria-busy', String(busy));
    emailInput.readOnly = passwordInput.readOnly = busy || next === 'success';
    submit.disabled = busy || next === 'locked' || next === 'unavailable';
    submit.classList.toggle('busy', busy);
    submit.classList.toggle('ok', next === 'success');

    if (busy) {
      submit.innerHTML = '<span class="lottie" aria-hidden="true"></span>Signing in…';
      mountLottie(submit.querySelector('.lottie'), 'loading', { loop: true });
    } else if (next === 'success') {
      submit.innerHTML = `${icon('shield')}Signed in`;
      mountLottie(headerArt, 'unlock');
    } else if (next === 'locked') {
      submit.innerHTML = 'Try again in <span class="tabnum" data-countdown></span>';
      startCountdown(waitSeconds);
    } else {
      submit.innerHTML = next === 'unavailable' ? 'Sign in' : `Sign in${icon('arrow')}`;
    }
  }

  function showFailure(error) {
    if (error.status === 429) {
      passwordInput.value = '';
      showBanner(bannerSlot, 'locked');
      setStatus('locked', error.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS);
      return;
    }
    if (error.code === 'ADMIN_UNAVAILABLE') {
      showBanner(bannerSlot, 'unavailable');
      setStatus('unavailable');
      return;
    }

    setStatus('idle');

    if (error.code === 'INVALID_CREDENTIALS') {
      showBanner(bannerSlot, 'invalid');
      passwordInput.value = '';
      passwordInput.focus();
      return;
    }
    if (error.code === 'VALIDATION_ERROR') {
      // The backend formats these as "<field>: <message>".
      const [, field, message] = /^(email|password): (.+)$/.exec(error.message) ?? [];
      if (field) {
        const input = form.elements[field];
        setFieldError(input, message);
        input.focus();
        return;
      }
    }
    showBanner(bannerSlot, error.status === 0 ? 'offline' : 'server');
    submit.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (status !== 'idle') return;

    const email = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;
    const errors = validate(email, password);
    setFieldError(emailInput, errors.email);
    setFieldError(passwordInput, errors.password);
    showBanner(bannerSlot, null);

    if (errors.email || errors.password) {
      (errors.email ? emailInput : passwordInput).focus();
      return;
    }

    setStatus('loading');
    try {
      const admin = await signIn(email, password);
      passwordInput.value = '';
      showBanner(bannerSlot, 'success');
      setStatus('success');
      // Let the unlock animation play before leaving the page.
      setTimeout(() => onSignedIn(admin), prefersReducedMotion() ? 600 : 1800);
    } catch (error) {
      showFailure(error);
    }
  });

  form.addEventListener('input', (event) => {
    if (event.target.getAttribute('aria-invalid') === 'true') setFieldError(event.target, '');
  });

  eye.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    eye.innerHTML = icon(show ? 'eye-off' : 'eye');
  });

  setStatus('idle');
  mountLottie(headerArt, 'lock');
  mountQueuePreview(root.querySelector('.qp'));
}
