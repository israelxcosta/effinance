import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Popover } from 'radix-ui';
import { toast } from 'sonner';
import { FileText, Paperclip, ThumbsUp, X } from 'lucide-react';
import { formatBRL, formatDateBR, todayISO, type Transaction } from '@effinance/shared';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { MoneyInput } from '@/components/ui/money-input';
import { DateInput } from '@/components/ui/date-input';
import { Switch } from '@/components/ui/switch';
import { useAccounts } from '@/features/accounts/api';
import { useCategories } from '@/features/categories/api';
import { CategoryPicker, type CategoryValue } from '@/features/categories/category-picker';
import { desktopBridge } from '@/desktop/bridge';
import { IS_DESKTOP } from '@/lib/demo';
import { toastError } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { useSetPaid, useSetReceipt } from '../api';

const RECEIPT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp';
const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;

/**
 * One click on 👎: everything about paying in one place — amount (planned by default), date, account,
 * interest and fines when paid late, and the receipt (desktop app) — then "Pagar R$ X".
 */
export function PayPopover({
  tx,
  open,
  onOpenChange,
  children,
}: {
  tx: Transaction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The 👎 toggle the popup is anchored to. */
  children: ReactNode;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Anchor asChild>
        <span className="inline-flex shrink-0">{children}</span>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="bottom"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 w-[min(400px,calc(100vw-24px))] rounded-2xl border border-border bg-surface p-4 shadow-lg outline-none data-[state=open]:animate-fade-in"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {open ? <PayForm tx={tx} onDone={() => onOpenChange(false)} /> : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PayForm({ tx, onDone }: { tx: Transaction; onDone: () => void }) {
  const accounts = useAccounts();
  const income = tx.type === 'income';
  const categories = useCategories({ type: income ? 'income' : 'expense' });
  const setPaid = useSetPaid();
  const setReceipt = useSetReceipt();
  const today = todayISO();
  const [amount, setAmount] = useState(tx.amount);
  const [accountId, setAccountId] = useState(tx.accountId ?? '');
  // Bills already due: the due date (change it when paid late); future ones: today.
  const [paidAt, setPaidAt] = useState(tx.date < today ? tx.date : today);
  const [asFees, setAsFees] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [diffCategory, setDiffCategory] = useState<CategoryValue>({ categoryId: '', subcategoryId: '' });
  const [saving, setSaving] = useState(false);

  const diff = amount - tx.amount;
  // Interest and fines: expenses paid after the due date; the switch says when the extra is a price
  // correction or higher consumption instead.
  const late = paidAt > tx.date;
  const separate = !income && diff > 0 && late && asFees;
  const overdue = !tx.paid && tx.date < today;

  // Default category of the extra: "Juros e multas", when the workspace has it.
  const lateFee = useMemo(() => {
    for (const c of categories.data ?? []) {
      const sub = c.subcategories.find((s) => s.name.toLowerCase() === 'juros e multas' && !s.archived);
      if (sub) return { categoryId: c.id, subcategoryId: sub.id };
      if (c.name.toLowerCase() === 'juros e multas') return { categoryId: c.id, subcategoryId: '' };
    }
    return null;
  }, [categories.data]);
  useEffect(() => {
    if (lateFee && !diffCategory.categoryId) setDiffCategory(lateFee);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lateFee]);

  function pickFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = RECEIPT_ACCEPT;
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      if (f.size > MAX_RECEIPT_BYTES) {
        toast.error('O comprovante passa de 15 MB.');
        return;
      }
      setFile(f);
    };
    input.click();
  }

  async function pay() {
    if (amount <= 0) {
      toast.error('Informe o valor');
      return;
    }
    setSaving(true);
    try {
      await setPaid.mutateAsync({
        id: tx.id,
        input: {
          paid: true,
          paidAt,
          accountId: accountId || undefined,
          ...(diff !== 0
            ? {
                amount,
                differenceAs: diff > 0 ? (separate ? 'fees' : 'amount') : undefined,
                differenceCategoryId: separate ? diffCategory.categoryId || undefined : undefined,
                differenceSubcategoryId: separate ? diffCategory.subcategoryId || undefined : undefined,
              }
            : {}),
        },
      });
      let where = '';
      if (file && IS_DESKTOP) {
        try {
          const saved = await desktopBridge().receipts.save({
            bytes: new Uint8Array(await file.arrayBuffer()),
            originalName: file.name,
            dueDate: tx.date,
            description: tx.description,
          });
          await setReceipt.mutateAsync({
            id: tx.id,
            receipt: { folder: saved.folder, fileName: saved.fileName, mimeType: saved.mimeType, size: saved.size, inDrive: saved.drive === 'saved' },
          });
          where = ` · comprovante em Comprovantes\\${saved.folder}${saved.drive === 'saved' ? ' e no Drive' : ''}`;
          if (saved.drive === 'failed') toast.warning('O comprovante não foi enviado ao Google Drive; a cópia no computador ficou salva.');
        } catch (error) {
          toastError(error);
        }
      }
      toast.success(
        (separate
          ? `${income ? 'Recebido' : 'Pago'} com ${formatBRL(diff)} de juros e multa`
          : diff !== 0
            ? `${income ? 'Recebido' : 'Pago'}: ${formatBRL(amount)}`
            : income
              ? 'Recebimento confirmado'
              : 'Pagamento confirmado') + `${where} 👍`,
      );
      onDone();
    } catch (error) {
      toastError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void pay();
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-label font-semibold text-fg">
            {income ? 'Receber' : 'Pagar'} {tx.description}
          </p>
          <p className="text-xs text-muted">
            Vence {formatDateBR(tx.date)} · previsto {formatBRL(tx.amount)}
            {overdue ? <span className="font-medium text-danger"> · atrasada</span> : null}
          </p>
        </div>
        <Popover.Close className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-bg-subtle hover:text-fg" aria-label="Fechar">
          <X className="size-4" />
        </Popover.Close>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label={income ? 'Valor recebido' : 'Valor pago'}>
          <MoneyInput value={amount} onChange={setAmount} />
        </Field>
        <Field label={income ? 'Recebido em' : 'Pago em'}>
          <DateInput value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Conta">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Sem conta vinculada</option>
            {(accounts.data ?? [])
              .filter((a) => !a.archived || a.id === tx.accountId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </Select>
        </Field>
      </div>

      {!income && diff > 0 ? (
        <div className="mt-3 flex flex-col gap-3 border-t border-border pt-3">
          <label className={cn('flex items-center justify-between gap-3', !late && 'opacity-60')}>
            <span className="min-w-0">
              <span className="block text-label font-medium text-fg">Lançar como juros e multa</span>
              <span className="block text-xs text-muted">{late ? `${formatBRL(diff)} em lançamento separado` : 'Só após o vencimento'}</span>
            </span>
            <Switch checked={separate} onCheckedChange={setAsFees} disabled={!late} aria-label="Lançar como juros e multa" />
          </label>
          {separate ? (
            <Field label="Categoria">
              <CategoryPicker type="expense" value={diffCategory} onChange={setDiffCategory} placeholder="Juros e multas" />
            </Field>
          ) : null}
        </div>
      ) : null}

      {IS_DESKTOP ? (
        <div className="mt-3 border-t border-border pt-3">
          {file ? (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted px-3 py-2.5">
              <FileText className="size-5 shrink-0 text-brand-text" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-label font-medium text-fg">{file.name}</p>
                <p className="text-xs text-muted">Comprovantes\{tx.date.slice(5, 7)}-{tx.date.slice(0, 4)}</p>
              </div>
              <button type="button" onClick={() => setFile(null)} className="text-xs font-semibold text-muted hover:text-danger">
                Remover
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={pickFile}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-3 py-3 text-label font-medium text-muted transition-colors hover:bg-bg-subtle hover:text-fg"
            >
              <Paperclip className="size-4" /> Anexar comprovante
            </button>
          )}
        </div>
      ) : null}

      <div className="mt-4 flex justify-end gap-2">
        <Popover.Close asChild>
          <Button type="button" variant="ghost">
            Cancelar
          </Button>
        </Popover.Close>
        <Button type="submit" loading={saving} disabled={amount <= 0}>
          <ThumbsUp /> {income ? 'Receber' : 'Pagar'} {formatBRL(amount)}
        </Button>
      </div>
    </form>
  );
}
