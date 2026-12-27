// Cross-checks the numbers of every screen over the full demo data (hundreds of transactions, cards,
// installments, subscriptions, investments): the same money must add up the same everywhere.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMonthKey, monthRange } from '@effinance/shared';
import type { App } from '../src/app';
import { DEMO_EMAIL, DEMO_PASSWORD, seedDemo } from '../src/db/demo-seed';
import { createTestApp, resetDb } from './helpers';

const TODAY = '2026-10-20';
const MONTHS = Array.from({ length: 9 }, (_, i) => addMonthKey('2026-10', i - 5));

let app: App;
let token: string;

async function get(url: string): Promise<any> {
  const res = await app.inject({ method: 'GET', url: `/api${url}`, headers: { authorization: `Bearer ${token}` } });
  expect(res.statusCode, `${url}: ${res.body.slice(0, 200)}`).toBe(200);
  return res.json();
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

beforeAll(async () => {
  app = await createTestApp();
  await resetDb(app);
  await seedDemo(app.db);
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: DEMO_EMAIL, password: DEMO_PASSWORD } });
  expect(res.statusCode).toBe(200);
  token = res.json().token ?? res.json().accessToken;
}, 60_000);
afterAll(async () => {
  await resetDb(app);
  await app.close();
});

describe('numbers agree across screens', () => {
  it.each(MONTHS)('%s: dashboard, reports and bills', async (month) => {
    const { from, to } = monthRange(month);
    const range = `from=${from}&to=${to}`;
    const [dash, overview, categories, comparison, evolution, bills, purchases, incomes] = await Promise.all([
      get(`/dashboard?month=${month}`),
      get(`/reports/overview?${range}`),
      get(`/reports/categories?${range}&type=expense&granularity=month`),
      get(`/reports/comparison?aFrom=${from}&aTo=${to}&bFrom=${from}&bTo=${to}&type=expense`),
      get(`/reports/evolution?to=${month}&months=1&interval=month`),
      get(`/transactions?type=expense&${range}&cardView=invoices&pageSize=100`),
      get(`/transactions?type=expense&${range}&pageSize=1`),
      get(`/transactions?type=income&${range}&cardView=invoices&pageSize=1`),
    ]);
    const { income, expense, paidExpense, pendingExpense, paidIncome, pendingIncome } = dash.summary;
    expect(paidExpense + pendingExpense).toBe(expense);
    expect(paidIncome + pendingIncome).toBe(income);
    expect(overview).toMatchObject({ income, expense });
    expect(categories.total).toBe(expense);
    expect(comparison.a).toMatchObject({ income, expense });
    expect(evolution.expense.total).toBe(expense);
    expect(evolution.income.total).toBe(income);
    expect(sum(dash.expensesByCategory.map((c: any) => c.amount))).toBe(expense);
    // Contas a pagar / a receber
    expect(bills.summary).toMatchObject({ total: expense, paid: paidExpense, pending: pendingExpense });
    expect(purchases.summary).toMatchObject({ total: expense, paid: paidExpense, pending: pendingExpense, overdue: bills.summary.overdue });
    expect(incomes.summary).toMatchObject({ total: income, paid: paidIncome, pending: pendingIncome });
    expect(sum(bills.items.map((t: any) => t.amount))).toBe(expense);
    expect(bills.items.filter((t: any) => t.creditCardId && !t.invoice)).toEqual([]);
    // Drilling down a category from the dashboard shows the same amount.
    for (const c of dash.expensesByCategory.slice(0, 6)) {
      if (!c.categoryId) continue;
      const drill = await get(`/transactions?type=expense&${range}&cardView=invoices&categoryId=${c.categoryId}`);
      expect(drill.summary.total, c.name).toBe(c.amount);
    }
  });

  it('reports: the transactions opened under a subcategory add up to it', async () => {
    const range = 'from=2026-08-01&to=2026-12-31';
    let checked = 0;
    for (const [type, status] of [['expense', 'all'], ['expense', 'paid'], ['income', 'all']]) {
      const top = await get(`/reports/categories?${range}&type=${type}&status=${status}&granularity=month`);
      const list = (q: string) => get(`/transactions?${range}&type=${type}&status=${status}&pageSize=1&${q}`);
      for (const c of top.series) {
        if (!c.categoryId) {
          expect((await list('unclassified=true')).summary.total).toBe(c.total);
          checked++;
          continue;
        }
        const subs = await get(`/reports/categories?${range}&type=${type}&status=${status}&granularity=month&categoryId=${c.categoryId}`);
        for (const s of subs.series) {
          const rows = await list(s.categoryId ? `categoryId=${s.categoryId}` : `categoryId=${c.categoryId}&unclassified=true`);
          expect(rows.summary.total, `${c.name} > ${s.name}`).toBe(s.total);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('each invoice in the bills is the invoice of the card screen', async () => {
    const bills = await get('/transactions?type=expense&from=2026-05-01&to=2027-02-28&cardView=invoices&pageSize=100&sort=amount_desc');
    const pages = [bills];
    for (let p = 2; p <= Math.ceil(bills.total / 100); p++) {
      pages.push(await get(`/transactions?type=expense&from=2026-05-01&to=2027-02-28&cardView=invoices&pageSize=100&sort=amount_desc&page=${p}`));
    }
    const all = pages.flatMap((p) => p.items);
    // Pagination neither repeats nor loses rows, and keeps the order.
    expect(new Set(all.map((t: any) => t.id)).size).toBe(bills.total);
    expect(all).toHaveLength(bills.total);
    expect(all.map((t: any) => t.amount)).toEqual(all.map((t: any) => t.amount).sort((a: number, b: number) => b - a));

    const rows = all.filter((t: any) => t.invoice);
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows) {
      const inv = await get(`/credit-cards/${row.creditCardId}/invoices/${row.invoiceMonth}`);
      expect(row).toMatchObject({ amount: inv.total, date: inv.dueDate, paid: inv.unpaidTotal === 0 });
      expect(row.invoice).toMatchObject({ status: inv.status, unpaidTotal: inv.unpaidTotal, count: inv.transactions.length, partial: false });
      expect(sum(inv.transactions.map((t: any) => t.amount))).toBe(inv.total);
    }
  });

  it('overdue bills: dashboard card = Contas a pagar, invoices included', async () => {
    const dash = await get('/dashboard?month=2026-10');
    const list = await get('/transactions?type=expense&status=overdue&cardView=invoices&pageSize=100');
    expect(dash.overdue).toEqual({ count: list.total, amount: list.summary.total });
    expect(list.items.every((t: any) => t.overdue && t.date < TODAY)).toBe(true);
    expect(dash.upcoming.some((t: any) => t.creditCardId && !t.invoice)).toBe(false);
  });

  it('balances: accounts, statement, cash flow and dashboard', async () => {
    const accounts = await get('/accounts?includeArchived=true');
    for (const a of accounts) {
      const st = await get(`/statement?accountId=${a.id}&from=2026-10-01&to=${TODAY}`);
      expect(st.closingBalance, a.name).toBe(a.balance);
      const amounts = st.entries.filter((e: any) => !e.pending).map((e: any) => e.amount);
      expect(st.openingBalance + sum(amounts), a.name).toBe(st.closingBalance);
    }
    const cash = accounts.filter((a: any) => a.type !== 'investment' && a.includeInTotal && !a.archived);
    const dash = await get('/dashboard?month=2026-10');
    expect(dash.balances.accounts).toBe(sum(cash.map((a: any) => a.balance)));
    const { accounts: acc, investments, cardDebt, netWorth } = dash.balances;
    expect(netWorth).toBe(acc + investments - cardDebt);
    const cards = await get('/credit-cards?includeArchived=true');
    expect(cardDebt).toBe(sum(cards.map((c: any) => c.usedLimit)));

    const flow = await get('/reports/cashflow?from=2026-10-01&to=2026-12-31&granularity=month');
    const all = await get(`/statement?from=2026-10-01&to=${TODAY}`);
    expect(flow.openingBalance).toBe(all.openingBalance);
    expect(flow.openingBalance + sum(flow.periods.map((p: any) => p.net))).toBe(flow.closingBalance);
    // What is still to be paid in November leaves the account in November's cash flow.
    const nov = await get('/transactions?type=expense&status=pending&from=2026-11-01&to=2026-11-30&cardView=invoices&pageSize=100');
    const withAccount = nov.items.filter((t: any) => t.invoice || t.accountId);
    expect(flow.periods[1].pendingOutflow).toBeGreaterThanOrEqual(sum(withAccount.map((t: any) => t.amount)));
  });

  it('investments: the brokers hold what the portfolio says', async () => {
    const p = await get('/investments');
    const accounts = await get('/accounts');
    for (const b of p.brokers) {
      const account = accounts.find((a: any) => a.id === b.id);
      if (account) expect(b.invested + b.available, b.name).toBe(account.balance);
    }
  });
});
