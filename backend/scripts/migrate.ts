/**
 * Applies supabase/migrations/*.sql in order, once each, inside a transaction.
 * Needs DATABASE_URL (Supabase → Project Settings → Database → Connection string, "Session pooler").
 *
 * Alternative without this script: `npx supabase link && npx supabase db push`,
 * or paste the files into the Supabase SQL editor in order.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('✖ DATABASE_URL is not set (see .env.example)');
  process.exit(1);
}

const dir = join(import.meta.dirname, '..', 'supabase', 'migrations');
const sql = postgres(url, { max: 1, onnotice: () => undefined, ssl: url.includes('localhost') ? false : 'require' });

try {
  await sql`create schema if not exists private`;
  await sql`
    create table if not exists private.schema_migrations (
      name       text primary key,
      applied_at timestamptz not null default now()
    )`;

  const applied = new Set((await sql<{ name: string }[]>`select name from private.schema_migrations`).map((r) => r.name));
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  let count = 0;

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`• ${file} (already applied)`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(join(dir, file), 'utf8'));
      await tx`insert into private.schema_migrations (name) values (${file})`;
    });
    console.log(`✔ ${file}`);
    count += 1;
  }

  console.log(count ? `\nApplied ${count} migration(s).` : '\nDatabase is up to date.');
} catch (err) {
  console.error('✖ Migration failed:', (err as Error).message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
