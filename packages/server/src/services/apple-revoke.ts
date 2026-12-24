import * as jose from 'jose';
import axios from 'axios';
import { config } from '../config';
import { verifyApple } from './auth-providers';

const APPLE_ORIGIN = 'https://appleid.apple.com';

async function createClientSecret(): Promise<string> {
  const key = await jose.importPKCS8(config.applePrivateKey, 'ES256');
  return new jose.SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: config.appleKeyId })
    .setIssuer(config.appleTeamId)
    .setSubject(config.appleClientId)
    .setAudience(APPLE_ORIGIN)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

/**
 * Exchanges a fresh authorization code for a refresh token and revokes it,
 * which removes the app from the user's "Sign in with Apple" list.
 */
export async function revokeAppleAccess(code: string, expectedSub: string): Promise<void> {
  if (!config.appleTeamId || !config.appleKeyId || !config.applePrivateKey) {
    throw new Error('Apple revocation key is not configured');
  }
  const credentials = {
    client_id: config.appleClientId,
    client_secret: await createClientSecret(),
  };

  const { data } = await axios.post(
    `${APPLE_ORIGIN}/auth/token`,
    new URLSearchParams({ ...credentials, code, grant_type: 'authorization_code' }),
    { timeout: 10000 }
  );

  // Only revoke access for the Apple account that owns this Midpoint account.
  const { providerSub } = await verifyApple(data.id_token);
  if (providerSub !== expectedSub) throw new Error('Apple account mismatch');

  await axios.post(
    `${APPLE_ORIGIN}/auth/revoke`,
    new URLSearchParams({
      ...credentials,
      token: data.refresh_token,
      token_type_hint: 'refresh_token',
    }),
    { timeout: 10000 }
  );
}
