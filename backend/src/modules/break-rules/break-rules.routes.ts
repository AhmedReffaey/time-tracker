import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

const breakRuleRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/',
    {
      onRequest: [app.authenticate],
      schema: { tags: ['Break rules'], security: [{ bearerAuth: [] }], summary: 'Statutory break rules' },
    },
    async () => app.breakRules.list(),
  );
};

export default breakRuleRoutes;
