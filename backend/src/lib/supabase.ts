import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../config/env.js';
import { fromDbError } from './errors.js';

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

export interface SupabaseFactory {
  /** Bypasses RLS. Only used for writes after the API has authorised the caller. */
  service: SupabaseClient;
  /** Runs queries as the calling user → Postgres RLS applies (defence in depth). */
  forUser(accessToken: string): SupabaseClient;
  /** A fresh anonymous client for auth flows (sign-in, sign-up, reset). */
  anon(): SupabaseClient;
}

export function createSupabaseFactory(env: Env): SupabaseFactory {
  const service = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: noSession });

  return {
    service,
    forUser: (accessToken) =>
      createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        auth: noSession,
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
      }),
    anon: () => createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: noSession }),
  };
}

interface QueryResult {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

/** Throws a mapped AppError on failure, otherwise returns the typed data. */
export function unwrap<T>(result: QueryResult): T {
  if (result.error) throw fromDbError(result.error);
  return result.data as T;
}

/** Like unwrap, but for `.maybeSingle()` queries. */
export function unwrapMaybe<T>(result: QueryResult): T | null {
  if (result.error) throw fromDbError(result.error);
  return (result.data as T | null) ?? null;
}

const PAGE_SIZE = 1000; // PostgREST's default max-rows

/** Reads every row of a query, page by page (reports can exceed PostgREST's row limit). */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<QueryResult>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const chunk = unwrap<T[]>(await page(offset, offset + PAGE_SIZE - 1));
    rows.push(...chunk);
    if (chunk.length < PAGE_SIZE) return rows;
  }
}
