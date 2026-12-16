import type { SupabaseClient } from '@supabase/supabase-js';
import type { BreakRule } from '../../domain/time-calc.js';
import { toBreakRule, toDomainRules, type BreakRuleDto } from '../../lib/mappers.js';
import type { BreakRuleRow } from '../../lib/rows.js';
import { unwrap } from '../../lib/supabase.js';

const CACHE_TTL_MS = 60_000;

/** Break rules change rarely but are needed on almost every request → short in-memory cache. */
export class BreakRuleService {
  private cache: { rules: BreakRuleDto[]; expiresAt: number } | null = null;

  constructor(private readonly db: SupabaseClient) {}

  async list(): Promise<BreakRuleDto[]> {
    if (this.cache && this.cache.expiresAt > Date.now()) return this.cache.rules;
    const rows = unwrap<BreakRuleRow[]>(
      await this.db.from('break_rules').select('id, min_work_minutes, required_break_minutes').order('min_work_minutes'),
    );
    const rules = rows.map(toBreakRule);
    this.cache = { rules, expiresAt: Date.now() + CACHE_TTL_MS };
    return rules;
  }

  async domainRules(): Promise<BreakRule[]> {
    return toDomainRules(await this.list());
  }
}
