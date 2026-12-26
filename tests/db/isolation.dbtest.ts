import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { existsSync, readFileSync } from 'node:fs';
import { toRows, TABLE_ORDER, type CloudRows } from '../../src/cloud/mapping';
import { createEmptyData, createSeedData } from '../../src/data/seed';
import { emptyContext, runText } from '../../src/state/executor';
import { detectHeaderRow, suggestMapping } from '../../src/import/fields';
import { applyImport, planImport } from '../../src/import/plan';
import { fromRows } from '../../src/cloud/mapping';
import { forgetLearned, learn } from '../../src/domain/learning';
import { matchProduct } from '../../src/voice/parser';
import { parseCsv, templateCsv } from '../../src/import/read';
import type { AppData } from '../../src/types';

/**
 * Tenant isolation, checked against the real Supabase database with three
 * shops. Everything runs in one transaction that is rolled back, so the
 * project is left exactly as it was. Requires .env.local (see README).
 */

const env: Record<string, string> = { ...process.env } as Record<string, string>;
if (existsSync('.env.local'))
  for (const l of readFileSync('.env.local', 'utf8').split('\n')) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !env[m[1]]) env[m[1]] = m[2];
  }
const configured = Boolean(env.VITE_SUPABASE_URL && env.SUPABASE_DB_PASSWORD);

function books(commands: string[], base: AppData): AppData {
  let st = { data: base, ctx: emptyContext() };
  for (const c of commands) {
    const o = runText(st, c);
    st = { data: o.data, ctx: o.ctx };
  }
  return st.data;
}

const TABLES = ['shops', 'profiles', 'shop_memberships', 'shop_preferences', ...TABLE_ORDER] as const;

describe.skipIf(!configured)('tenant isolation (live database, rolled back)', () => {
  const host = env.SUPABASE_DB_HOST ?? `db.${new URL(env.VITE_SUPABASE_URL ?? 'https://x.supabase.co').hostname.split('.')[0]}.supabase.co`;
  const ssl =
    env.SUPABASE_DB_SSL === 'disable' || (!env.SUPABASE_DB_SSL && (host === 'localhost' || host === '127.0.0.1'))
      ? false
      : env.SUPABASE_DB_SSL_INSECURE === '1'
        ? { rejectUnauthorized: false }
        : { rejectUnauthorized: true };
  const c = new pg.Client({
    host,
    port: Number(env.SUPABASE_DB_PORT ?? 5432),
    user: env.SUPABASE_DB_USER ?? 'postgres',
    database: env.SUPABASE_DB_NAME ?? 'postgres',
    password: env.SUPABASE_DB_PASSWORD,
    ssl,
  });
  const users = { A: crypto.randomUUID(), B: crypto.randomUUID(), C: crypto.randomUUID() };
  const shops: Record<string, string> = {};
  const expected: Record<string, CloudRows> = {};

  const as = (u: string) =>
    c.query(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: u, role: 'authenticated' })]);
  const asAdmin = () => c.query(`select set_config('role', 'postgres', true)`);
  const attempt = async (sql: string, params: unknown[] = []) => {
    await c.query('savepoint s');
    try {
      const r = await c.query(sql, params);
      await c.query('release savepoint s');
      return { rows: r.rows, rowCount: r.rowCount, error: null as string | null };
    } catch (e) {
      await c.query('rollback to savepoint s');
      return { rows: [], rowCount: 0, error: (e as Error).message };
    }
  };
  const count = async (table: string) => Number((await c.query(`select count(*) from public.${table}`)).rows[0].count);

  beforeAll(async () => {
    await c.connect();
    await c.query('begin');
    const meta = (n: string) => JSON.stringify({ full_name: n });
    for (const [k, id] of Object.entries(users))
      await c.query(`insert into auth.users (id, email, aud, role, raw_user_meta_data) values ($1, $2, 'authenticated', 'authenticated', $3::jsonb)`, [id, `${k.toLowerCase()}@isolation.test`, meta(`Owner ${k}`)]);

    // Three shops with different catalogues, prices and customers.
    const data: Record<string, AppData> = {
      A: books(['Daal 2 kilo 180, chawal 5 kilo 300', 'Ramesh ke khate mein daal do', 'haan', 'Ramesh ne 200 diye', 'haan'], createSeedData(Date.now())),
      B: books(['chawal 2 kilo 75 rupaye kilo', 'cash'], { ...createSeedData(Date.now()), customers: [], ledger: [] }),
      C: createEmptyData(Date.now(), { shopName: 'Shop C', lang: 'te', speak: true, onboarded: true, demoMode: false }),
    };
    // Shop C imports its catalogue: products with opening stock, first prices and an import record.
    const rows = parseCsv(templateCsv());
    const h = detectHeaderRow(rows);
    // Shop A taught its assistant "small rice" (and later forgot an old nickname).
    data.A = learn(data.A, { kind: 'product_name', phrase: 'small rice', targetId: 'p_chawal' }, Date.now()).data;
    const nick = learn(data.A, { kind: 'customer_nickname', phrase: 'Ramu', targetId: 'cust_ramesh' }, Date.now());
    data.A = forgetLearned(nick.data, nick.item!.id, Date.now());
    data.C = (await applyImport(data.C, planImport(data.C, rows, h, suggestMapping(rows[h]), 'skip'), 'products.csv', Date.now())).data;
    for (const k of ['A', 'B', 'C'] as const) {
      await as(users[k]);
      const r = await c.query(`insert into public.shops (name, owner_id, category) values ($1, $2, 'grocery') returning id`, [`Shop ${k}`, users[k]]);
      shops[k] = r.rows[0].id;
      await c.query(`insert into public.shop_preferences (shop_id, lang) values ($1, $2)`, [shops[k], k === 'C' ? 'te' : 'hi']);
      expected[k] = toRows(data[k], shops[k]);
      const keys: Record<string, string> = { bill_items: 'shop_id,bill_id,line_no' };
      for (const t of TABLE_ORDER) {
        if (!expected[k][t].length) continue;
        await c.query(
          `insert into public.${t} select * from jsonb_populate_recordset(null::public.${t}, $1) on conflict (${keys[t] ?? 'shop_id,id'}) do nothing`,
          [JSON.stringify(expected[k][t])],
        );
      }
    }
  });

  afterAll(async () => {
    await c.query('rollback').catch(() => {});
    await c.end();
  });

  it('creates a profile and an owner membership for each account', async () => {
    await asAdmin();
    for (const k of ['A', 'B', 'C'] as const) {
      const p = await c.query(`select full_name from public.profiles where user_id = $1`, [users[k]]);
      expect(p.rows[0].full_name).toBe(`Owner ${k}`);
      const m = await c.query(`select role from public.shop_memberships where shop_id = $1 and user_id = $2`, [shops[k], users[k]]);
      expect(m.rows[0].role).toBe('owner');
    }
  });

  it('each owner sees exactly their own rows in every table', async () => {
    for (const k of ['A', 'B', 'C'] as const) {
      await as(users[k]);
      for (const t of TABLES) {
        const own = t === 'shops' || t === 'profiles' || t === 'shop_memberships' || t === 'shop_preferences' ? 1 : expected[k][t as keyof CloudRows].length;
        expect({ k, t, n: await count(t) }).toEqual({ k, t, n: own });
      }
      expect(await count('products')).toBeGreaterThan(0);
    }
    await as(users.C);
    expect(await count('inventory_movements')).toBe(5);
    expect(await count('product_import_jobs')).toBe(1);
  });

  it('keeps stock, price history and import records apart and unchangeable', async () => {
    await as(users.A);
    expect(await count('inventory_movements')).toBe(0);
    const c1 = (await c.query(`select product_id from public.inventory_movements`)).rows;
    expect(c1).toHaveLength(0);
    const ins = await attempt(
      `insert into public.inventory_movements (shop_id, id, product_id, kind, qty_milli, created_at) values ($1, 'm_x', 'p_daal', 'adjustment', 1000, now())`,
      [shops.C],
    );
    expect(ins.error).toMatch(/row-level security/);
    await as(users.C);
    expect((await attempt(`update public.inventory_movements set qty_milli = qty_milli + 1 where shop_id = $1`, [shops.C])).error).toMatch(/cannot be changed/);
    expect((await attempt(`update public.product_price_history set new_paise = 1 where shop_id = $1`, [shops.C])).error).toMatch(/cannot be changed/);
    expect((await attempt(`update public.product_import_jobs set created = 0 where shop_id = $1`, [shops.C])).error).toMatch(/cannot be changed/);
    expect((await attempt(`delete from public.inventory_movements where shop_id = $1`, [shops.C])).error).toMatch(/permission denied/);
    // Re-sending an unchanged row (an idempotent upsert) is allowed.
    const m = expected.C.inventory_movements[0];
    expect((await attempt(`update public.inventory_movements set note = note where shop_id = $1 and id = $2`, [shops.C, m.id])).error).toBeNull();
  });

  it('the same product has each shop’s own price', async () => {
    await as(users.A);
    const a = await c.query(`select rate_paise from public.products where id = 'p_chawal'`);
    await as(users.B);
    const b = await c.query(`select rate_paise from public.products where id = 'p_chawal'`);
    expect(a.rows).toHaveLength(1);
    expect(b.rows).toHaveLength(1);
    expect(Number(a.rows[0].rate_paise)).toBe(6000); // 300 for 5 kg
    expect(Number(b.rows[0].rate_paise)).toBe(7500); // ₹75 a kilo, said as a rate (a line total never changes the catalogue)
  });

  it('blocks reading, writing and changing another shop’s data', async () => {
    await as(users.B);
    expect((await attempt(`select * from public.customers where shop_id = $1`, [shops.A])).rows).toHaveLength(0);
    expect((await attempt(`insert into public.customers (shop_id, id, name, created_at) values ($1, 'x', 'Intruder', now())`, [shops.A])).error).toMatch(/row-level security/);
    expect((await attempt(`update public.shops set name = 'Hacked' where id = $1`, [shops.A])).rowCount).toBe(0);
    expect((await attempt(`update public.products set rate_paise = 1 where shop_id = $1`, [shops.A])).rowCount).toBe(0);
    expect((await attempt(`insert into public.shop_memberships (shop_id, user_id) values ($1, $2)`, [shops.A, users.B])).error).toMatch(/permission denied/);
    expect((await attempt(`insert into public.shops (name, owner_id) values ('Fake', $1)`, [users.A])).error).toMatch(/row-level security/);
  });

  it('cannot transfer a shop, flip is_demo, or edit amounts after saving', async () => {
    await as(users.A);
    expect((await attempt(`update public.shops set owner_id = $1 where id = $2`, [users.B, shops.A])).error).toMatch(/permission denied/);
    expect((await attempt(`update public.shops set is_demo = true where id = $1`, [shops.A])).error).toMatch(/permission denied/);
    expect((await attempt(`update public.bills set total_paise = total_paise + 100, subtotal_paise = subtotal_paise + 100 where shop_id = $1`, [shops.A])).error).toMatch(/cannot be changed/);
    expect((await attempt(`delete from public.bills where shop_id = $1`, [shops.A])).rowCount).toBe(0);
  });

  it('accepts taxed bills whose total includes tax_paise and locks bill_items tax columns', async () => {
    await as(users.A);
    const ins = await attempt(
      `insert into public.bills (shop_id, id, number, subtotal_paise, discount_paise, tax_paise, total_paise, method, created_at)
       values ($1, 'b_tax_test', 999, 10000, 0, 500, 10500, 'cash', now())`,
      [shops.A],
    );
    expect(ins.error).toBeNull();
    const bad = await attempt(
      `insert into public.bills (shop_id, id, number, subtotal_paise, discount_paise, tax_paise, total_paise, method, created_at)
       values ($1, 'b_tax_bad', 1000, 10000, 0, 500, 10000, 'cash', now())`,
      [shops.A],
    );
    expect(bad.error).toMatch(/bills_total_check/);
    const itemIns = await attempt(
      `insert into public.bill_items (shop_id, bill_id, line_no, item_id, name, qty_milli, unit, rate_paise, total_paise, tax_rate_bp, tax_paise)
       values ($1, 'b_tax_test', 1, 'it_tax_1', 'Test item', 1000, 'piece', 10000, 10000, 500, 500)`,
      [shops.A],
    );
    expect(itemIns.error).toBeNull();
    const itemMod = await attempt(
      `update public.bill_items set tax_paise = 0 where shop_id = $1 and bill_id = 'b_tax_test' and line_no = 1`,
      [shops.A],
    );
    expect(itemMod.error).toMatch(/cannot be changed/);
  });

  it('"small rice" learned in shop A is unknown in shop B; forgetting is a status change, never a delete', async () => {
    const restore = async (k: 'A' | 'B') => {
      await as(users[k]);
      const rows = {} as CloudRows;
      for (const t of TABLE_ORDER) (rows as unknown as Record<string, unknown>)[t] = (await c.query(`select * from public.${t}`)).rows.map((r) => ({ ...r, created_at: r.created_at?.toISOString?.() ?? r.created_at, updated_at: r.updated_at?.toISOString?.() ?? r.updated_at, archived_at: r.archived_at?.toISOString?.() ?? r.archived_at, voided_at: r.voided_at?.toISOString?.() ?? r.voided_at }));
      return fromRows(rows, { shopName: k, lang: 'hi', speak: false, onboarded: true, demoMode: false }, Date.now());
    };
    const a = await restore('A');
    const b = await restore('B');
    expect(a.learned.filter((l) => l.status === 'active').map((l) => l.phrase)).toEqual(['small rice']);
    expect(matchProduct(['small', 'rice'], a.products, { learned: a.learned }).matchedText).toBe('small rice');
    expect(b.learned).toEqual([]);
    expect(matchProduct(['small', 'rice'], b.products, { learned: b.learned }).matchedText).not.toBe('small rice');

    await as(users.B);
    expect((await attempt(`select * from public.learned_items where shop_id = $1`, [shops.A])).rows).toHaveLength(0);
    expect((await attempt(`insert into public.learned_items (shop_id, id, kind, phrase, target_id, source, created_at, updated_at) values ($1, 'l_x', 'product_name', 'x', 'p_chawal', 'manual', now(), now())`, [shops.A])).error).toMatch(/row-level security/);
    await as(users.A);
    expect((await attempt(`delete from public.learned_items where shop_id = $1`, [shops.A])).error).toMatch(/permission denied/);
    const live = expected.A.learned_items.find((l) => l.status === 'active')!;
    const gone = expected.A.learned_items.find((l) => l.status === 'deleted')!;
    expect((await attempt(`update public.learned_items set target_id = 'p_daal' where shop_id = $1 and id = $2`, [shops.A, live.id])).error).toMatch(/cannot be moved/);
    expect((await attempt(`update public.learned_items set status = 'active' where shop_id = $1 and id = $2`, [shops.A, gone.id])).error).toMatch(/cannot be changed/);
    expect((await attempt(`update public.learned_items set status = 'deleted', updated_at = now() where shop_id = $1 and id = $2`, [shops.A, live.id])).error).toBeNull();
  });

  it('gives visitors who are not signed in nothing', async () => {
    await c.query(`select set_config('role', 'anon', true)`);
    for (const t of TABLES) expect((await attempt(`select * from public.${t} limit 1`)).error).toMatch(/permission denied/);
  });
});
