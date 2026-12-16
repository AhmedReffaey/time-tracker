import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { badRequest } from '../../lib/errors.js';
import { currentUser } from '../../plugins/auth.js';
import { avatarFile, forgotPasswordBody, loginBody, refreshBody, registerBody, updateMeBody } from './auth.schemas.js';
import { AuthService } from './auth.service.js';

const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new AuthService(app.supabase, app.env, app.log);
  const strictLimit = { rateLimit: { max: app.env.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } };
  const tags = ['Auth'];
  const security = [{ bearerAuth: [] }];

  app.post(
    '/register',
    { config: strictLimit, schema: { tags, summary: 'Register — name, email, password', body: registerBody } },
    async (request, reply) => reply.status(201).send(await service.register(request.body)),
  );

  app.post(
    '/login',
    { config: strictLimit, schema: { tags, summary: 'Login → returns JWT', body: loginBody } },
    async (request) => service.login(request.body),
  );

  app.post(
    '/refresh',
    { config: strictLimit, schema: { tags, summary: 'Exchange a refresh token for a new JWT', body: refreshBody } },
    async (request) => service.refresh(request.body.refreshToken),
  );

  app.post(
    '/forgot-password',
    { config: strictLimit, schema: { tags, summary: 'Trigger Supabase password reset email', body: forgotPasswordBody } },
    async (request, reply) => {
      await service.forgotPassword(request.body.email);
      return reply.status(202).send({ message: 'If an account exists for this email, a reset link is on its way.' });
    },
  );

  app.post(
    '/logout',
    { onRequest: [app.authenticate], schema: { tags, security, summary: 'Revoke the current session' } },
    async (request, reply) => {
      await service.logout(currentUser(request).accessToken);
      return reply.status(204).send();
    },
  );

  app.get(
    '/me',
    { onRequest: [app.authenticate], schema: { tags, security, summary: 'Current user profile incl. role' } },
    async (request) => {
      const user = currentUser(request);
      return service.getProfile(user.id, user.accessToken);
    },
  );

  app.patch(
    '/me',
    { onRequest: [app.authenticate], schema: { tags, security, summary: 'Update own profile', body: updateMeBody } },
    async (request) => service.updateProfile(currentUser(request).id, request.body.fullName),
  );

  app.post(
    '/me/avatar',
    {
      onRequest: [app.authenticate],
      schema: { tags, security, summary: 'Upload avatar (multipart/form-data, field "file") → Supabase Storage' },
    },
    async (request) => {
      if (!request.isMultipart()) throw badRequest('Send the avatar as multipart/form-data');
      const part = await request.file();
      if (!part) throw badRequest('No file uploaded — use the form field "file"');
      const buffer = await part.toBuffer();
      const parsed = avatarFile.safeParse({ mimetype: part.mimetype, size: buffer.length });
      if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid file');
      return service.uploadAvatar(currentUser(request).id, { buffer, mimetype: parsed.data.mimetype });
    },
  );
};

export default authRoutes;
