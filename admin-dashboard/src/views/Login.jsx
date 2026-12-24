import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { signIn } from '../auth/auth.js';
import { Banner } from '../components/Banner.jsx';
import { Icon } from '../components/Icon.jsx';
import { LottieFile } from '../components/LottieFile.jsx';
import { DEFAULT_RETRY_AFTER_SECONDS } from '../config.js';
import { Clip } from '../remotion/Clip.jsx';
import { QUEUE_PREVIEW_FRAMES, QueuePreview } from '../remotion/QueuePreview.jsx';
import { prefersReducedMotion } from '../utils/motion.js';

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

function FieldError({ id, message }) {
  return (
    <p className="err" id={id}>
      {message && (
        <>
          <Icon name="alert" size="xs" />
          {message}
        </>
      )}
    </p>
  );
}

export function Login({ onSignedIn }) {
  // idle | loading | locked | unavailable | success
  const [status, setStatus] = useState('idle');
  const [banner, setBanner] = useState(null);
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const submitRef = useRef(null);
  const leaveTimer = useRef(undefined);

  useEffect(() => {
    document.title = 'Fixit — Admin sign-in';
    return () => clearTimeout(leaveTimer.current);
  }, []);

  useEffect(() => {
    if (status !== 'locked') return undefined;
    // Count against the clock: background tabs throttle intervals.
    const tick = () => {
      const left = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (left <= 0) {
        setBanner(null);
        setStatus('idle');
      } else setSecondsLeft(left);
    };
    const countdown = setInterval(tick, 1000);
    tick();
    return () => clearInterval(countdown);
  }, [status, lockedUntil]);

  function showFailure(error) {
    if (error.status === 429) {
      const seconds = error.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS;
      passwordRef.current.value = '';
      setBanner('locked');
      setSecondsLeft(seconds);
      setLockedUntil(Date.now() + seconds * 1000);
      setStatus('locked');
      return;
    }
    if (error.code === 'ADMIN_UNAVAILABLE') {
      setBanner('unavailable');
      setStatus('unavailable');
      return;
    }

    // Rendered now so the field or button below can take focus.
    flushSync(() => setStatus('idle'));

    if (error.code === 'INVALID_CREDENTIALS') {
      setBanner('invalid');
      passwordRef.current.value = '';
      passwordRef.current.focus();
      return;
    }
    if (error.code === 'VALIDATION_ERROR') {
      // The backend formats these as "<field>: <message>".
      const [, field, message] = /^(email|password): (.+)$/.exec(error.message) ?? [];
      if (field) {
        setErrors((current) => ({ ...current, [field]: message }));
        (field === 'email' ? emailRef : passwordRef).current.focus();
        return;
      }
    }
    setBanner(error.status === 0 ? 'offline' : 'server');
    submitRef.current.focus();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (status !== 'idle') return;

    const email = emailRef.current.value.trim().toLowerCase();
    const password = passwordRef.current.value;
    const found = validate(email, password);
    setErrors(found);
    setBanner(null);

    if (found.email || found.password) {
      (found.email ? emailRef : passwordRef).current.focus();
      return;
    }

    setStatus('loading');
    try {
      const admin = await signIn(email, password);
      passwordRef.current.value = '';
      setBanner('success');
      setStatus('success');
      // Let the unlock animation play before leaving the page.
      leaveTimer.current = setTimeout(() => onSignedIn(admin), prefersReducedMotion() ? 600 : 1800);
    } catch (error) {
      showFailure(error);
    }
  }

  const clearError = (field) => setErrors((current) => (current[field] ? { ...current, [field]: '' } : current));
  const busy = status === 'loading';
  const readOnly = busy || status === 'success';

  return (
    <main className="login-app">
      <aside className="lgva-panel">
        <div className="brandmark">
          <span className="app-icon">
            <img src="/fixit-icon.png" alt="" />
          </span>
          <b>Fixit</b>
          <span className="tag">ADMIN</span>
        </div>
        <div className="lgva-copy">
          <h2>Review what the AI got wrong.</h2>
          <p>Every answer a user reports lands in one queue, so a person decides what happens next.</p>
        </div>
        <div className="lgva-stage">
          <Clip className="qp-clip" content={QueuePreview} duration={QUEUE_PREVIEW_FRAMES} />
        </div>
        <div className="lgva-foot">
          <Icon name="lock" size="xs" />
          Restricted to Fixit admins
        </div>
      </aside>

      <div className="lgva-form">
        <form className="lf" noValidate aria-labelledby="lf-title" aria-busy={busy} onSubmit={handleSubmit}>
          <div className="lf-head">
            <span className="lf-ico" data-replay aria-hidden="true">
              <LottieFile name={status === 'success' ? 'unlock' : 'lock'} />
            </span>
            <h1 id="lf-title">Sign in to Fixit Admin</h1>
            <p>Use the admin email and password the project owner gave you.</p>
          </div>

          <div className="banner-slot">{banner && <Banner kind={banner} wait={formatWait(secondsLeft)} />}</div>

          <div className="fields">
            <div className={`fld${errors.email ? ' bad' : ''}`}>
              <label htmlFor="email">Email</label>
              <div className="inp">
                <Icon name="mail" />
                <input
                  ref={emailRef}
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  placeholder="you@example.com"
                  spellCheck="false"
                  autoCapitalize="none"
                  readOnly={readOnly}
                  onChange={() => clearError('email')}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby="email-error"
                />
              </div>
              <FieldError id="email-error" message={errors.email} />
            </div>

            <div className={`fld${errors.password ? ' bad' : ''}`}>
              <label htmlFor="password">Password</label>
              <div className="inp">
                <Icon name="lock" />
                <input
                  ref={passwordRef}
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Your password"
                  readOnly={readOnly}
                  onChange={() => clearError('password')}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby="password-error"
                />
                <button
                  type="button"
                  className="eye"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((shown) => !shown)}
                >
                  <Icon name={showPassword ? 'eye-off' : 'eye'} />
                </button>
              </div>
              <FieldError id="password-error" message={errors.password} />
            </div>
          </div>

          <button
            ref={submitRef}
            type="submit"
            className={`btn btn-brand lf-submit${busy ? ' busy' : ''}${status === 'success' ? ' ok' : ''}`}
            disabled={busy || status === 'locked' || status === 'unavailable'}
          >
            {busy && (
              <>
                <LottieFile name="loading" loop />
                Signing in…
              </>
            )}
            {status === 'success' && (
              <>
                <Icon name="shield" />
                Signed in
              </>
            )}
            {status === 'locked' && (
              <>
                Try again in <span className="tabnum">{formatWait(secondsLeft)}</span>
              </>
            )}
            {status === 'unavailable' && 'Sign in'}
            {status === 'idle' && (
              <>
                Sign in
                <Icon name="arrow" />
              </>
            )}
          </button>

          <p className="fine">
            <Icon name="info" />
            <span>
              Admin accounts are created by the project owner. There is no sign-up. Lost access? Ask the project owner to
              reset it.
            </span>
          </p>
        </form>
      </div>
    </main>
  );
}
