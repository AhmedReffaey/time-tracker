/**
 * Session lifecycle, independent of React.
 *
 * - Restores the session from SecureStore on launch.
 * - Schedules a timer for the JWT's expiry: shortly before it expires the
 *   session is renewed once via /auth/refresh; if that fails the user is
 *   logged out automatically ("Your session expired").
 * - Re-checks when the app returns to the foreground (JS timers don't run
 *   while the app is suspended).
 * - Any 401 the API client can't recover from logs out as well.
 */
import { ApiError, registerAuthBridge } from '@/api/client';
import { authApi } from '@/api/endpoints';
import type { ProfileDto, RegisterResult, SessionDto } from '@/api/types';
import { clearSession, isExpired, loadSession, saveSession, type StoredSession } from './token-store';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

export interface AuthState {
  status: AuthStatus;
  user: ProfileDto | null;
  /** e.g. "Your session expired" — shown once on the login screen */
  notice: string | null;
}

const RENEW_BEFORE_EXPIRY_S = 60;
const RETRY_OFFLINE_MS = 20_000;
const EXPIRED_NOTICE = 'Your session expired. Please sign in again.';

class SessionManager {
  private state: AuthState = { status: 'loading', user: null, notice: null };
  private listeners = new Set<() => void>();
  private session: StoredSession | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private refreshing: Promise<string | null> | null = null;
  private ending: Promise<void> | null = null;
  private restored = false;

  /** Side effects to run on every sign-out (cache reset, notifications…). */
  onSignedOut: (() => Promise<void> | void) | null = null;

  constructor() {
    registerAuthBridge({
      getAccessToken: () => this.session?.accessToken ?? null,
      refresh: () => this.refresh(),
      onSessionExpired: () => void this.end(EXPIRED_NOTICE),
    });
  }

  // --- store interface (useSyncExternalStore) --------------------------------
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): AuthState => this.state;

  private setState(patch: Partial<AuthState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  // --- public API -------------------------------------------------------------
  async restore(): Promise<void> {
    if (this.restored) return;
    this.restored = true;

    const stored = await loadSession().catch(() => null);
    if (!stored) {
      this.setState({ status: 'signedOut' });
      return;
    }
    this.session = stored;

    if (isExpired(stored)) {
      if (!(await this.refresh())) {
        // Offline with a still-valid token: doRefresh keeps the session and retries later.
        // Leave the "loading" state, otherwise the splash screen never hides.
        if (this.session) this.setState({ status: 'signedIn' });
        return;
      }
    } else {
      this.scheduleRenewal(stored);
    }

    try {
      this.setState({ status: 'signedIn', user: await authApi.me() });
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 401) return; // already signed out by the bridge
      if (err instanceof ApiError && err.isNetworkError) {
        // offline at launch: keep the session, screens render their own error states
        this.setState({ status: 'signedIn' });
        return;
      }
      await this.end(null);
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.adopt(await authApi.login(email.trim().toLowerCase(), password));
  }

  async register(fullName: string, email: string, password: string): Promise<RegisterResult> {
    const result = await authApi.register(fullName.trim(), email.trim().toLowerCase(), password);
    if (result.session) await this.adopt(result.session);
    return result;
  }

  async signOut(): Promise<void> {
    // An expired token can't be revoked anyway; calling the API would only trigger a
    // refresh and, if that fails, a misleading "session expired" notice.
    if (this.session && !isExpired(this.session, 0)) await authApi.logout().catch(() => undefined);
    await this.end(null);
  }

  setUser(user: ProfileDto): void {
    this.setState({ user });
  }

  clearNotice(): void {
    this.setState({ notice: null });
  }

  /** Called when the app comes back to the foreground. */
  handleForeground(): void {
    const session = this.session;
    if (!session) return;
    if (isExpired(session, RENEW_BEFORE_EXPIRY_S)) void this.refresh();
    else this.scheduleRenewal(session);
    // the profile couldn't be loaded at launch (offline) → try again
    if (!this.state.user) {
      void authApi
        .me()
        .then((user) => {
          if (this.session) this.setState({ user });
        })
        .catch(() => undefined);
    }
  }

  /** Single-flight refresh → new access token, or null (and signed out) on failure. */
  refresh(): Promise<string | null> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  // --- internals ----------------------------------------------------------------
  private async doRefresh(): Promise<string | null> {
    const current = this.session;
    if (!current) return null;
    try {
      const next = await authApi.refresh(current.refreshToken);
      // signed out (or signed in again) while the request was in flight → keep the current state, never resurrect the old session
      if (this.session !== current) return this.session?.accessToken ?? null;
      await this.adopt(next);
      return next.accessToken;
    } catch (err) {
      if (this.session !== current) return this.session?.accessToken ?? null;
      // Offline but the token is still valid → try again shortly
      if (err instanceof ApiError && err.isNetworkError && !isExpired(current, 0)) {
        this.clearTimer();
        this.timer = setTimeout(() => void this.refresh(), RETRY_OFFLINE_MS);
        return null;
      }
      await this.end(EXPIRED_NOTICE);
      return null;
    }
  }

  private async adopt(session: SessionDto): Promise<void> {
    const stored: StoredSession = {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
    };
    this.session = stored;
    await saveSession(stored);
    this.setState({ status: 'signedIn', user: session.user, notice: null });
    this.scheduleRenewal(stored);
  }

  private scheduleRenewal(session: StoredSession): void {
    this.clearTimer();
    const delayMs = Math.max(0, (session.expiresAt - RENEW_BEFORE_EXPIRY_S) * 1000 - Date.now());
    this.timer = setTimeout(() => void this.refresh(), delayMs);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private end(notice: string | null): Promise<void> {
    // concurrent callers (timer, 401 bridge, sign-out) share one sign-out run
    if (this.ending) return this.ending;
    if (!this.session && this.state.status === 'signedOut') return Promise.resolve();
    this.ending = (async () => {
      this.clearTimer();
      this.session = null;
      await clearSession().catch(() => undefined);
      await Promise.resolve(this.onSignedOut?.()).catch(() => undefined);
      this.setState({ status: 'signedOut', user: null, notice });
    })().finally(() => {
      this.ending = null;
    });
    return this.ending;
  }
}

export const sessionManager = new SessionManager();
