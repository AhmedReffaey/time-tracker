import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { uuidParam } from '../../lib/schemas.js';
import { currentUser } from '../../plugins/auth.js';
import { TimeEntryService } from '../time-entries/time-entries.service.js';

const breakRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = new TimeEntryService(app.supabase, app.breakRules, app.env);

  app.patch(
    '/:id/end',
    {
      onRequest: [app.authenticate],
      schema: { tags: ['Time entries & breaks'], security: [{ bearerAuth: [] }], summary: 'End running break', params: uuidParam },
    },
    async (request) => service.endBreak(currentUser(request).id, request.params.id),
  );
};

export default breakRoutes;
