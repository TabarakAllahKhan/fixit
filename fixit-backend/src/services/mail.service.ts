import { env } from '../config/env.js';

// Brevo's HTTPS API (port 443): the hosting tier blocks outbound SMTP.
const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';

// `reason` is the only thing callers may log. It never carries the recipient,
// the code, the API key or the provider's response body.
export class MailDeliveryError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`Mail delivery failed: ${reason}`);
    this.name = 'MailDeliveryError';
    this.reason = reason;
  }
}

export type PasswordResetMail = { to: string; code: string; ttlMinutes: number };

// Structured log lines. The parameters are the whole allowlist: there is no way
// to pass a code, address, API key or provider response through here. `reason`
// is MailDeliveryError.reason: an error name or a fixed status string.
export function logPasswordResetEvent(
  ...[event, reason]: ['password_reset_code_issued'] | ['password_reset_mail_failed', string]
): void {
  const failed = event === 'password_reset_mail_failed';
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level: failed ? 'warn' : 'info',
    event,
    ...(failed ? { reason } : {}),
  });
  if (failed) console.warn(line);
  else console.log(line);
}

async function sendWithBrevo({ to, code, ttlMinutes }: PasswordResetMail): Promise<void> {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    throw new MailDeliveryError('BREVO_NOT_CONFIGURED');
  }

  let response: Response;
  try {
    response = await fetch(BREVO_SEND_URL, {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME },
        to: [{ email: to }],
        subject: 'Your Fixit password reset code',
        textContent: [
          `Your Fixit password reset code is ${code}.`,
          `Enter it in the app within ${ttlMinutes} minutes.`,
          'If you did not ask to reset your password, you can ignore this email.',
        ].join('\n\n'),
      }),
      // The API key header must never follow a redirect to another host.
      redirect: 'error',
      signal: AbortSignal.timeout(env.MAIL_TIMEOUT_MS),
    });
  } catch (error) {
    // Only the error name (for example TimeoutError) survives.
    throw new MailDeliveryError(error instanceof Error ? error.name : 'UNKNOWN');
  }

  // The body is never read: it may echo the recipient.
  await response.body?.cancel().catch(() => undefined);

  if (!response.ok) {
    throw new MailDeliveryError(`BREVO_HTTP_${response.status}`);
  }
}

export async function sendPasswordResetCode(mail: PasswordResetMail): Promise<void> {
  if (env.MAIL_PROVIDER === 'brevo') {
    await sendWithBrevo(mail);
    return;
  }

  // The single place a reset code may be printed, and only on a developer
  // machine. The recipient address is still left out, and the code stays out of
  // the structured event.
  if (env.MAIL_PROVIDER === 'console' && env.NODE_ENV === 'development') {
    logPasswordResetEvent('password_reset_code_issued');
    console.log(`[mail:console] Password reset code: ${mail.code}`);
    return;
  }

  throw new MailDeliveryError('MAIL_NOT_CONFIGURED');
}
