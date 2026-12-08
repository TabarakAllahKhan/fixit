import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { sendPasswordResetCode } from '../../src/services/mail.service.js';

const originalEnv = { ...env };
const mail = { to: 'person@example.com', code: '042137', ttlMinutes: 15 };
const fetchMock = vi.fn<typeof fetch>();
const log = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);
  log.mockReset();
  vi.spyOn(console, 'log').mockImplementation(log);
});

afterEach(() => {
  Object.assign(env, originalEnv);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('mail service: brevo', () => {
  beforeEach(() => {
    Object.assign(env, {
      MAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: 'test-dummy-brevo-key',
      BREVO_SENDER_EMAIL: 'sender@example.com',
      BREVO_SENDER_NAME: 'Fixit',
    });
  });

  it('posts to the transactional email API with a timeout and no redirects', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');

    await sendPasswordResetCode(mail);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(init!.headers).toMatchObject({ 'api-key': 'test-dummy-brevo-key' });
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(5_000);

    const body = JSON.parse(String(init!.body));
    expect(body.sender).toEqual({ email: 'sender@example.com', name: 'Fixit' });
    expect(body.to).toEqual([{ email: mail.to }]);
    expect(body.textContent).toContain(mail.code);
    expect(body.textContent).toContain('15 minutes');
    expect(log).not.toHaveBeenCalled();
  });

  it('never prints the code, even in development', async () => {
    env.NODE_ENV = 'development';

    await sendPasswordResetCode(mail);

    expect(log).not.toHaveBeenCalled();
  });

  it('reports only the status on failure', async () => {
    fetchMock.mockImplementation(async () => new Response(`rejected ${mail.to}`, { status: 429 }));

    await expect(sendPasswordResetCode(mail)).rejects.toMatchObject({
      reason: 'BREVO_HTTP_429',
      message: 'Mail delivery failed: BREVO_HTTP_429',
    });
  });

  it('does not call out without a key or sender', async () => {
    env.BREVO_API_KEY = undefined;

    await expect(sendPasswordResetCode(mail)).rejects.toMatchObject({ reason: 'BREVO_NOT_CONFIGURED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('mail service: console and none', () => {
  it('prints the code, not the address, in development with the console provider', async () => {
    Object.assign(env, { NODE_ENV: 'development', MAIL_PROVIDER: 'console' });

    await sendPasswordResetCode(mail);

    expect(log.mock.calls).toHaveLength(2);
    const event = JSON.parse(String(log.mock.calls[0]![0]));
    expect(event).toEqual({ timestamp: expect.any(String), level: 'info', event: 'password_reset_code_issued' });
    expect(log.mock.calls[1]).toEqual(['[mail:console] Password reset code: 042137']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['test', 'console'],
    ['production', 'console'],
    ['development', 'none'],
  ] as const)('prints and sends nothing for NODE_ENV=%s MAIL_PROVIDER=%s', async (nodeEnv, provider) => {
    Object.assign(env, { NODE_ENV: nodeEnv, MAIL_PROVIDER: provider });

    await expect(sendPasswordResetCode(mail)).rejects.toMatchObject({ reason: 'MAIL_NOT_CONFIGURED' });
    expect(log).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
