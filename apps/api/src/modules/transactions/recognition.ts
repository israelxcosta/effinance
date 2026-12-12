import { sql, type SQL } from 'drizzle-orm';
import { creditCards, transactions } from '../../db/schema';

/**
 * Due date of the invoice a card purchase/installment belongs to (null for non-card rows).
 * Same rule as `getInvoiceDates`: day `due_day` of the invoice month, clamped to the month length.
 */
export const invoiceDueDate: SQL = sql`(
  select make_date(
    split_part(${transactions.invoiceMonth}, '-', 1)::int,
    split_part(${transactions.invoiceMonth}, '-', 2)::int,
    least(cc.due_day, extract(day from (to_date(${transactions.invoiceMonth} || '-01', 'YYYY-MM-DD') + interval '1 month' - interval '1 day'))::int)
  )
  from ${creditCards} cc
  where cc.id = ${transactions.creditCardId} and ${transactions.invoiceMonth} is not null
)`;

/**
 * Date an income/expense is recognized in reports (category totals, monthly summaries):
 * card purchases count when their invoice is paid (its due date), everything else on its own date.
 */
export const recognizedDate: SQL = sql`coalesce(${invoiceDueDate}, ${transactions.date})`;

/** `recognizedDate` as 'YYYY-MM-DD' text, for selecting/grouping. */
export const recognizedDay = sql<string>`to_char(${recognizedDate}, 'YYYY-MM-DD')`;

/** `recognizedDate` as 'YYYY-MM'. */
export const recognizedMonth = sql<string>`to_char(${recognizedDate}, 'YYYY-MM')`;
