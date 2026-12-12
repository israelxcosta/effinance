import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app';
import { createAccount, createTestApp, firstCategory, registerUser, resetDb, type Client } from './helpers';

let app: App;
let c: Client;
let bill: string;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app);
  c = await registerUser(app);
  const account = await createAccount(c, { name: 'Nubank' });
  const cat = await firstCategory(c, 'expense');
  const res = await c.post('/transactions', { type: 'expense', description: 'Conta de Gás', amount: 1500, date: '2026-10-16', accountId: account, categoryId: cat.id, paid: false });
  bill = res.body.id ?? res.body[0]?.id;
});

const receipt = { folder: '10-2026', fileName: '2026-10-16 Conta de Gás.pdf', mimeType: 'application/pdf', size: 52000, inDrive: true };

describe('payment receipts (reference only)', () => {
  it('attaches, shows and removes the receipt of a bill', async () => {
    const res = await c.put(`/transactions/${bill}/receipt`, { receipt });
    expect(res.status).toBe(200);
    expect(res.body.receipt).toEqual(receipt);
    expect((await c.get(`/transactions/${bill}`)).body.receipt).toEqual(receipt);
    // Editing the bill keeps it.
    expect((await c.patch(`/transactions/${bill}/paid`, { paid: true })).body.receipt).toEqual(receipt);
    expect((await c.put(`/transactions/${bill}/receipt`, { receipt: null })).body.receipt).toBeNull();
  });

  it('refuses paths, other file types and bad folders', async () => {
    for (const bad of [
      { ...receipt, fileName: '../../segredo.pdf' },
      { ...receipt, fileName: 'C:\\Windows\\x.pdf' },
      { ...receipt, fileName: 'programa.exe' },
      { ...receipt, folder: '13-2026' },
      { ...receipt, folder: '../10-2026' },
      { ...receipt, mimeType: 'text/html' },
      { ...receipt, size: 16 * 1024 * 1024 },
    ]) {
      expect((await c.put(`/transactions/${bill}/receipt`, { receipt: bad })).status).toBe(400);
    }
  });

  it("never touches another workspace's transaction", async () => {
    const other = await registerUser(app);
    expect((await other.put(`/transactions/${bill}/receipt`, { receipt })).status).toBe(404);
    expect((await c.get(`/transactions/${bill}`)).body.receipt).toBeNull();
  });
});
