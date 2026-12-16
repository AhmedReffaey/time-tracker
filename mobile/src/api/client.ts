/**
 * Typed fetch wrapper for the Time Tracker API.
 *
 * - Attaches the bearer token from the session store.
 * - Parses the API's uniform error shape { statusCode, error, message } into ApiError.
 * - On a 401 it refreshes the session once (single-flight) and retries; if
 *   that fails the registered `onSessionExpired` handler logs the user out.
 */
import type { ApiErrorBody } from './types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly statusCode: number;
  readonly error: string;

  constructor(statusCode: number, error: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.error = error;
  }

  get isNetworkError(): boolean {
    return this.statusCode === 0;
  }
}

interface AuthBridge {
  getAccessToken: () => string | null;
  /** Returns the new access token, or null when the session can't be renewed. */
  refresh: () => Promise<string | null>;
  onSessionExpired: () => void;
}

let bridge: AuthBridge | null = null;
let refreshInFlight: Promise<string | null> | null = null;

/** Wired up once by the AuthProvider. */
export function registerAuthBridge(next: AuthBridge | null): void {
  bridge = next;
}

function refreshOnce(): Promise<string | null> {
  if (!bridge) return Promise.resolve(null);
  refreshInFlight ??= bridge.refresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** default true */
  auth?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
  }
  const qs = params.toString();
  return `${API_URL}${path}${qs ? `?${qs}` : ''}`;
}

async function send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = (err as Error)?.name === 'AbortError';
    throw new ApiError(
      0,
      'Network Error',
      aborted ? 'The server took too long to respond. Please try again.' : 'Cannot reach the server. Check your connection.',
    );
  } finally {
    clearTimeout(timer);
  }
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    return new ApiError(
      body.statusCode ?? response.status,
      body.error ?? 'Error',
      body.message ?? 'Something went wrong. Please try again.',
    );
  } catch {
    return new ApiError(response.status, 'Error', 'Something went wrong. Please try again.');
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const useAuth = options.auth !== false;
  let response = await send(path, options, useAuth ? (bridge?.getAccessToken() ?? null) : null);

  if (response.status === 401 && useAuth && bridge) {
    const renewed = await refreshOnce();
    if (renewed) response = await send(path, options, renewed);
    if (response.status === 401) {
      bridge.onSessionExpired();
      throw await parseError(response);
    }
  }

  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** User facing message for any thrown value. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
