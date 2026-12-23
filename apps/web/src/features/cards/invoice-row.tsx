import { useState } from 'react';
import { useNavigate } from 'react-router';
import { INVOICE_STATUS_LABELS, formatBRL, formatDateBR, formatMonthKey, type InvoiceRowInfo, type Transaction } from '@effinance/shared';
import { Badge } from '@/components/ui/badge';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Money } from '@/components/ui/misc';
import { PaidToggle } from '@/components/ui/paid-toggle';
import { usePermissions } from '@/features/auth/permissions';
import { DueLabel, SourceLabel } from '@/features/transactions/components/transaction-row';
import { useCards } from './api';
import { PayInvoiceDialog } from './pay-invoice-dialog';

export function invoiceHref(invoice: Pick<InvoiceRowInfo, 'cardId' | 'month'>): string {
  return `/cartoes/${invoice.cardId}?fatura=${invoice.month}`;
}

/** A whole card invoice as one bill: 👎 pays it, the row opens its purchases. */
export function InvoiceRow({ tx, invoice }: { tx: Transaction; invoice: InvoiceRowInfo }) {
  const navigate = useNavigate();
  const { readOnlyReason } = usePermissions();
  const [paying, setPaying] = useState(false);
  const purchases = `${invoice.count} ${invoice.count === 1 ? 'compra' : 'compras'}`;
  const partlyPaid = invoice.unpaidTotal > 0 && invoice.unpaidTotal < invoice.total;
  return (
    <div className="@container">
      <div className="group flex items-center gap-2.5 rounded-lg px-2 py-3 transition-colors hover:bg-surface-muted @md:gap-3 @md:px-3 @lg:px-4">
        <PaidToggle
          paid={tx.paid}
          kind="expense"
          disabled={Boolean(readOnlyReason)}
          disabledReason={readOnlyReason ?? undefined}
          // The payment is undone in the invoice itself, where it is listed.
          onToggle={(paid) => (paid ? setPaying(true) : navigate(invoiceHref(invoice)))}
        />
        <button type="button" onClick={() => navigate(invoiceHref(invoice))} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="hidden @md:contents">
            <CategoryIcon icon="credit-card" color="#3F64BE" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-fg">{tx.description}</span>
              <Badge tone="brand" className="hidden shrink-0 @md:inline-flex">{formatMonthKey(invoice.month, 'short')}</Badge>
              <Money value={-tx.amount} signed className="ml-auto shrink-0 pl-2 text-sm @md:hidden" />
            </span>
            <span className="mt-0.5 flex items-center gap-x-2 text-xs text-muted">
              <span className="min-w-0 truncate">
                {invoice.partial ? `${purchases} deste filtro` : `${purchases} · ${INVOICE_STATUS_LABELS[invoice.status]}`}
                {partlyPaid && !invoice.partial ? ` · falta pagar ${formatBRL(invoice.unpaidTotal)}` : ''}
              </span>
              <span className="shrink-0 whitespace-nowrap @xl:hidden">
                · <DueLabel tx={tx} />
              </span>
            </span>
          </span>
        </button>
        <div className="hidden w-40 min-w-0 shrink-0 @4xl:block @5xl:w-56">
          <SourceLabel tx={tx} />
        </div>
        <div className="hidden w-32 shrink-0 text-right @xl:block">
          <p className="text-label font-medium text-fg tabular">{formatDateBR(tx.date)}</p>
          <DueLabel tx={tx} />
        </div>
        <div className="hidden w-28 shrink-0 text-right @md:block @lg:w-32">
          <Money value={-tx.amount} signed className="text-title" />
        </div>
        <span className="size-8 shrink-0" aria-hidden />
      </div>
      {paying ? <PayFromRow tx={tx} invoice={invoice} onClose={() => setPaying(false)} /> : null}
    </div>
  );
}

/** Mounted only while paying: loads the card to suggest its default account. */
function PayFromRow({ tx, invoice, onClose }: { tx: Transaction; invoice: InvoiceRowInfo; onClose: () => void }) {
  const cards = useCards({ includeArchived: true });
  const card = cards.data?.find((c) => c.id === invoice.cardId) ?? { id: invoice.cardId, name: tx.creditCard?.name ?? '' };
  return <PayInvoiceDialog open onOpenChange={(o) => !o && onClose()} card={card} invoice={invoice} />;
}
