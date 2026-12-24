import { Router } from 'express';
import { SignJWT } from 'jose';
import { config } from '../config';
import { query } from '../db';
import { verifyProviderToken } from '../services/auth-providers';
import { requireAuth } from '../middleware/auth';
import { revokeAppleAccess } from '../services/apple-revoke';

export const authRouter = Router();

const VALID_PROVIDERS = ['google', 'apple'];
const TOKEN_EXPIRY = '30d';

async function issueToken(userId: string, email: string): Promise<string> {
  const secret = new TextEncoder().encode(config.jwtSecret);
  return new SignJWT({ email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRY)
    .sign(secret);
}

// POST /api/auth/login
authRouter.post('/auth/login', async (req, res, next) => {
  try {
    const { provider, token } = req.body;
    if (!provider || !token) {
      return res.status(400).json({ error: 'provider and token are required' });
    }
    if (!VALID_PROVIDERS.includes(provider)) {
      return res.status(400).json({ error: `Unsupported provider. Use: ${VALID_PROVIDERS.join(', ')}` });
    }

    // Validate the provider token and extract profile
    const profile = await verifyProviderToken(provider, token);

    // Upsert user
    const { rows } = await query(
      `INSERT INTO users (provider, provider_sub, email, display_name, avatar_url)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (provider, provider_sub)
       DO UPDATE SET
         email = COALESCE(EXCLUDED.email, users.email),
         display_name = COALESCE(EXCLUDED.display_name, users.display_name),
         avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url),
         updated_at = now()
       RETURNING id, email, display_name, avatar_url`,
      [profile.provider, profile.providerSub, profile.email, profile.displayName, profile.avatarUrl || null]
    );

    const user = rows[0];

    // Ensure user_preferences row exists
    await query(
      `INSERT INTO user_preferences (user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [user.id]
    );

    // Issue Midpoint JWT
    const midpointToken = await issueToken(user.id, user.email);

    res.json({
      token: midpointToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
      },
    });
  } catch (err: any) {
    console.error('[auth] Login failed:', err.message);
    if (err.message.includes('Invalid') || err.message.includes('token')) {
      return res.status(401).json({ error: 'Authentication failed. Please try again.' });
    }
    next(err);
  }
});

// GET /api/auth/me
authRouter.get('/auth/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT id, email, display_name, avatar_url, provider, created_at FROM users WHERE id = $1',
      [req.user!.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const user = rows[0];
    res.json({
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      provider: user.provider,
      createdAt: user.created_at,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout (client-side token deletion; server no-op for stateless JWT)
authRouter.post('/auth/logout', requireAuth, (_req, res) => {
  res.json({ success: true });
});

// DELETE /api/auth/me — permanently delete the user's account and ALL of their data.
// Every user-scoped table (saved_restaurants, visits, saved_people,
// recent_searches, user_preferences) declares ON DELETE CASCADE against
// users(id), so removing the user row purges all associated data in one step.
// Required by Apple App Store Guideline 5.1.1(v) for apps that support account
// creation. This is a full deletion, not a deactivation.
authRouter.delete('/auth/me', requireAuth, async (req, res, next) => {
  try {
    // Apple also expects Sign in with Apple access to be revoked. The app sends
    // a fresh authorization code for that. A revocation failure must never stop
    // the user from deleting their data.
    const code = req.body?.appleAuthorizationCode;
    if (typeof code === 'string' && code) {
      try {
        const { rows } = await query(
          "SELECT provider_sub FROM users WHERE id = $1 AND provider = 'apple'",
          [req.user!.id]
        );
        if (rows[0]) await revokeAppleAccess(code, rows[0].provider_sub);
      } catch (err: any) {
        console.error('[auth] Apple revocation failed:', err.message);
      }
    }
    await query('DELETE FROM users WHERE id = $1', [req.user!.id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
