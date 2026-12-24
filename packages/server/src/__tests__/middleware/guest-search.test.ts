import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { SignJWT } from 'jose';

vi.mock('../../config', () => ({ config: { jwtSecret: 'test-secret' } }));

import { optionalAuth } from '../../middleware/auth';
import { searchLimiter, ipKey } from '../../middleware/rate-limiter';

function createApp() {
  const app = express();
  app.use('/search', optionalAuth, searchLimiter);
  app.post('/search', (req, res) => res.json({ user: req.user?.id ?? null }));
  return app;
}

describe('guest search', () => {
  it('allows guests, rejects bad tokens, and caps guests separately from users', async () => {
    const app = createApp();
    expect((await request(app).post('/search')).body).toEqual({ user: null });
    expect((await request(app).post('/search').set('Authorization', 'Bearer nope')).status).toBe(401);

    for (let i = 0; i < 19; i++) await request(app).post('/search');
    expect((await request(app).post('/search')).status).toBe(429);

    const token = await new SignJWT({ email: 'a@example.com' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .sign(new TextEncoder().encode('test-secret'));
    const res = await request(app).post('/search').set('Authorization', `Bearer ${token}`);
    expect(res.body).toEqual({ user: 'user-1' });
  });

  it('groups IPv6 addresses by /64 and unwraps mapped IPv4', () => {
    expect(ipKey('2001:db8:1:2:aaaa::1')).toBe(ipKey('2001:db8:1:2:bbbb::9'));
    expect(ipKey('2001:db8:1:2:aaaa::1')).not.toBe(ipKey('2001:db8:1:3:aaaa::1'));
    expect(ipKey('::ffff:10.0.0.1')).toBe('10.0.0.1');
  });
});
