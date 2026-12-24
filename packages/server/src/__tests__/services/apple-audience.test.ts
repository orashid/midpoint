import { describe, it, expect, vi, beforeEach } from 'vitest';

const { jwtVerify, config } = vi.hoisted(() => ({
  jwtVerify: vi.fn(),
  config: { appleClientId: '' },
}));

vi.mock('jose', () => ({
  createRemoteJWKSet: vi.fn(() => 'jwks'),
  jwtVerify,
}));
vi.mock('../../config', () => ({ config, googleClientIds: [] }));

import { verifyApple } from '../../services/auth-providers';

describe('verifyApple audience', () => {
  beforeEach(() => {
    jwtVerify.mockReset();
    jwtVerify.mockResolvedValue({ payload: { sub: 'apple-sub', email: 'a@example.com' } });
  });

  it('refuses to verify when no Apple client ID is configured', async () => {
    config.appleClientId = '';
    await expect(verifyApple('token')).rejects.toThrow('No Apple client ID configured');
    expect(jwtVerify).not.toHaveBeenCalled();
  });

  it('checks the token against the configured client ID', async () => {
    config.appleClientId = 'com.example.app';
    await expect(verifyApple('token')).resolves.toMatchObject({ providerSub: 'apple-sub' });
    expect(jwtVerify).toHaveBeenCalledWith('token', 'jwks', {
      issuer: 'https://appleid.apple.com',
      audience: 'com.example.app',
    });
  });
});
