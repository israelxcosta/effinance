import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { addMonths, formatBRL, loanInputSchema, loanSummary, todayISO, type LoanInput } from '@effinance/shared';
import { Sheet } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { MoneyInput } from '@/components/ui/money-input';
import { DateInput } from '@/components/ui/date-input';
import { ApiRequestError } from '@/lib/api';
import { toastError } from '@/lib/notify';
import { useAccounts } from '@/features/accounts/api';
import { WriteGate } from '@/features/auth/permissions';
import { useCreateLoan } from './api';

interface Values {
  description: string;
  amount: number;
  installments: number;
  installment: number;
  total: number;
  date: string;
  firstDueDate: string;
  accountId: string;
  paymentAccountId: string;
  notes: string;
}

function initial(accountId: string): Values {
  const date = todayISO();
  return {
    description: 'Empréstimo',
    amount: 0,
    installments: 12,
    installment: 0,
    total: 0,
    date,
    firstDueDate: addMonths(date, 1),
    accountId,
    paymentAccountId: '',
    notes: '',
  };
}

const pct = (v: number) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** "Empréstimo": the money borrowed enters the account; the installments become payables. */
export function LoanSheet({ open, defaultAccountId, onOpenChange }: { open: boolean; defaultAccountId?: string; onOpenChange: (open: boolean) => void }) {
  const accounts = useAccounts();
  const create = useCreateLoan();
  const list = (accounts.data ?? []).filter((a) => !a.archived && a.type !== 'investment');
  const [v, setV] = useState<Values>(() => initial(defaultAccountId ?? ''));
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>({});

  useEffect(() => {
    if (open) {
      setV(initial(defaultAccountId && list.some((a) => a.id === defaultAccountId) ? defaultAccountId : ((list.find((a) => a.type === 'checking') ?? list[0])?.id ?? '')));
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (patch: Partial<Values>) => setV((s) => ({ ...s, ...patch }));
  // Installment and total move together: total = installment × count.
  const setInstallment = (installment: number) => set({ installment, total: installment * v.installments });
  const setTotal = (total: number) => set({ total, installment: v.installments ? Math.round(total / v.installments) : 0 });
  const setCount = (n: number) => set({ installments: n, total: v.installment * n });
  const setDate = (date: string) => set({ date, firstDueDate: v.firstDueDate > date ? v.firstDueDate : addMonths(date, 1) });

  const summary = useMemo(
    () => (v.amount > 0 && v.installments > 0 && v.total >= v.amount ? loanSummary(v.amount, v.installments, v.total) : null),
    [v.amount, v.installments, v.total],
  );

  const submit = async () => {
    const payload: LoanInput = {
      description: v.description,
      amount: v.amount,
      total: v.total,
      installments: v.installments,
      date: v.date,
      firstDueDate: v.firstDueDate,
      accountId: v.accountId,
      paymentAccountId: v.paymentAccountId || null,
      notes: v.notes || null,
    };
    const parsed = loanInputSchema.safeParse(payload);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0]) as keyof Values] ??= issue.message;
      if (!v.accountId) next.accountId = 'Selecione a conta';
      if (next.total && !v.total) next.total = 'Informe a parcela ou o total a pagar';
      setErrors(next);
      return;
    }
    try {
      const res = await create.mutateAsync(payload);
      toast.success(`Empréstimo lançado: ${formatBRL(v.amount)} na conta e ${res.installments.length} parcela(s) a pagar`);
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiRequestError) setErrors(error.fieldErrors() as typeof errors);
      toastError(error);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Empréstimo"
      description="O valor entra na conta e as parcelas vão para Contas a pagar"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <WriteGate>
            <Button onClick={submit} loading={create.isPending} className="min-w-[110px]">
              Lançar empréstimo
            </Button>
          </WriteGate>
        </>
      }
    >
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
        <Field label="Valor recebido" error={errors.amount}>
          <MoneyInput size="lg" value={v.amount} onChange={(amount) => set({ amount })} data-autofocus aria-label="Valor recebido" />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Entra na conta" error={errors.accountId}>
            <Select value={v.accountId} onChange={(e) => set({ accountId: e.target.value })}>
              <option value="">Selecione</option>
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data do crédito" error={errors.date}>
            <DateInput value={v.date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-[96px_1fr_1fr] gap-3">
          <Field label="Parcelas" error={errors.installments}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={360}
              value={v.installments || ''}
              onChange={(e) => setCount(Math.max(0, Math.min(360, Number(e.target.value) || 0)))}
            />
          </Field>
          <Field label="Valor da parcela">
            <MoneyInput value={v.installment} onChange={setInstallment} aria-label="Valor da parcela" />
          </Field>
          <Field label="Total a pagar" error={errors.total}>
            <MoneyInput value={v.total} onChange={setTotal} aria-label="Total a pagar" />
          </Field>
        </div>

        {summary ? (
          <dl className="grid grid-cols-3 gap-3 rounded-lg bg-surface-muted px-4 py-3">
            <div>
              <dt className="text-xs text-muted">Juros</dt>
              <dd className="tabular text-label font-semibold text-fg">{formatBRL(summary.interest)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Taxa ao mês</dt>
              <dd className="tabular text-label font-semibold text-fg">{pct(summary.monthlyRate)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Taxa ao ano</dt>
              <dd className="tabular text-label font-semibold text-fg">{pct(summary.annualRate)}</dd>
            </div>
            <p className="col-span-3 text-xs text-muted">
              Você paga {pct(v.total / v.amount - 1)} a mais do que recebeu.
            </p>
          </dl>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <Field label="1º vencimento" error={errors.firstDueDate}>
            <DateInput value={v.firstDueDate} onChange={(e) => set({ firstDueDate: e.target.value })} />
          </Field>
          <Field label="Pagar parcelas pela conta">
            <Select value={v.paymentAccountId} onChange={(e) => set({ paymentAccountId: e.target.value })}>
              <option value="">A mesma conta</option>
              {list
                .filter((a) => a.id !== v.accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>

        <Field label="Descrição" error={errors.description}>
          <Input value={v.description} onChange={(e) => set({ description: e.target.value })} maxLength={100} placeholder="Ex.: Empréstimo pessoal Itaú" />
        </Field>
        <Field label="Observações">
          <Textarea value={v.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} />
        </Field>
      </form>
    </Sheet>
  );
}
