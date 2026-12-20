import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/prisma.js', () => ({ prisma: {} }));

describe('admin API without ADMIN_JWT_SECRET', () => {
  it('answers 503 ADMIN_UNAVAILABLE on every admin route', async () => {
    vi.stubEnv('ADMIN_JWT_SECRET', '');
    vi.resetModules();
    const { app } = await import('../../src/app.js');
    for (const res of [
      await request(app).post('/admin/auth/login').send({}),
      await request(app).get('/admin/reports'),
    ]) {
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('ADMIN_UNAVAILABLE');
    }
    vi.unstubAllEnvs();
  }, 30_000);
});
