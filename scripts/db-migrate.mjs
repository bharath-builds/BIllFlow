// Apply supabase/migrations/*.sql to the Supabase Postgres database, in order,
// recording each applied file and SHA-256 checksum so it runs once. Reads
// VITE_SUPABASE_URL and SUPABASE_DB_PASSWORD from the environment or .env.local.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('..', import.meta.url));
const envFile = join(root, '.env.local');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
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
const host = process.env.SUPABASE_DB_HOST ?? `db.${ref}.supabase.co`;
const sslMode = process.env.SUPABASE_DB_SSL;
const ssl =
  sslMode === 'disable' || (!sslMode && (host === 'localhost' || host === '127.0.0.1'))
    ? false
    : process.env.SUPABASE_DB_SSL_INSECURE === '1'
      ? { rejectUnauthorized: false }
      : { rejectUnauthorized: true };

const client = new pg.Client({
  host,
  port: Number(process.env.SUPABASE_DB_PORT ?? 5432),
  user: process.env.SUPABASE_DB_USER ?? 'postgres',
  database: process.env.SUPABASE_DB_NAME ?? 'postgres',
  password,
  ssl,
});

// Arbitrary fixed 64-bit key to serialize concurrent migration runners.
const ADVISORY_LOCK_KEY = '7319482011';

const dir = join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

await client.connect();
try {
  await client.query('select pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
  await client.query(
    'create table if not exists public._billflow_migrations (name text primary key, applied_at timestamptz not null default now(), checksum text)',
  );
  await client.query('alter table public._billflow_migrations add column if not exists checksum text');
  await client.query('alter table public._billflow_migrations enable row level security');
  await client.query('revoke all on public._billflow_migrations from anon, authenticated');

  const existing = await client.query('select name, checksum from public._billflow_migrations');
  const done = new Map(existing.rows.map((r) => [r.name, r.checksum]));

  for (const f of files) {
    const sql = readFileSync(join(dir, f), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');

    if (done.has(f)) {
      const prevChecksum = done.get(f);
      if (prevChecksum && prevChecksum !== checksum) {
        throw new Error(`Migration ${f} has changed since it was applied (expected checksum ${prevChecksum}, got ${checksum}).`);
      }
      if (!prevChecksum) {
        await client.query('update public._billflow_migrations set checksum = $2 where name = $1', [f, checksum]);
      }
      console.log(`skip  ${f}`);
      continue;
    }

    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into public._billflow_migrations (name, checksum) values ($1, $2)', [f, checksum]);
      await client.query('commit');
      console.log(`apply ${f}`);
    } catch (e) {
      await client.query('rollback');
      throw e;
    }
  }
} finally {
  await client.query('select pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
  await client.end();
}
