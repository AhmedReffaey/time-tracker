import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { toProfile } from '../../lib/mappers.js';
import type { ProfileRow } from '../../lib/rows.js';
import { unwrap } from '../../lib/supabase.js';
import { userDb } from '../../plugins/auth.js';

const listEmployeesQuery = z.object({
  role: z.enum(['employee', 'manager', 'admin']).optional(),
  search: z.string().trim().max(100).optional(),
});

const employeeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/',
    {
      onRequest: [app.authenticate, app.authorize('admin', 'manager')],
      schema: {
        tags: ['Employees'],
        security: [{ bearerAuth: [] }],
        summary: 'List people (for filters and the shift planner) (admin)',
        querystring: listEmployeesQuery,
      },
    },
    async (request) => {
      let q = userDb(request).from('profiles').select('*').order('full_name');
      if (request.query.role) q = q.eq('role', request.query.role);
      if (request.query.search) {
        // drop characters with a meaning in PostgREST filters / LIKE patterns
        const term = request.query.search.replace(/[%_,()*"\\]/g, ' ').trim();
        if (term) q = q.or(`full_name.ilike.*${term}*,email.ilike.*${term}*`);
      }
      return unwrap<ProfileRow[]>(await q).map(toProfile);
    },
  );
};

export default employeeRoutes;
