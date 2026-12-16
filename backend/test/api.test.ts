/**
 * HTTP-level tests: authentication, role-based access, validation and the
 * error format — none of these paths may touch the database.
 */
import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const SUPABASE_URL = 'https://test-project.supabase.co';
const SECRET = 'test-secret-with-at-least-32-characters!!';
const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE_ID = '22222222-2222-4222-8222-222222222222';

let app: FastifyInstance;

async function token(sub: string, role: string, expiresIn = '1h') {
  return new SignJWT({ email: `${role}@example.com`, app_metadata: { role } })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(`${SUPABASE_URL}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(SECRET));
}

const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

beforeAll(async () => {
  const env = loadEnv({
    NODE_ENV: 'test',
    SUPABASE_URL,
    SUPABASE_ANON_KEY: 'anon-key-for-tests-0000000000',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key-for-tests-000000000',
    SUPABASE_JWT_SECRET: SECRET,
    ENABLE_DOCS: 'false',
  });
  app = await buildApp({ env });
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('error format', () => {
  it('answers unknown routes with { statusCode, error, message }', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ statusCode: 404, error: 'Not Found', message: 'Route GET /nope not found' });
  });

  it('health check works without auth', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
  });
});

describe('authentication', () => {
  it('rejects requests without a token', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
  });

  it('rejects a forged token', async () => {
    const forged = await new SignJWT({ app_metadata: { role: 'admin' } })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(ADMIN_ID)
      .setIssuer(`${SUPABASE_URL}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('another-secret-another-secret-12345'));
    const res = await app.inject({ method: 'GET', url: '/reports/kpis', headers: bearer(forged) });
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Invalid access token');
  });

  it('rejects an expired token', async () => {
    const expired = await token(EMPLOYEE_ID, 'employee', '-1m');
    const res = await app.inject({ method: 'GET', url: '/time-entries/current', headers: bearer(expired) });
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toMatch(/expired/i);
  });

  it('rejects a malformed header', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: 'Token abc' } });
    expect(res.statusCode).toBe(401);
  });
});

describe('role-based access', () => {
  it.each([
    ['GET', '/time-entries'],
    ['GET', '/shifts'],
    ['POST', '/shifts'],
    ['PATCH', `/shifts/${ADMIN_ID}`],
    ['PATCH', `/time-entries/${ADMIN_ID}`],
    ['PATCH', `/time-entries/${ADMIN_ID}/approve`],
    ['GET', '/reports/summary'],
    ['GET', '/reports/export'],
    ['GET', '/reports/kpis'],
    ['GET', '/employees'],
  ] as const)('employees get 403 on %s %s', async (method, url) => {
    const res = await app.inject({
      method,
      url,
      headers: bearer(await token(EMPLOYEE_ID, 'employee')),
      ...(method === 'GET' ? {} : { payload: {} }),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ statusCode: 403, error: 'Forbidden' });
  });
});

describe('validation (Zod)', () => {
  it('validates registration', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { fullName: 'A', email: 'not-an-email', password: 'short' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error).toBe('Bad Request');
    expect(body.message).toContain('body.fullName');
    expect(body.message).toContain('body.email');
    expect(body.message).toContain('body.password');
  });

  it('validates shift times', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/shifts',
      headers: bearer(await token(ADMIN_ID, 'admin')),
      payload: {
        userId: EMPLOYEE_ID,
        plannedStart: '2026-12-16T17:00:00+02:00',
        plannedEnd: '2026-12-16T09:00:00+02:00',
        location: 'HQ',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('The shift must end after it starts');
  });

  it('requires a correction note', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/time-entries/${EMPLOYEE_ID}`,
      headers: bearer(await token(ADMIN_ID, 'manager')),
      payload: { clockOut: '2026-12-16T17:00:00+02:00' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('body.note');
  });

  it('validates path ids', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/breaks/not-a-uuid/end',
      headers: bearer(await token(EMPLOYEE_ID, 'employee')),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('params.id');
  });

  it('validates query strings', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/time-entries/my?pageSize=1000&from=2026-12-01',
      headers: bearer(await token(EMPLOYEE_ID, 'employee')),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('querystring');
  });
});
