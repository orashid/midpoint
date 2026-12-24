import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as jose from 'jose';

const { post, verifyApple, config } = vi.hoisted(() => ({
  post: vi.fn(),
  verifyApple: vi.fn(),
  config: { appleClientId: 'com.example.app', appleTeamId: 'TEAM', appleKeyId: 'KEY', applePrivateKey: '' },
}));
vi.mock('axios', () => ({ default: { post } }));
vi.mock('../../config', () => ({ config }));
vi.mock('../../services/auth-providers', () => ({ verifyApple }));

import { revokeAppleAccess } from '../../services/apple-revoke';

describe('revokeAppleAccess', () => {
  let publicKey: jose.CryptoKey;

  beforeEach(async () => {
    const pair = await jose.generateKeyPair('ES256', { extractable: true });
    publicKey = pair.publicKey;
    config.applePrivateKey = await jose.exportPKCS8(pair.privateKey);
    post.mockReset();
    post.mockResolvedValue({ data: { id_token: 'id', refresh_token: 'refresh' } });
    verifyApple.mockResolvedValue({ providerSub: 'owner' });
  });

  it('exchanges the code and revokes the refresh token with a valid client secret', async () => {
    await revokeAppleAccess('code', 'owner');
    const [tokenUrl, tokenBody] = post.mock.calls[0];
    expect(tokenUrl).toBe('https://appleid.apple.com/auth/token');
    expect(tokenBody.get('code')).toBe('code');
    const { payload, protectedHeader } = await jose.jwtVerify(tokenBody.get('client_secret'), publicKey);
    expect(payload).toMatchObject({ iss: 'TEAM', sub: 'com.example.app', aud: 'https://appleid.apple.com' });
    expect(protectedHeader.kid).toBe('KEY');
    const [revokeUrl, revokeBody] = post.mock.calls[1];
    expect(revokeUrl).toBe('https://appleid.apple.com/auth/revoke');
    expect(revokeBody.get('token')).toBe('refresh');
  });

  it('does not revoke a different Apple account', async () => {
    await expect(revokeAppleAccess('code', 'someone-else')).rejects.toThrow('mismatch');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('fails without a configured key', async () => {
    config.applePrivateKey = '';
    await expect(revokeAppleAccess('code', 'owner')).rejects.toThrow('not configured');
  });
});
