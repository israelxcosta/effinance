import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app';
import { admin, createTestApp, registerUser, resetDb, type Client } from './helpers';
import { sql } from 'drizzle-orm';
import { executeRows } from '../src/lib/sql';

let app: App;
let c: Client;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app);
  c = await registerUser(app);
});

type Cat = { id: string; name: string; type: string; subcategories: { id: string; name: string }[] };
const tree = async (type = 'expense') => (await c.get(`/categories?type=${type}`)).body as Cat[];
const byName = (list: Cat[], name: string) => list.find((x) => x.name === name)!;

describe('moving a subcategory to another category', () => {
  it('moves it with its entries and recurring series', async () => {
    const list = await tree();
    const housing = byName(list, 'Moradia');
    const finance = byName(list, 'Impostos e taxas');
    const sub = housing.subcategories.find((s) => s.name === 'Aluguel')!;

    const single = (await c.post('/transactions', { type: 'expense', description: 'Aluguel out', amount: 150000, date: '2026-10-05', categoryId: housing.id, subcategoryId: sub.id })).body;
    const series = (
      await c.post('/transactions', { type: 'expense', description: 'Aluguel', amount: 150000, date: '2026-10-10', categoryId: housing.id, subcategoryId: sub.id, recurrenceKind: 'recurring', frequency: 'monthly', occurrences: 3 })
    ).body as { id: string; recurrenceId: string }[];

    const res = await c.post(`/categories/${sub.id}/move`, { parentId: finance.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: sub.id, parentId: finance.id });

    const after = await tree();
    expect(byName(after, 'Impostos e taxas').subcategories.map((s) => s.id)).toContain(sub.id);
    expect(byName(after, 'Moradia').subcategories.map((s) => s.id)).not.toContain(sub.id);

    const id = (single as { id?: string }).id ?? (single as { id: string }[])[0]!.id;
    expect((await c.get(`/transactions/${id}`)).body).toMatchObject({ categoryId: finance.id, subcategoryId: sub.id });
    for (const t of series) expect((await c.get(`/transactions/${t.id}`)).body.categoryId).toBe(finance.id);
    const [tpl] = await executeRows<{ category: string }>(admin(), sql`select template->>'categoryId' as category from recurrences where id = ${series[0]!.recurrenceId}`);
    expect(tpl!.category).toBe(finance.id);
  });

  it('only moves subcategories, into an active top-level category of the same type', async () => {
    const list = await tree();
    const housing = byName(list, 'Moradia');
    const transport = byName(list, 'Transporte');
    const sub = housing.subcategories[0]!;
    const income = (await tree('income'))[0]!;
    // A top-level category cannot be moved; the target must be top-level and of the same type.
    expect((await c.post(`/categories/${housing.id}/move`, { parentId: transport.id })).status).toBe(422);
    expect((await c.post(`/categories/${sub.id}/move`, { parentId: transport.subcategories[0]!.id })).status).toBe(422);
    expect((await c.post(`/categories/${sub.id}/move`, { parentId: income.id })).status).toBe(422);
    expect((await c.put(`/categories/${transport.id}`, { name: 'Transporte', icon: 'car', color: '#2563EB', archived: true })).status).toBe(200);
    expect((await c.post(`/categories/${sub.id}/move`, { parentId: transport.id })).status).toBe(422);
  });

  it("never moves into or out of another workspace's categories", async () => {
    const list = await tree();
    const sub = byName(list, 'Moradia').subcategories[0]!;
    const other = await registerUser(app);
    const theirs = ((await other.get('/categories?type=expense')).body as Cat[])[0]!;
    expect((await c.post(`/categories/${sub.id}/move`, { parentId: theirs.id })).status).toBe(404);
    expect((await other.post(`/categories/${sub.id}/move`, { parentId: theirs.id })).status).toBe(404);
  });
});
