import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { isoDate } from '../../lib/schemas.js';
import { currentUser, userDb } from '../../plugins/auth.js';
import { ReportService } from './reports.service.js';

const reportQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    groupBy: z.enum(['day', 'week', 'month']).default('week'),
    userId: z.uuid().optional(),
  })
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: '`from` and `to` must be provided together',
    path: ['to'],
  });

const reportRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new ReportService(app.supabase, app.breakRules, app.env, app.log);
  const tags = ['Reports'];
  const security = [{ bearerAuth: [] }];

  app.addHook('onRequest', app.authenticate);
  app.addHook('onRequest', app.authorize('admin', 'manager'));

  app.get(
    '/summary',
    {
      schema: {
        tags,
        security,
        summary: 'Hours per day / week / month, overtime, late arrivals (admin)',
        querystring: reportQuery,
      },
    },
    async (request) => service.summary(userDb(request), request.query),
  );

  app.get(
    '/export',
    { schema: { tags, security, summary: 'Same report as CSV download (admin)', querystring: reportQuery } },
    async (request, reply) => {
      const file = await service.exportCsv(userDb(request), currentUser(request).id, request.query);
      if (file.storageUrl) reply.header('X-Export-Url', file.storageUrl);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${file.filename}"`)
        .header('Cache-Control', 'no-store')
        .send(file.csv);
    },
  );

  app.get(
    '/kpis',
    { schema: { tags, security, summary: 'Dashboard KPI cards (admin)' } },
    async (request) => service.kpis(userDb(request)),
  );

  app.get(
    '/clocked-in',
    { schema: { tags, security, summary: 'Who is clocked in right now (admin)' } },
    async (request) => service.clockedIn(userDb(request)),
  );
};

export default reportRoutes;
