import { useState } from 'react';
import type { TransactionQuery } from '@effinance/shared';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/misc';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useTransactions } from '@/features/transactions/api';
import { TransactionRow } from '@/features/transactions/components/transaction-row';

const PAGE_SIZE = 50;

/** The transactions behind a report total (card purchases one by one, in the month of their invoice). */
export function ReportTransactions({ query }: { query: Omit<ReportQuery, 'page' | 'pageSize' | 'sort'> }) {
  const [pages, setPages] = useState(1);
  return (
    <>
      {Array.from({ length: pages }, (_, i) => (
        <Page key={i} query={{ ...query, sort: 'date_desc', page: i + 1, pageSize: PAGE_SIZE }} onMore={i + 1 === pages ? () => setPages(pages + 1) : undefined} />
      ))}
    </>
  );
}

/** The API reads the flag from the query string. */
type ReportQuery = Omit<TransactionQuery, 'unclassified'> & { unclassified?: boolean };

function Page({ query, onMore }: { query: ReportQuery; onMore?: () => void }) {
  const { unclassified, ...rest } = query;
  const list = useTransactions({ ...rest, ...(unclassified ? { unclassified: 'true' } : {}) });
  if (list.isPending) return <SkeletonRows rows={3} className="p-3" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} className="m-3" />;
  const remaining = list.data.total - Number(query.page) * PAGE_SIZE;
  return (
    <>
      {list.data.items.map((tx) => (
        <TransactionRow key={tx.id} tx={tx} />
      ))}
      {onMore && remaining > 0 ? (
        <div className="p-2 text-center">
          <Button variant="outline" size="sm" onClick={onMore}>
            Mostrar mais ({remaining})
          </Button>
        </div>
      ) : null}
    </>
  );
}
