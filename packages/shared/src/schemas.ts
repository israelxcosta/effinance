// Zod schemas for every API input (bodies and query strings).
// The API validates with them and the web reuses them in react-hook-form.

import { z } from 'zod';
import {
  ACCOUNT_TYPES,
  ASSET_TYPES,
  INVESTMENT_INCOME_KINDS,
  BANK_CODES,
  CARD_BRANDS,
  CATEGORY_TYPES,
  FREQUENCIES,
  GRANULARITIES,
  ICON_NAMES,
  PAYMENT_METHODS,
  RECURRENCE_KINDS,
  SERIES_SCOPES,
  TRANSACTION_STATUSES,
} from './constants';
import { isISODate } from './utils/dates';
import { isValidDocument, isValidPhone, onlyDigits } from './utils/documents';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const idSchema = z.uuid({ message: 'ID inválido' });

/**
 * Calendar years accepted from clients. Postgres has no year 0 and reports reach back a year before
 * `from` (opening balances, history), so far-off years would surface as database errors (500).
 */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2199;

const inYearRange = (value: string) => {
  const year = Number(value.slice(0, 4));
  return year >= MIN_YEAR && year <= MAX_YEAR;
};

export const isoDateSchema = z
  .string()
  .refine(isISODate, { message: 'Data inválida (use AAAA-MM-DD)' })
  .refine(inYearRange, { message: `Use uma data entre ${MIN_YEAR} e ${MAX_YEAR}` });

export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Mês inválido (use AAAA-MM)' })
  .refine(inYearRange, { message: `Use um mês entre ${MIN_YEAR} e ${MAX_YEAR}` });

/** Largest amount accepted anywhere (R$ 1 bilhão, in cents). */
export const MAX_AMOUNT_CENTS = 100_000_000_000;

/** Positive amount in cents. */
export const amountSchema = z
  .int({ message: 'Valor inválido' })
  .positive({ message: 'Informe um valor maior que zero' })
  .max(100_000_000_000, { message: 'Valor muito alto' });

/** Any amount in cents (balances may be negative). */
export const signedAmountSchema = z
  .int({ message: 'Valor inválido' })
  .min(-100_000_000_000)
  .max(100_000_000_000);

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Cor inválida' });
export const iconSchema = z.enum(ICON_NAMES);
export const bankCodeSchema = z.enum(BANK_CODES);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const requiredName = (max = 80) =>
  z.string().trim().min(1, { message: 'Informe o nome' }).max(max, { message: `Máximo de ${max} caracteres` });

const dayOfMonth = z.int().min(1, { message: 'Dia inválido' }).max(31, { message: 'Dia inválido' });

/** Query-string pagination. */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const dateRangeQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((v) => v.from <= v.to, { message: 'Data inicial maior que a final', path: ['to'] });

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const registerSchema = z.object({
  name: requiredName(80),
  email: z.email({ message: 'E-mail inválido' }).trim().toLowerCase(),
  password: z
    .string()
    .min(10, { message: 'A senha deve ter ao menos 10 caracteres' })
    .max(128, { message: 'Senha muito longa' })
    .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), { message: 'Use letras e números' }),
  /** LGPD: explicit acceptance of the terms of use and privacy policy. */
  acceptTerms: z.literal(true, { message: 'Aceite os termos de uso e a política de privacidade' }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email({ message: 'E-mail inválido' }).trim().toLowerCase(),
  password: z.string().min(1, { message: 'Informe a senha' }),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z.object({
  name: requiredName(80),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ---------------------------------------------------------------------------
// Categories (a subcategory is a category with parentId; it inherits the parent's type)
// ---------------------------------------------------------------------------

export const categoryInputSchema = z.object({
  name: requiredName(60),
  type: z.enum(CATEGORY_TYPES),
  icon: iconSchema.default('tag'),
  color: colorSchema.default('#152B61'),
  parentId: idSchema.nullish().transform((v) => v ?? null),
});
export type CategoryInput = z.input<typeof categoryInputSchema>;

export const categoryQuerySchema = z.object({
  type: z.enum(CATEGORY_TYPES).optional(),
  includeArchived: z.stringbool().optional(),
});

export const categoryUpdateSchema = categoryInputSchema
  .omit({ type: true, parentId: true })
  .extend({ archived: z.boolean().optional() });
export type CategoryUpdateInput = z.input<typeof categoryUpdateSchema>;

/** Moves a subcategory to another top-level category of the same type (its entries follow). */
export const moveSubcategorySchema = z.object({ parentId: idSchema });
export type MoveSubcategoryInput = z.input<typeof moveSubcategorySchema>;

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export const accountInputSchema = z.object({
  name: requiredName(60),
  type: z.enum(ACCOUNT_TYPES),
  bank: bankCodeSchema.nullish().transform((v) => v ?? null),
  color: colorSchema.default('#152B61'),
  icon: iconSchema.default('wallet'),
  initialBalance: signedAmountSchema.default(0),
  /** Whether the account counts toward the "saldo em contas" total. */
  includeInTotal: z.boolean().default(true),
  archived: z.boolean().default(false),
});
export type AccountInput = z.input<typeof accountInputSchema>;

export const accountQuerySchema = z.object({
  includeArchived: z.stringbool().optional(),
});

// ---------------------------------------------------------------------------
// Credit cards
// ---------------------------------------------------------------------------

export const creditCardInputSchema = z.object({
  name: requiredName(60),
  bank: bankCodeSchema,
  brand: z.enum(CARD_BRANDS),
  limit: amountSchema,
  closingDay: dayOfMonth,
  dueDay: dayOfMonth,
  color: colorSchema.default('#152B61'),
  /** Account suggested when paying the invoice. */
  defaultAccountId: idSchema.nullish().transform((v) => v ?? null),
  archived: z.boolean().default(false),
});
export type CreditCardInput = z.input<typeof creditCardInputSchema>;

export const payInvoiceSchema = z.object({
  accountId: idSchema,
  date: isoDateSchema,
  /** Defaults to the unpaid total of the invoice. Only full payment is supported. */
  amount: amountSchema.optional(),
});
export type PayInvoiceInput = z.infer<typeof payInvoiceSchema>;

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export const goalInputSchema = z.object({
  name: requiredName(60),
  targetAmount: amountSchema,
  deadline: isoDateSchema.nullish().transform((v) => v ?? null),
  icon: iconSchema.default('target'),
  color: colorSchema.default('#152B61'),
  accountId: idSchema.nullish().transform((v) => v ?? null),
  /** Fixed-income title in that broker/bank ("Tesouro Selic 2029"): saving books a purchase of it. */
  assetName: optionalText(30),
  notes: optionalText(500),
  archived: z.boolean().default(false),
});
export type GoalInput = z.input<typeof goalInputSchema>;

export const goalContributionInputSchema = z.object({
  /** Negative values register a withdrawal from the goal. */
  amount: signedAmountSchema.refine((v) => v !== 0, { message: 'Informe um valor' }),
  date: isoDateSchema,
  note: optionalText(200),
  /**
   * Goals kept in an account (Aplicação): the current account the money leaves (saving) or returns to
   * (withdrawal). The server books the transfer; required when the goal has an account.
   */
  accountId: idSchema.nullish().transform((v) => v ?? null),
});
export type GoalContributionInput = z.input<typeof goalContributionInputSchema>;

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

export const contactInputSchema = z.object({
  name: requiredName(120),
  document: z
    .string()
    .nullish()
    .transform((v) => (v ? onlyDigits(v) : null))
    .refine((v) => v === null || isValidDocument(v), { message: 'CPF/CNPJ inválido' }),
  email: z
    .union([z.email({ message: 'E-mail inválido' }), z.literal('')])
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null)),
  phone: z
    .string()
    .nullish()
    .transform((v) => (v ? onlyDigits(v) : null))
    .refine((v) => v === null || isValidPhone(v), { message: 'Telefone inválido' }),
  zipCode: z
    .string()
    .nullish()
    .transform((v) => (v ? onlyDigits(v) : null))
    .refine((v) => v === null || v.length === 8, { message: 'CEP inválido' }),
  street: optionalText(120),
  number: optionalText(20),
  complement: optionalText(60),
  district: optionalText(80),
  city: optionalText(80),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .length(2, { message: 'UF inválida' })
    .nullish()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  notes: optionalText(500),
});
export type ContactInput = z.input<typeof contactInputSchema>;

export const contactQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(80).optional(),
});

// ---------------------------------------------------------------------------
// Transactions (contas a pagar / a receber / lançamentos)
// ---------------------------------------------------------------------------

const transactionBaseSchema = z.object({
  type: z.enum(['income', 'expense']),
  description: z
    .string()
    .trim()
    .min(1, { message: 'Informe a descrição' })
    .max(120, { message: 'Máximo de 120 caracteres' }),
  /** For installments with installmentAmountMode = 'total' this is the TOTAL purchase amount. */
  amount: amountSchema,
  /** Due date (vencimento) / competence date. For card purchases: purchase date. */
  date: isoDateSchema,
  paid: z.boolean().default(false),
  /** Defaults to `date` when paid. */
  paidAt: isoDateSchema.nullish().transform((v) => v ?? null),
  accountId: idSchema.nullish().transform((v) => v ?? null),
  creditCardId: idSchema.nullish().transform((v) => v ?? null),
  categoryId: idSchema.nullish().transform((v) => v ?? null),
  subcategoryId: idSchema.nullish().transform((v) => v ?? null),
  contactId: idSchema.nullish().transform((v) => v ?? null),
  paymentMethod: z
    .enum(PAYMENT_METHODS)
    .nullish()
    .transform((v) => v ?? null),
  notes: optionalText(1000),
});

export const transactionSplitSchema = z.object({
  categoryId: idSchema,
  subcategoryId: idSchema.nullish().transform((v) => v ?? null),
  amount: amountSchema,
});
export type TransactionSplitInput = z.input<typeof transactionSplitSchema>;

export const transactionInputSchema = transactionBaseSchema
  .extend({
    /**
     * Divides `amount` across categories (2–10 parts). One linked transaction is created per part
     * (same date, account, status and repetition), sharing a `splitGroupId`; the parts' categories
     * replace `categoryId`/`subcategoryId` and their amounts must add up to `amount`.
     */
    splits: z
      .array(transactionSplitSchema)
      .min(2, { message: 'Divida em pelo menos 2 categorias' })
      .max(10, { message: 'Máximo de 10 categorias' })
      .nullish()
      .transform((v) => v ?? null),
    recurrenceKind: z.enum(RECURRENCE_KINDS).default('single'),
    frequency: z.enum(FREQUENCIES).default('monthly'),
    /** installment: number of installments (2–360). */
    installments: z.int().min(2, { message: 'Mínimo de 2 parcelas' }).max(360).nullish(),
    installmentAmountMode: z.enum(['total', 'per_installment']).default('total'),
    /**
     * installment: first installment to create (purchase registered late). Earlier ones are skipped,
     * the rest keep their number (9/12…) and dates counted from the purchase date.
     */
    startInstallment: z.int().min(1).max(360).nullish(),
    /** recurring: number of occurrences (2–360); null/undefined = no end. */
    occurrences: z.int().min(2).max(360).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.accountId && v.creditCardId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Escolha uma conta OU um cartão',
        path: ['creditCardId'],
      });
    }
    if (v.creditCardId && v.type !== 'expense') {
      ctx.addIssue({
        code: 'custom',
        message: 'Cartão de crédito só pode ser usado em despesas',
        path: ['creditCardId'],
      });
    }
    if (v.recurrenceKind === 'installment' && !v.installments) {
      ctx.addIssue({ code: 'custom', message: 'Informe a quantidade de parcelas', path: ['installments'] });
    }
    if (v.startInstallment && v.startInstallment > 1 && (v.recurrenceKind !== 'installment' || !v.installments || v.startInstallment > v.installments)) {
      ctx.addIssue({ code: 'custom', message: 'A parcela inicial deve estar entre 1 e o total de parcelas', path: ['startInstallment'] });
    }
    if (v.subcategoryId && !v.categoryId) {
      ctx.addIssue({ code: 'custom', message: 'Selecione a categoria', path: ['categoryId'] });
    }
    if (v.splits) {
      const sum = v.splits.reduce((acc, s) => acc + s.amount, 0);
      if (sum !== v.amount) {
        ctx.addIssue({
          code: 'custom',
          message: 'A soma das categorias deve ser igual ao valor total',
          path: ['splits'],
        });
      }
    }
  });
export type TransactionInput = z.input<typeof transactionInputSchema>;
export type TransactionInputParsed = z.output<typeof transactionInputSchema>;

/**
 * Anticipates installments of an installment purchase: the LAST `count` unpaid installments after
 * this one (all of them by default) move to `date` (default: today). On a credit card they land in
 * the invoice that receives purchases made on that date (the current open invoice).
 */
export const anticipateInstallmentsSchema = z.object({
  count: z.int().min(1, { message: 'Antecipe ao menos 1 parcela' }).max(360).optional(),
  date: isoDateSchema.optional(),
});
export type AnticipateInstallmentsInput = z.input<typeof anticipateInstallmentsSchema>;

export const seriesScopeQuerySchema = z.object({
  scope: z.enum(SERIES_SCOPES).default('one'),
});

/**
 * Partial update. With scope 'future'/'all' every field except date/paid/paidAt is applied to
 * the unpaid occurrences of the series (paid ones are history and stay untouched).
 */
export const transactionUpdateSchema = transactionBaseSchema
  .omit({ type: true })
  // No default here: an omitted `paid` must keep the current value.
  .extend({ paid: z.boolean() })
  .partial()
  .superRefine((v, ctx) => {
    if (v.accountId && v.creditCardId) {
      ctx.addIssue({ code: 'custom', message: 'Escolha uma conta OU um cartão', path: ['creditCardId'] });
    }
  });
export type TransactionUpdateInput = z.input<typeof transactionUpdateSchema>;

/** Quick 👍/👎 toggle. */
export const setPaidSchema = z.object({
  paid: z.boolean(),
  paidAt: isoDateSchema.nullish(),
  /** Account used to pay/receive when the transaction had none. */
  accountId: idSchema.nullish(),
  /**
   * Amount actually paid/received, when it differs from the planned one (only with `paid: true`).
   * Lower, or higher on/before the due date: this entry becomes that amount (smaller bill, price
   * correction, higher consumption). Higher after the due date: by default the entry keeps its amount
   * and the difference becomes its own paid entry (interest and fines) — see `differenceAs`.
   */
  amount: amountSchema.nullish(),
  /**
   * What to do with a higher amount: 'fees' = separate interest-and-fines entry (only when paid after
   * the due date); 'amount' = the entry itself becomes the paid amount. Default: 'fees' when late,
   * otherwise 'amount'.
   */
  differenceAs: z.enum(['fees', 'amount']).nullish(),
  /** Category of the difference when `amount` is higher; default: "Juros e multas" (created if missing). */
  differenceCategoryId: idSchema.nullish(),
  differenceSubcategoryId: idSchema.nullish(),
});
export type SetPaidInput = z.infer<typeof setPaidSchema>;

/**
 * Payment receipt saved by the desktop app (Documentos\\Effinance\\Comprovantes\\MM-AAAA): the
 * transaction keeps only where it is. The file itself never reaches the API.
 */
export const transactionReceiptSchema = z.object({
  folder: z.string().regex(/^(0[1-9]|1[0-2])-\d{4}$/, { message: 'Pasta inválida' }),
  fileName: z
    .string()
    .trim()
    .min(5)
    .max(120)
    .refine((v) => !/[\\/:*?"<>|\u0000-\u001f]/.test(v) && !v.includes('..'), { message: 'Nome de arquivo inválido' })
    .refine((v) => /\.(pdf|jpe?g|png|webp)$/i.test(v), { message: 'Tipo de arquivo inválido' }),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  size: z.int().min(1).max(15 * 1024 * 1024),
  /** Also uploaded to the Google Drive (Effinance > Comprovantes > MM-AAAA). */
  inDrive: z.boolean().default(false),
});
export type TransactionReceipt = z.output<typeof transactionReceiptSchema>;

export const setReceiptSchema = z.object({ receipt: transactionReceiptSchema.nullable() });

export const transactionQuerySchema = paginationQuerySchema.extend({
  type: z.enum(['income', 'expense', 'transfer']).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  status: z.enum(TRANSACTION_STATUSES).default('all'),
  accountId: idSchema.optional(),
  creditCardId: idSchema.optional(),
  categoryId: idSchema.optional(),
  /** With `categoryId`: only what has no subcategory. Alone: only what has no category. */
  unclassified: z.stringbool().optional(),
  contactId: idSchema.optional(),
  recurrenceKind: z.enum(RECURRENCE_KINDS).optional(),
  /** `TRANSACTION_ORIGINS` (integrations.ts, which imports this module — kept in sync by a type check there). */
  origin: z.enum(['manual', 'file', 'open_finance']).optional(),
  search: z.string().trim().max(80).optional(),
  sort: z.enum(['date_asc', 'date_desc', 'amount_desc', 'amount_asc']).default('date_asc'),
  /**
   * invoices: card purchases are not listed one by one; each invoice is a single row (due date and
   * amount to pay), as in "Contas a pagar". purchases: one row per purchase.
   */
  cardView: z.enum(['purchases', 'invoices']).default('purchases'),
});
export type TransactionQuery = z.input<typeof transactionQuerySchema>;

// ---------------------------------------------------------------------------
// Transfers & investments
// ---------------------------------------------------------------------------

export const transferInputSchema = z
  .object({
    fromAccountId: idSchema,
    toAccountId: idSchema,
    amount: amountSchema,
    date: isoDateSchema,
    description: optionalText(120),
    notes: optionalText(1000),
    /** Scheduled (future) transfers can be created as pending. */
    paid: z.boolean().default(true),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, {
    message: 'Escolha contas diferentes',
    path: ['toAccountId'],
  });
export type TransferInput = z.input<typeof transferInputSchema>;

export const transferQuerySchema = paginationQuerySchema.extend({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  accountId: idSchema.optional(),
  kind: z.enum(['transfer', 'investment', 'redemption', 'card_payment']).optional(),
});

// ---------------------------------------------------------------------------
// Statement (extrato)
// ---------------------------------------------------------------------------

export const statementQuerySchema = z
  .object({
    /** Omit for "todas as contas" (non-investment accounts included in total). */
    accountId: idSchema.optional(),
    from: isoDateSchema,
    to: isoDateSchema,
    includePending: z.stringbool().default(true),
  })
  .refine((v) => v.from <= v.to, { message: 'Data inicial maior que a final', path: ['to'] });
export type StatementQuery = z.input<typeof statementQuerySchema>;

// ---------------------------------------------------------------------------
// Dashboard & reports
// ---------------------------------------------------------------------------

export const dashboardQuerySchema = z.object({
  month: monthKeySchema,
});

const reportRange = {
  from: isoDateSchema,
  to: isoDateSchema,
};

export const categoryReportQuerySchema = z.object({
  ...reportRange,
  type: z.enum(CATEGORY_TYPES).default('expense'),
  granularity: z.enum(GRANULARITIES).default('month'),
  /** 'paid' = realizado; 'all' = realizado + previsto. */
  status: z.enum(['all', 'paid']).default('all'),
  /** Breaks a single category down into its subcategories. */
  categoryId: idSchema.optional(),
});
export type CategoryReportQuery = z.input<typeof categoryReportQuerySchema>;

export const contactReportQuerySchema = z.object({
  ...reportRange,
  granularity: z.enum(GRANULARITIES).default('month'),
  status: z.enum(['all', 'paid']).default('all'),
});
export type ContactReportQuery = z.input<typeof contactReportQuerySchema>;

export const comparisonReportQuerySchema = z.object({
  aFrom: isoDateSchema,
  aTo: isoDateSchema,
  bFrom: isoDateSchema,
  bTo: isoDateSchema,
  type: z.enum(CATEGORY_TYPES).default('expense'),
  status: z.enum(['all', 'paid']).default('all'),
});
export type ComparisonReportQuery = z.input<typeof comparisonReportQuerySchema>;

export const cashflowReportQuerySchema = z.object({
  ...reportRange,
  granularity: z.enum(GRANULARITIES).default('month'),
  accountId: idSchema.optional(),
});
export type CashflowReportQuery = z.input<typeof cashflowReportQuerySchema>;

export const EVOLUTION_INTERVALS = ['month', 'quarter', 'year'] as const;
export type EvolutionInterval = (typeof EVOLUTION_INTERVALS)[number];

/** Category × period matrix: `months` months ending at `to` (inclusive), grouped by `interval`. */
export const evolutionReportQuerySchema = z.object({
  to: monthKeySchema,
  months: z.coerce.number().int().min(1).max(36).default(12),
  interval: z.enum(EVOLUTION_INTERVALS).default('month'),
});
export type EvolutionReportQuery = z.input<typeof evolutionReportQuerySchema>;

export const overviewReportQuerySchema = z.object({
  ...reportRange,
});
export type OverviewReportQuery = z.input<typeof overviewReportQuerySchema>;

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(80),
});

// ---------------------------------------------------------------------------
// Investments (portfolio): purchases → positions with average price
// ---------------------------------------------------------------------------

/** Quantity of an asset: positive, up to 8 decimal places (fractions for crypto, funds…). */
export const assetQuantitySchema = z
  .number({ message: 'Informe a quantidade' })
  .positive({ message: 'A quantidade deve ser maior que zero' })
  .max(1_000_000_000_000, { message: 'Quantidade muito alta' })
  .refine((v) => Math.abs(Math.round(v * 1e8) - v * 1e8) < 1e-3, { message: 'Use no máximo 8 casas decimais' });

export const investmentPurchaseInputSchema = z.object({
  assetType: z.enum(ASSET_TYPES),
  /** Ticker or code ("PETR4", "HGLG11", "BTC", "CDB Banco X 2028"): stored in upper case. */
  ticker: z
    .string()
    .trim()
    .min(1, { message: 'Informe o ativo' })
    .max(30, { message: 'Máximo de 30 caracteres' })
    .transform((v) => v.toUpperCase().replace(/\s+/g, ' ')),
  name: optionalText(80),
  /** Broker (an investment account). Empty: the default "Carteira" (created when missing). */
  accountId: idSchema.nullish().transform((v) => v ?? null),
  /** Account the money left: the purchase books an "Aplicação" (transfer) from it to the broker. */
  paidFromAccountId: idSchema.nullish().transform((v) => v ?? null),
  date: isoDateSchema,
  quantity: assetQuantitySchema,
  /** Price per unit, in cents. */
  unitPrice: amountSchema,
  /** Brokerage fees and taxes of the purchase, in cents (they go into the average price). */
  fees: z.int().min(0).max(100_000_000_000).default(0),
})
  // The total becomes the amount of the "Aplicação" transfer: same cap as any amount (amountSchema).
  .refine((v) => Math.round(v.quantity * v.unitPrice) + v.fees <= MAX_AMOUNT_CENTS, {
    message: 'Valor total da compra muito alto',
    path: ['unitPrice'],
  });
export type InvestmentPurchaseInput = z.input<typeof investmentPurchaseInputSchema>;

const tickerSchema = z
  .string()
  .trim()
  .min(1, { message: 'Informe o ativo' })
  .max(30, { message: 'Máximo de 30 caracteres' })
  .transform((v) => v.toUpperCase().replace(/\s+/g, ' '));

/** Sale of part or all of a position: the result is computed with the average price. */
export const investmentSaleInputSchema = z
  .object({
    ticker: tickerSchema,
    /** Broker the money stays at. Empty: the broker of the latest purchase of the asset. */
    accountId: idSchema.nullish().transform((v) => v ?? null),
    date: isoDateSchema,
    quantity: assetQuantitySchema,
    /** Sale price per unit, in cents. */
    unitPrice: amountSchema,
    fees: z.int().min(0).max(100_000_000_000).default(0),
  })
  .refine((v) => Math.round(v.quantity * v.unitPrice) <= MAX_AMOUNT_CENTS, {
    message: 'Valor da venda muito alto',
    path: ['unitPrice'],
  });
export type InvestmentSaleInput = z.input<typeof investmentSaleInputSchema>;

/** Dividends, JCP, interest or yield received at a broker (an income transaction in "Rendimentos"). */
export const investmentIncomeInputSchema = z.object({
  kind: z.enum(INVESTMENT_INCOME_KINDS),
  /** Asset that paid it (optional: e.g. interest on the cash at the broker). */
  ticker: tickerSchema.nullish().transform((v) => v ?? null),
  /** Broker the money went to. Empty: the broker of the asset, else the default "Carteira". */
  accountId: idSchema.nullish().transform((v) => v ?? null),
  date: isoDateSchema,
  amount: amountSchema,
});
export type InvestmentIncomeInput = z.input<typeof investmentIncomeInputSchema>;

// ---------------------------------------------------------------------------
// Loans (empréstimos)
// ---------------------------------------------------------------------------

/**
 * A loan: `amount` enters `accountId` on `date` (income) and `installments` pending payments,
 * adding up to `total`, are due monthly from `firstDueDate`.
 */
export const loanInputSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, { message: 'Informe a descrição' })
      .max(100, { message: 'Máximo de 100 caracteres' }),
    /** Amount borrowed (credited to the account). */
    amount: amountSchema,
    /** Total to pay back (sum of the installments). */
    total: amountSchema,
    installments: z.int({ message: 'Informe a quantidade de parcelas' }).min(1, { message: 'Mínimo de 1 parcela' }).max(360, { message: 'Máximo de 360 parcelas' }),
    /** Day the money is credited. */
    date: isoDateSchema,
    /** Due date of the first installment (the next ones are monthly). */
    firstDueDate: isoDateSchema,
    /** Account that receives the money (and pays the installments by default). */
    accountId: idSchema,
    /** Account the installments are paid from; defaults to `accountId`. */
    paymentAccountId: idSchema.nullish().transform((v) => v ?? null),
    contactId: idSchema.nullish().transform((v) => v ?? null),
    /** Installments category; empty = "Financeiro › Empréstimos" (created on first use). */
    categoryId: idSchema.nullish().transform((v) => v ?? null),
    subcategoryId: idSchema.nullish().transform((v) => v ?? null),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.total < v.amount) {
      ctx.addIssue({ code: 'custom', message: 'O total a pagar não pode ser menor que o valor recebido', path: ['total'] });
    }
    if (v.firstDueDate <= v.date) {
      ctx.addIssue({ code: 'custom', message: 'O 1º vencimento deve ser depois da data do crédito', path: ['firstDueDate'] });
    }
    if (v.subcategoryId && !v.categoryId) {
      ctx.addIssue({ code: 'custom', message: 'Selecione a categoria', path: ['categoryId'] });
    }
  });
export type LoanInput = z.input<typeof loanInputSchema>;
