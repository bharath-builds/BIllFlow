// Apply supabase/migrations/*.sql to the Supabase Postgres database, in order,
// recording each applied file so it runs once. Reads VITE_SUPABASE_URL and
// SUPABASE_DB_PASSWORD from the environment or from .env.local.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const root = new URL('..', import.meta.url).pathname;
const envFile = join(root, '.env.local');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

const url = process.env.VITE_SUPABASE_URL;
const password = process.env.SUPABASE_DB_PASSWORD;
if (!url || !password) {
  console.error('Set VITE_SUPABASE_URL and SUPABASE_DB_PASSWORD (in .env.local) first.');
  process.exit(1);
}
const ref = new URL(url).hostname.split('.')[0];
const client = new pg.Client({
  host: process.env.SUPABASE_DB_HOST ?? `db.${ref}.supabase.co`,
  port: Number(process.env.SUPABASE_DB_PORT ?? 5432),
  user: process.env.SUPABASE_DB_USER ?? 'postgres',
  database: 'postgres',
  password,
  ssl: { rejectUnauthorized: false },
});

const dir = join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

await client.connect();
try {
  await client.query('create table if not exists public._billflow_migrations (name text primary key, applied_at timestamptz not null default now())');
  await client.query('alter table public._billflow_migrations enable row level security');
  await client.query('revoke all on public._billflow_migrations from anon, authenticated');
  const done = new Set((await client.query('select name from public._billflow_migrations')).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) {
      console.log(`skip  ${f}`);
      continue;
    }
    await client.query('begin');
    try {
      await client.query(readFileSync(join(dir, f), 'utf8'));
      await client.query('insert into public._billflow_migrations (name) values ($1)', [f]);
      await client.query('commit');
      console.log(`apply ${f}`);
    } catch (e) {
      await client.query('rollback');
      throw e;
    }
  }
} finally {
  await client.end();
}
