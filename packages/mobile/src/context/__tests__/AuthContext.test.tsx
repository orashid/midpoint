import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, act, waitFor } from '@testing-library/react-native';

const mockStore: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore[k] ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => { mockStore[k] = v; }),
  deleteItemAsync: jest.fn(async (k: string) => { delete mockStore[k]; }),
}));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'x' }));
jest.mock('expo-auth-session/providers/google', () => ({ useAuthRequest: () => [null, null, jest.fn()] }));
jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { EMAIL: 1, FULL_NAME: 0 },
}));
jest.mock('../../api/client', () => ({
  apiGet: jest.fn(), apiPost: jest.fn(), apiDelete: jest.fn(),
  setAuthToken: jest.fn(), clearAuthToken: jest.fn(), setOnAuthExpired: jest.fn(),
}));
jest.mock('../../api/userData', () => ({ migrateLocalData: jest.fn() }));

import * as Apple from 'expo-apple-authentication';
import * as client from '../../api/client';
import { migrateLocalData } from '../../api/userData';
import { AuthProvider, useAuth } from '../AuthContext';

const TOKEN = 'midpoint_auth_token';
const USER = 'midpoint_auth_user';
const PEOPLE = '@midpoint/people';
const appleUser = { id: 'u1', email: 'a@example.com', displayName: 'A', provider: 'apple' };
const guestPeople = JSON.stringify([{ name: 'Sam', address: '1 Main', lat: 1, lng: 2, useCount: 1, lastUsed: 1 }]);
const wrapper = ({ children }: any) => <AuthProvider>{children}</AuthProvider>;

async function mount() {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
}

beforeEach(async () => {
  jest.clearAllMocks();
  Object.keys(mockStore).forEach((k) => delete mockStore[k]);
  await AsyncStorage.clear();
  (migrateLocalData as jest.Mock).mockResolvedValue(undefined);
  (client.apiDelete as jest.Mock).mockResolvedValue({});
  (Apple.signInAsync as jest.Mock).mockResolvedValue({ identityToken: 'idt', authorizationCode: 'code' });
  (client.apiPost as jest.Mock).mockResolvedValue({ token: 'jwt', user: appleUser });
});

it('remembers guest mode across launches', async () => {
  const first = await mount();
  await act(() => first.result.current.continueAsGuest());
  expect(first.result.current.isGuest).toBe(true);
  first.unmount();
  expect((await mount()).result.current.isGuest).toBe(true);
});

it('moves guest data to the account on sign-in', async () => {
  await AsyncStorage.setItem(PEOPLE, guestPeople);
  const { result } = await mount();
  await act(() => result.current.signInWithApple());
  expect(result.current.isAuthenticated).toBe(true);
  expect((migrateLocalData as jest.Mock).mock.calls[0][0].people).toHaveLength(1);
  expect(await AsyncStorage.getItem(PEOPLE)).toBeNull();
});

it('keeps guest data and stays signed out if the move fails', async () => {
  await AsyncStorage.setItem(PEOPLE, guestPeople);
  (migrateLocalData as jest.Mock).mockRejectedValue({ code: 'NETWORK' });
  const { result } = await mount();
  await act(async () => {
    await expect(result.current.signInWithApple()).rejects.toThrow('saved data');
  });
  expect(result.current.isAuthenticated).toBe(false);
  expect(mockStore[TOKEN]).toBeUndefined();
  expect(await AsyncStorage.getItem(PEOPLE)).not.toBeNull();
});

describe('with a saved session', () => {
  beforeEach(async () => {
    mockStore[TOKEN] = 'jwt';
    mockStore[USER] = JSON.stringify(appleUser);
    await AsyncStorage.setItem(PEOPLE, guestPeople);
    (client.apiGet as jest.Mock).mockResolvedValue(appleUser);
  });

  it('stays signed in when offline at launch', async () => {
    (client.apiGet as jest.Mock).mockRejectedValue({ code: 'NETWORK' });
    expect((await mount()).result.current.isAuthenticated).toBe(true);
  });

  it('signs out and clears local data when the token expired', async () => {
    (client.apiGet as jest.Mock).mockRejectedValue({ code: 'AUTH_EXPIRED', status: 401 });
    expect((await mount()).result.current.isAuthenticated).toBe(false);
    expect(await AsyncStorage.getItem(PEOPLE)).toBeNull();
  });

  it('clears local data on sign-out', async () => {
    const { result } = await mount();
    await act(() => result.current.signOut());
    expect(await AsyncStorage.getItem(PEOPLE)).toBeNull();
  });

  it('sends a fresh Apple code when deleting the account', async () => {
    const { result } = await mount();
    await act(async () => { expect(await result.current.deleteAccount()).toBe(true); });
    expect(client.apiDelete).toHaveBeenCalledWith('/auth/me', { appleAuthorizationCode: 'code' });
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('does not delete when Apple confirmation is cancelled', async () => {
    (Apple.signInAsync as jest.Mock).mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });
    const { result } = await mount();
    await act(async () => { expect(await result.current.deleteAccount()).toBe(false); });
    expect(client.apiDelete).not.toHaveBeenCalled();
    expect(result.current.isAuthenticated).toBe(true);
  });
});
