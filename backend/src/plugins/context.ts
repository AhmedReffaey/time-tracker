import fp from 'fastify-plugin';
import type { Env } from '../config/env.js';
import type { SupabaseFactory } from '../lib/supabase.js';
import { BreakRuleService } from '../modules/break-rules/break-rules.service.js';

declare module 'fastify' {
  interface FastifyInstance {
    env: Env;
    supabase: SupabaseFactory;
    breakRules: BreakRuleService;
  }
}

/** Shared, app-wide dependencies — injected so tests can swap them. */
export default fp<{ env: Env; supabase: SupabaseFactory }>(
  async (app, { env, supabase }) => {
    app.decorate('env', env);
    app.decorate('supabase', supabase);
    app.decorate('breakRules', new BreakRuleService(supabase.service));
  },
  { name: 'context' },
);
