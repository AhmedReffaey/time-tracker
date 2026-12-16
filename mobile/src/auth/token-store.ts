/**
 * Session persistence in the OS keychain / keystore (expo-secure-store).
 * Tokens are stored under separate keys to stay well below SecureStore's
 * per-value size recommendation.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  /** Unix epoch seconds */
  expiresAt: number;
}

const KEYS = {
  access: 'tt.accessToken',
  refresh: 'tt.refreshToken',
  expiresAt: 'tt.expiresAt',
} as const;

const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/**
 * SecureStore has no web implementation. The web build is only a dev preview,
 * so there we fall back to localStorage; iOS / Android always use the keychain / keystore.
 */
const store =
  Platform.OS === 'web'
    ? {
        setItemAsync: async (key: string, value: string, _options?: SecureStore.SecureStoreOptions) =>
          globalThis.localStorage?.setItem(key, value),
        getItemAsync: async (key: string, _options?: SecureStore.SecureStoreOptions) =>
          globalThis.localStorage?.getItem(key) ?? null,
        deleteItemAsync: async (key: string, _options?: SecureStore.SecureStoreOptions) =>
          globalThis.localStorage?.removeItem(key),
      }
    : SecureStore;

export async function saveSession(session: StoredSession): Promise<void> {
  await Promise.all([
    store.setItemAsync(KEYS.access, session.accessToken, options),
    store.setItemAsync(KEYS.refresh, session.refreshToken, options),
    store.setItemAsync(KEYS.expiresAt, String(session.expiresAt), options),
  ]);
}

export async function loadSession(): Promise<StoredSession | null> {
  const [accessToken, refreshToken, expiresAt] = await Promise.all([
    store.getItemAsync(KEYS.access, options),
    store.getItemAsync(KEYS.refresh, options),
    store.getItemAsync(KEYS.expiresAt, options),
  ]);
  if (!accessToken || !refreshToken || !expiresAt) return null;
  const parsed = Number(expiresAt);
  return Number.isFinite(parsed) ? { accessToken, refreshToken, expiresAt: parsed } : null;
}

export async function clearSession(): Promise<void> {
  await Promise.all(Object.values(KEYS).map((key) => store.deleteItemAsync(key, options)));
}

export const isExpired = (session: StoredSession, skewSeconds = 30): boolean =>
  session.expiresAt - skewSeconds <= Date.now() / 1000;
