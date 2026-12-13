import { and, eq } from 'drizzle-orm';
import {
  formatBRL,
  loanSummary,
  transactionInputSchema,
  type IconName,
  type LoanResponse,
  type loanInputSchema,
} from '@effinance/shared';
import type { z } from 'zod';
import type { DbExecutor } from '../../db/client';
import { categories } from '../../db/schema';
import { ValidationError } from '../../lib/errors';
import { getAccountOrThrow } from '../common/ownership';
import { createTransaction } from '../transactions/service';

type LoanInput = z.output<typeof loanInputSchema>;

/** Category (and optional subcategory) by name, created on first use. */
async function ensureCategory(
  db: DbExecutor,
  workspaceId: string,
  type: 'income' | 'expense',
  name: string,
  sub: string | null,
  style: { icon: IconName; color: string },
): Promise<{ categoryId: string; subcategoryId: string | null }> {
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.workspaceId, workspaceId), eq(categories.type, type)));
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();
  let top = rows.find((r) => !r.parentId && !r.archived && same(r.name, name));
  if (!top) {
    [top] = await db.insert(categories).values({ workspaceId, name, type, ...style }).returning();
  }
  if (!sub) return { categoryId: top!.id, subcategoryId: null };
  const existing = rows.find((r) => r.parentId === top!.id && !r.archived && same(r.name, sub));
  if (existing) return { categoryId: top!.id, subcategoryId: existing.id };
  const [created] = await db
    .insert(categories)
    .values({ workspaceId, parentId: top!.id, name: sub, type, icon: style.icon, color: top!.color })
    .returning({ id: categories.id });
  return { categoryId: top!.id, subcategoryId: created!.id };
}

const pct = (v: number) => `${(v * 100).toFixed(2).replace('.', ',')}%`;

/**
 * Registers a loan: the borrowed amount as a received income on the credit date and the
 * installments (adding up to `total`) as pending expenses, monthly from `firstDueDate`.
 */
export async function createLoan(db: DbExecutor, workspaceId: string, input: LoanInput): Promise<LoanResponse> {
  const account = await getAccountOrThrow(db, workspaceId, input.accountId);
  const payer = input.paymentAccountId ? await getAccountOrThrow(db, workspaceId, input.paymentAccountId) : account;
  for (const a of [account, payer]) {
    if (a.archived) throw new ValidationError(`A conta ${a.name} está arquivada`);
    if (a.type === 'investment') throw new ValidationError('Use uma conta corrente, poupança ou carteira');
  }
  const summary = loanSummary(input.amount, input.installments, input.total);
  const note = [
    `Empréstimo de ${formatBRL(input.amount)} em ${input.installments}x, total ${formatBRL(input.total)}`,
    `Juros ${formatBRL(summary.interest)} · ${pct(summary.monthlyRate)} a.m. · ${pct(summary.annualRate)} a.a.`,
  ].join('\n');

  return db.transaction(async (tx) => {
    const incomeCategory = await ensureCategory(tx, workspaceId, 'income', 'Empréstimos', null, { icon: 'landmark', color: '#64748B' });
    const expenseCategory = input.categoryId
      ? { categoryId: input.categoryId, subcategoryId: input.subcategoryId }
      : await ensureCategory(tx, workspaceId, 'expense', 'Financeiro', 'Empréstimos', { icon: 'landmark', color: '#64748B' });

    const [income] = await createTransaction(
      tx,
      workspaceId,
      transactionInputSchema.parse({
        type: 'income',
        description: input.description,
        amount: input.amount,
        date: input.date,
        paid: true,
        paidAt: input.date,
        accountId: account.id,
        contactId: input.contactId,
        ...incomeCategory,
        notes: input.notes ? `${note}\n\n${input.notes}` : note,
      }),
    );
    const installments = await createTransaction(
      tx,
      workspaceId,
      transactionInputSchema.parse({
        type: 'expense',
        description: input.description,
        amount: input.total,
        date: input.firstDueDate,
        accountId: payer.id,
        contactId: input.contactId,
        ...expenseCategory,
        ...(input.installments > 1
          ? { recurrenceKind: 'installment', installments: input.installments, installmentAmountMode: 'total' }
          : {}),
        notes: note,
      }),
    );
    return { income: income!, installments, summary };
  });
}
