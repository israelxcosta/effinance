import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loanMonthlyRate, loanSummary } from '@effinance/shared';
import type { App } from '../src/app';
import { createAccount, createTestApp, registerUser, resetDb, type Client } from './helpers';

let app: App;
let c: Client;
let checking: string;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app);
  c = await registerUser(app);
  checking = await createAccount(c, { name: 'Itaú', initialBalance: 100000 });
});

const loan = (body: Record<string, unknown> = {}) =>
  c.post('/loans', {
    description: 'Empréstimo pessoal Itaú',
    amount: 1000000,
    total: 1200000,
    installments: 12,
    date: '2026-10-05',
    firstDueDate: '2026-11-05',
    accountId: checking,
    ...body,
  });

describe('loan math', () => {
  it('finds the Price-table monthly rate', () => {
    // R$ 10.000 in 12 × R$ 1.000: 2,9229% a.m.
    expect(loanMonthlyRate(1000000, 12, 100000)).toBeCloseTo(0.029229, 5);
    // R$ 1.000 in 10 × R$ 105,58 ≈ 1% a.m.
    expect(loanMonthlyRate(100000, 10, 10558)).toBeCloseTo(0.01, 4);
    expect(loanMonthlyRate(100000, 10, 10000)).toBe(0);
    const s = loanSummary(1000000, 12, 1200000);
    expect(s.interest).toBe(200000);
    expect(s.annualRate).toBeCloseTo(1.029229 ** 12 - 1, 4);
  });
});

describe('loans', () => {
  it('credits the account and schedules the installments as payables', async () => {
    const res = await loan();
    expect(res.status).toBe(201);
    expect(res.body.summary).toMatchObject({ total: 1200000, interest: 200000 });
    expect(res.body.summary.monthlyRate).toBeCloseTo(0.029229, 5);

    // The money is already in the account, as a received income in "Empréstimos".
    expect(res.body.income).toMatchObject({ type: 'income', amount: 1000000, date: '2026-10-05', paid: true, accountId: checking });
    expect(res.body.income.category.name).toBe('Empréstimos');
    expect(res.body.income.notes).toContain('2,92% a.m.');
    expect((await c.get(`/accounts/${checking}`)).body.balance).toBe(1100000);

    // 12 pending installments of R$ 1.000 from 05/11, in Financeiro › Empréstimos.
    const inst = res.body.installments;
    expect(inst).toHaveLength(12);
    expect(inst.map((t: any) => t.date).slice(0, 3)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
    expect(inst.every((t: any) => t.type === 'expense' && !t.paid && t.amount === 100000 && t.accountId === checking)).toBe(true);
    expect(inst[0]).toMatchObject({ recurrenceKind: 'installment', installmentNumber: 1, installmentTotal: 12 });
    expect(inst[0].category.name).toBe('Financeiro');
    expect(inst[0].subcategory.name).toBe('Empréstimos');

    // Categories are reused on the next loan.
    await loan({ description: 'Consignado', amount: 300000, total: 360000, installments: 3 });
    const cats = (await c.get('/categories?type=expense')).body;
    expect(cats.filter((x: any) => x.name === 'Financeiro')).toHaveLength(1);
  });

  it('splits a total that does not divide evenly and accepts one installment', async () => {
    const res = await loan({ total: 1000001, installments: 3 });
    expect(res.body.installments.map((t: any) => t.amount).reduce((a: number, b: number) => a + b, 0)).toBe(1000001);
    const single = await loan({ installments: 1, total: 1050000 });
    expect(single.status).toBe(201);
    expect(single.body.installments).toHaveLength(1);
    expect(single.body.installments[0]).toMatchObject({ amount: 1050000, date: '2026-11-05', paid: false });
  });

  it('uses the chosen category and payment account', async () => {
    const other = await createAccount(c, { name: 'Nubank' });
    const cat = (await c.post('/categories', { name: 'Dívidas', type: 'expense', icon: 'landmark', color: '#64748B' })).body;
    const res = await loan({ paymentAccountId: other, categoryId: cat.id });
    expect(res.body.installments[0]).toMatchObject({ accountId: other, categoryId: cat.id });
    expect(res.body.income.accountId).toBe(checking);
  });

  it('validates the input and the accounts', async () => {
    expect((await loan({ total: 900000 })).status).toBe(400);
    expect((await loan({ firstDueDate: '2026-10-05' })).status).toBe(400);
    const broker = await createAccount(c, { name: 'XP', type: 'investment' });
    expect((await loan({ accountId: broker })).status).toBe(422);
    // Another workspace's account.
    const d = await registerUser(app, 'Outra pessoa');
    const foreign = await createAccount(d, { name: 'Alheia' });
    expect((await loan({ accountId: foreign })).status).toBe(404);
    expect((await c.get('/transactions?type=income')).body.items).toHaveLength(0);
  });
});
