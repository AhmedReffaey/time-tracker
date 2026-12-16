import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { uuidParam } from '../../lib/schemas.js';
import { currentUser, userDb } from '../../plugins/auth.js';
import { bulkApproveBody, correctEntryBody, listEntriesQuery, myEntriesQuery } from './time-entries.schemas.js';
import { TimeEntryService } from './time-entries.service.js';

const timeEntryRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new TimeEntryService(app.supabase, app.breakRules, app.env);
  const tags = ['Time entries & breaks'];
  const security = [{ bearerAuth: [] }];
  const staffOnly = [app.authorize('admin', 'manager')];

  app.addHook('onRequest', app.authenticate);

  // --- employee -------------------------------------------------------------

  app.post(
    '/clock-in',
    { schema: { tags, security, summary: "Clock in — server timestamp, linked to today's shift" } },
    async (request, reply) => reply.status(201).send(await service.clockIn(currentUser(request).id)),
  );

  app.post(
    '/clock-out',
    { schema: { tags, security, summary: 'Clock out — closes open entry, applies break rules' } },
    async (request) => service.clockOut(currentUser(request).id),
  );

  app.post(
    '/:id/breaks',
    { schema: { tags, security, summary: 'Start break on the open entry', params: uuidParam } },
    async (request, reply) =>
      reply.status(201).send(await service.startBreak(currentUser(request).id, request.params.id)),
  );

  app.get(
    '/current',
    { schema: { tags, security, summary: "Time-clock status: running entry, today's shift, totals, break rules" } },
    async (request) => service.status(userDb(request), currentUser(request).id),
  );

  app.get(
    '/my',
    { schema: { tags, security, summary: "Current employee's entries — paginated", querystring: myEntriesQuery } },
    async (request) => service.listMine(userDb(request), currentUser(request).id, request.query),
  );

  // --- admin / manager ------------------------------------------------------

  app.get(
    '/',
    {
      onRequest: staffOnly,
      schema: { tags, security, summary: 'All entries — filter by employee, date, status (admin)', querystring: listEntriesQuery },
    },
    async (request) => service.list(userDb(request), request.query),
  );

  app.post(
    '/approve',
    { onRequest: staffOnly, schema: { tags, security, summary: 'Approve several entries (admin)', body: bulkApproveBody } },
    async (request) => service.approveMany(currentUser(request).id, request.body.ids),
  );

  // owner (via RLS) or staff
  app.get(
    '/:id',
    { schema: { tags, security, summary: 'Single entry with breaks', params: uuidParam } },
    async (request) => service.getById(userDb(request), request.params.id),
  );

  app.patch(
    '/:id',
    {
      onRequest: staffOnly,
      schema: { tags, security, summary: 'Correct times with mandatory note (admin)', params: uuidParam, body: correctEntryBody },
    },
    async (request) => service.correct(currentUser(request).id, request.params.id, request.body),
  );

  app.patch(
    '/:id/approve',
    { onRequest: staffOnly, schema: { tags, security, summary: 'Approve entry (admin)', params: uuidParam } },
    async (request) => service.approve(currentUser(request).id, request.params.id),
  );
};

export default timeEntryRoutes;
