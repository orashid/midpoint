import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import * as AuthSession from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { apiPost, apiGet, apiDelete, setAuthToken, clearAuthToken, setOnAuthExpired } from '../api/client';
import { clearAll as clearLocalData } from '../storage/cache';
import { migrateGuestData } from '../storage/migrateGuestData';

WebBrowser.maybeCompleteAuthSession();

// These should match your registered OAuth client IDs
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '';
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';
const GOOGLE_IOS_URL_SCHEME = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME || '';
const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '';

const TOKEN_KEY = 'midpoint_auth_token';
const USER_KEY = 'midpoint_auth_user';
const GUEST_KEY = '@midpoint/guest';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  provider: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isGuest: boolean;
  continueAsGuest: () => Promise<void>;
  showSignIn: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Resolves to false if the user cancelled Apple's confirmation. */
  deleteAccount: () => Promise<boolean>;
  token: string | null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  isGuest: false,
  continueAsGuest: async () => {},
  showSignIn: () => {},
  signInWithGoogle: async () => {},
  signInWithApple: async () => {},
  signOut: async () => {},
  deleteAccount: async () => false,
  token: null,
});

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Google sign-in via expo-auth-session/providers/google — handles iOS/Android/web
  // redirect URIs automatically based on platform.
  const [googleRequest, , googlePromptAsync] = Google.useAuthRequest({
    iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
    androidClientId: GOOGLE_ANDROID_CLIENT_ID || undefined,
    webClientId: GOOGLE_WEB_CLIENT_ID || undefined,
    scopes: ['openid', 'profile', 'email'],
    // signInWithGoogle exchanges the code itself; codes only work once.
    shouldAutoExchangeCode: false,
    // On iOS use Google's reversed-client-ID scheme (registered in app.config.js),
    // which works whatever bundle ID the OAuth client was created with.
    ...(Platform.OS === 'ios' && GOOGLE_IOS_URL_SCHEME
      ? { redirectUri: `${GOOGLE_IOS_URL_SCHEME}:/oauthredirect` }
      : {}),
  });

  // (Google debug logging removed — auth is working)

  // Restore session on app start
  useEffect(() => {
    (async () => {
      try {
        const guest = await AsyncStorage.getItem(GUEST_KEY);
        if (mountedRef.current) setIsGuest(guest === 'true');
        const savedToken = await SecureStore.getItemAsync(TOKEN_KEY);
        if (savedToken) {
          setAuthToken(savedToken);
          // Validate token with server
          const userData = await apiGet('/auth/me');
          if (mountedRef.current) {
            setToken(savedToken);
            setUser({
              id: userData.id,
              email: userData.email,
              displayName: userData.displayName,
              avatarUrl: userData.avatarUrl,
              provider: userData.provider,
            });
          }
        }
      } catch (err: any) {
        // Offline or a server hiccup is not a sign-out: keep the session and
        // use the profile from last time.
        if (err?.code !== 'AUTH_EXPIRED' && err?.status !== 404) {
          const savedToken = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
          const savedUser = await SecureStore.getItemAsync(USER_KEY).catch(() => null);
          if (savedToken && savedUser) {
            if (mountedRef.current) {
              setToken(savedToken);
              setUser(JSON.parse(savedUser));
            }
            return;
          }
        }
        // Token expired or invalid — clear it
        await clearLocalData();
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        await SecureStore.deleteItemAsync(USER_KEY);
        clearAuthToken();
      } finally {
        if (mountedRef.current) setIsLoading(false);
      }
    })();
  }, []);

  const handleLoginResponse = useCallback(async (provider: string, providerToken: string) => {
    console.log('[AUTH] Sending token to server, provider:', provider, 'tokenLength:', providerToken?.length);
    let data: any;
    try {
      data = await apiPost('/auth/login', { provider, token: providerToken });
      console.log('[AUTH] Server login success. User:', data?.user?.email);
    } catch (err: any) {
      console.log('[AUTH] Server login FAILED. Status:', err?.response?.status, 'Message:', err?.message, 'Data:', JSON.stringify(err?.response?.data));
      throw err;
    }
    const midpointToken = data.token;

    setAuthToken(midpointToken);
    try {
      await migrateGuestData();
    } catch {
      clearAuthToken();
      throw new Error("Couldn't move your saved data to your account. Please try again.");
    }

    // Store securely
    await SecureStore.setItemAsync(TOKEN_KEY, midpointToken);
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify({ ...data.user, provider }));
    await AsyncStorage.removeItem(GUEST_KEY);

    if (mountedRef.current) {
      setToken(midpointToken);
      setUser({
        id: data.user.id,
        email: data.user.email,
        displayName: data.user.displayName,
        avatarUrl: data.user.avatarUrl,
        provider,
      });
      setIsGuest(false);
    }
  }, []);

  // ── Guest mode ──
  // Guests can search and save; everything stays on the device until they sign in.
  const continueAsGuest = useCallback(async () => {
    await AsyncStorage.setItem(GUEST_KEY, 'true');
    if (mountedRef.current) setIsGuest(true);
  }, []);

  const showSignIn = useCallback(() => setIsGuest(false), []);

  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'midpoint' });

  // ── Google Sign-In ──
  const signInWithGoogle = useCallback(async () => {
    console.log('[AUTH] signInWithGoogle invoked');
    const result = await googlePromptAsync();
    console.log('[AUTH] promptAsync result type:', result?.type);
    if (result?.type === 'success') {
      const params = result.params as any;

      // Path 1: iOS implicit flow returns tokens directly
      const directIdToken =
        (result as any).authentication?.idToken || params.id_token;
      const directAccessToken =
        (result as any).authentication?.accessToken || params.access_token;

      if (directIdToken) {
        await handleLoginResponse('google', directIdToken);
        return;
      }
      if (directAccessToken) {
        await handleLoginResponse('google', directAccessToken);
        return;
      }

      // Path 2: Android code-flow with PKCE — exchange code for tokens
      const code = params.code;
      if (code && googleRequest) {
        console.log('[AUTH] Exchanging code for ID token');
        const tokenResponse = await AuthSession.exchangeCodeAsync(
          {
            clientId: googleRequest.clientId,
            code,
            redirectUri: googleRequest.redirectUri,
            extraParams: (googleRequest as any).codeVerifier
              ? { code_verifier: (googleRequest as any).codeVerifier }
              : {},
          },
          { tokenEndpoint: 'https://oauth2.googleapis.com/token' }
        );

        const exchangedIdToken = (tokenResponse as any).idToken;
        const exchangedAccessToken = tokenResponse.accessToken;

        if (exchangedIdToken) {
          await handleLoginResponse('google', exchangedIdToken);
          return;
        }
        if (exchangedAccessToken) {
          await handleLoginResponse('google', exchangedAccessToken);
          return;
        }
      }

      throw new Error('Google sign-in returned no token');
    } else if (result?.type === 'error') {
      throw new Error(result.error?.message || 'Google sign-in failed');
    } else if (result?.type === 'cancel' || result?.type === 'dismiss') {
      // User cancelled — silent
      return;
    }
  }, [googlePromptAsync, googleRequest, handleLoginResponse]);

  // ── Apple Sign-In ──
  const signInWithApple = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      throw new Error('Apple Sign-In is only available on iOS');
    }
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      ],
    });
    if (credential.identityToken) {
      await handleLoginResponse('apple', credential.identityToken);
    } else {
      throw new Error('Apple sign-in failed: no identity token');
    }
  }, [handleLoginResponse]);

  // ── Sign Out ──
  const signOut = useCallback(async () => {
    // Clear local auth state FIRST so the onAuthExpired 401 interceptor
    // doesn't recurse if /auth/logout returns 401.
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
    clearAuthToken();
    await clearLocalData();
    if (mountedRef.current) {
      setToken(null);
      setUser(null);
    }
    // Best-effort server-side logout with the old token (still in the request
    // if we caught it before clearing). Safe to ignore failures.
    try {
      await apiPost('/auth/logout', {});
    } catch {
      // Ignore — server logout is best-effort
    }
  }, []);

  // ── Delete Account ──
  // Permanently deletes the account + all server-side data, then tears down
  // local auth state (mirroring signOut). The server call runs FIRST, while the
  // token is still attached; if it fails we leave local state intact and rethrow
  // so the caller can surface an error and let the user retry.
  const deleteAccount = useCallback(async () => {
    let appleAuthorizationCode: string | undefined;
    if (user?.provider === 'apple' && Platform.OS === 'ios') {
      // Apple needs a fresh code to revoke Sign in with Apple access.
      try {
        const credential = await AppleAuthentication.signInAsync();
        appleAuthorizationCode = credential.authorizationCode ?? undefined;
      } catch (err: any) {
        if (err?.code === 'ERR_REQUEST_CANCELED') return false;
        // Any other Apple failure must not block deletion.
      }
    }
    await apiDelete('/auth/me', appleAuthorizationCode ? { appleAuthorizationCode } : undefined);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(USER_KEY);
    clearAuthToken();
    await clearLocalData();
    if (mountedRef.current) {
      setToken(null);
      setUser(null);
    }
    return true;
  }, [user?.provider]);

  // Hook up the axios interceptor's 401 callback. Any authenticated API call
  // that comes back 401 (expired/invalid token) will trigger a sign-out and
  // the app will fall back to the SignInScreen automatically.
  useEffect(() => {
    setOnAuthExpired(() => {
      void signOut();
    });
    return () => setOnAuthExpired(null);
  }, [signOut]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user && !!token,
        isGuest,
        continueAsGuest,
        showSignIn,
        signInWithGoogle,
        signInWithApple,
        signOut,
        deleteAccount,
        token,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
