import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// Mock the auth middleware to inject a test user
vi.mock('../../middleware/auth', () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: 'test-user-id', email: 'test@example.com' };
    next();
  },
}));

// Mock the database query function
const mockQuery = vi.fn();
vi.mock('../../db/index', () => ({
  query: (...args: any[]) => mockQuery(...args),
}));

// Mock provider verification so importing the router doesn't pull in network deps
vi.mock('../../services/auth-providers', () => ({
  verifyProviderToken: vi.fn(),
}));

const { revokeAppleAccess } = vi.hoisted(() => ({ revokeAppleAccess: vi.fn() }));
vi.mock('../../services/apple-revoke', () => ({ revokeAppleAccess }));

import { authRouter } from '../../routes/auth';

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', authRouter);
  return app;
}

describe('DELETE /api/auth/me (account deletion)', () => {
  let app: express.Express;

  beforeEach(() => {
    app = createTestApp();
    mockQuery.mockReset();
  });

  it('deletes the authenticated user and returns success', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    const res = await request(app).delete('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('issues a DELETE scoped to the authenticated user id', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    await request(app).delete('/api/auth/me');

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toMatch(/DELETE FROM users/i);
    expect(sql).toMatch(/WHERE id = \$1/i);
    expect(params).toEqual(['test-user-id']);
  });

  it('returns success even if the user row was already gone (idempotent)', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });

    const res = await request(app).delete('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('surfaces a 500 when the delete query fails', async () => {
    mockQuery.mockRejectedValueOnce(new Error('db down'));

    // Minimal error handler so next(err) yields a 500 rather than hanging
    app.use((_err: any, _req: any, res: any, _next: any) => {
      res.status(500).json({ error: 'server error' });
    });

    const res = await request(app).delete('/api/auth/me');
    expect(res.status).toBe(500);
  });

  it('revokes Apple access, and still deletes if revocation fails', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ provider_sub: 'apple-sub' }] });
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    revokeAppleAccess.mockRejectedValueOnce(new Error('apple down'));

    const res = await request(app).delete('/api/auth/me').send({ appleAuthorizationCode: 'code' });

    expect(res.status).toBe(200);
    expect(revokeAppleAccess).toHaveBeenCalledWith('code', 'apple-sub');
    expect(mockQuery.mock.calls[1][0]).toMatch(/DELETE FROM users/i);
  });
});
