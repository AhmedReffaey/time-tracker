/**
 * JWT authentication & role-based authorisation.
 *
 * Tokens are Supabase access tokens. They are verified locally (no network
 * round-trip per request):
 *   • asymmetric keys (ES256/RS256) → the project's JWKS endpoint (cached by jose)
 *   • legacy HS256                  → SUPABASE_JWT_SECRET
 * If a legacy HS256 token arrives and no secret is configured we fall back to
 * asking Supabase Auth (`auth.getUser`).
 *
 * The role comes from the `app_metadata.role` claim, which is mirrored from
 * profiles.role by a database trigger and can't be changed by the user.
 */
import type { FastifyReply, FastifyRequest, onRequestAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import { createRemoteJWKSet, decodeProtectedHeader, errors as joseErrors, jwtVerify, type JWTPayload } from 'jose';
import type { SupabaseClient } from '@supabase/supabase-js';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { AppRole } from '../lib/rows.js';

export interface AuthUser {
  id: string;
  email: string;
  role: AppRole;
  accessToken: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
    /** Supabase client scoped to the caller (RLS applies). Available after `authenticate`. */
    db: SupabaseClient | null;
  }
  interface FastifyInstance {
    authenticate: onRequestAsyncHookHandler;
    authorize: (...roles: AppRole[]) => onRequestAsyncHookHandler;
  }
}

const ROLES: readonly AppRole[] = ['employee', 'manager', 'admin'];

function roleFrom(appMetadata: unknown): AppRole {
  const role = (appMetadata as { role?: unknown } | undefined)?.role;
  return ROLES.includes(role as AppRole) ? (role as AppRole) : 'employee';
}

function bearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (!header) throw unauthorized();
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) throw unauthorized('Malformed Authorization header');
  return token;
}

export default fp(
  async (app) => {
    const { env, supabase } = app;
    const issuer = `${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1`;
    const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    const hsSecret = env.SUPABASE_JWT_SECRET ? new TextEncoder().encode(env.SUPABASE_JWT_SECRET) : null;
    const verifyOptions = { issuer, audience: 'authenticated' };

    async function verify(token: string): Promise<Omit<AuthUser, 'accessToken'>> {
      let alg: string | undefined;
      try {
        alg = decodeProtectedHeader(token).alg;
      } catch {
        throw unauthorized('Invalid access token');
      }

      try {
        let payload: JWTPayload;
        if (alg === 'HS256') {
          if (!hsSecret) return await verifyRemotely(token);
          ({ payload } = await jwtVerify(token, hsSecret, verifyOptions));
        } else {
          ({ payload } = await jwtVerify(token, jwks, verifyOptions));
        }
        if (!payload.sub) throw unauthorized('Invalid access token');
        return {
          id: payload.sub,
          email: typeof payload.email === 'string' ? payload.email : '',
          role: roleFrom(payload.app_metadata),
        };
      } catch (err) {
        if (err instanceof joseErrors.JWTExpired) throw unauthorized('Session expired — please sign in again');
        if (err instanceof joseErrors.JOSEError) throw unauthorized('Invalid access token');
        throw err;
      }
    }

    async function verifyRemotely(token: string): Promise<Omit<AuthUser, 'accessToken'>> {
      const { data, error } = await supabase.service.auth.getUser(token);
      if (error || !data.user) throw unauthorized('Invalid access token');
      return { id: data.user.id, email: data.user.email ?? '', role: roleFrom(data.user.app_metadata) };
    }

    app.decorateRequest('user', null);
    app.decorateRequest('db', null);

    app.decorate('authenticate', async (request: FastifyRequest, _reply: FastifyReply) => {
      const token = bearerToken(request);
      const claims = await verify(token);
      request.user = { ...claims, accessToken: token };
      request.db = supabase.forUser(token);
    });

    app.decorate(
      'authorize',
      (...roles: AppRole[]) =>
        async (request: FastifyRequest, _reply: FastifyReply) => {
          if (!request.user) throw unauthorized();
          if (!roles.includes(request.user.role)) throw forbidden();
        },
    );
  },
  { name: 'auth', dependencies: ['context'] },
);

/** Narrowing helpers for handlers that run after `authenticate`. */
export function currentUser(request: FastifyRequest): AuthUser {
  if (!request.user) throw unauthorized();
  return request.user;
}

export function userDb(request: FastifyRequest): SupabaseClient {
  if (!request.db) throw unauthorized();
  return request.db;
}
