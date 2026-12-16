import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { uuidParam } from '../../lib/schemas.js';
import { currentUser, userDb } from '../../plugins/auth.js';
import { createShiftBody, listShiftsQuery, myShiftsQuery, updateShiftBody } from './shifts.schemas.js';
import { ShiftService } from './shifts.service.js';

const shiftRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new ShiftService(app.supabase, app.breakRules, app.env);
  const tags = ['Shifts'];
  const security = [{ bearerAuth: [] }];
  const staffOnly = [app.authorize('admin', 'manager')];

  app.addHook('onRequest', app.authenticate);

  app.get(
    '/my',
    { schema: { tags, security, summary: "Current employee's planned shifts — date range filter", querystring: myShiftsQuery } },
    async (request) =>
      service.listMine(userDb(request), currentUser(request).id, request.query.from, request.query.to),
  );

  app.get(
    '/',
    {
      onRequest: staffOnly,
      schema: { tags, security, summary: 'All shifts — filter by employee & week (admin)', querystring: listShiftsQuery },
    },
    async (request) => service.list(userDb(request), request.query),
  );

  app.post(
    '/',
    { onRequest: staffOnly, schema: { tags, security, summary: 'Create planned shift (admin)', body: createShiftBody } },
    async (request, reply) => reply.status(201).send(await service.create(currentUser(request).id, request.body)),
  );

  app.patch(
    '/:id',
    {
      onRequest: staffOnly,
      schema: { tags, security, summary: 'Update / cancel planned shift (admin)', params: uuidParam, body: updateShiftBody },
    },
    async (request) => service.update(request.params.id, request.body),
  );
};

export default shiftRoutes;
