// PROTÓTIPO (dados fictícios) — popup único de pagamento ao clicar no 👎.
import { Banknote, FileText, Paperclip, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { formatBRL } from '@effinance/shared';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { MoneyInput } from '@/components/ui/money-input';
import { DateInput } from '@/components/ui/date-input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';

function Row({ late = false }: { late?: boolean }) {
  return (
    <div className="flex w-[640px] items-center gap-3 rounded-lg bg-surface px-3 py-3">
      <span className="grid size-9 place-items-center rounded-full bg-danger-soft text-danger ring-2 ring-brand-500/30">
        <ThumbsDown className="size-4" />
      </span>
      <span className="grid size-9 place-items-center rounded-lg bg-success-soft text-success">
        <Banknote className="size-4" />
      </span>
      <div className="flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          Empréstimo Mercantil <Badge tone="brand">1/47</Badge>
        </p>
        <p className="text-xs text-muted">Financeiro · Empréstimos{late ? ' · venceu há 3 dias' : ''}</p>
      </div>
      <span className="tabular text-title font-semibold text-danger">−{formatBRL(49189)}</span>
    </div>
  );
}

function Popup({ variant }: { variant: 'simple' | 'late' }) {
  const late = variant === 'late';
  const amount = late ? 52350 : 49189;
  return (
    <div className="ml-6 w-[400px] rounded-2xl border border-border bg-surface p-4 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-label font-semibold text-fg">Pagar Empréstimo Mercantil</p>
          <p className="text-xs text-muted">
            Vence 26/11/2026 · previsto {formatBRL(49189)}
            {late ? <span className="font-medium text-danger"> · atrasada</span> : null}
          </p>
        </div>
        <X className="size-4 text-muted" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="Valor pago">
          <MoneyInput value={amount} onChange={() => undefined} />
        </Field>
        <Field label="Pago em">
          <DateInput defaultValue={late ? '2026-11-29' : '2026-11-26'} />
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Conta">
          <Select defaultValue="nu">
            <option value="nu">Nubank</option>
          </Select>
        </Field>
      </div>

      {late ? (
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
          <div>
            <p className="text-label font-medium text-fg">Lançar como juros e multa</p>
            <p className="text-xs text-muted">{formatBRL(amount - 49189)} em lançamento separado</p>
          </div>
          <Switch defaultChecked />
        </div>
      ) : null}

      <div className="mt-3 border-t border-border pt-3">
        {late ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted px-3 py-2.5">
            <FileText className="size-5 text-brand-text" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-label font-medium text-fg">comprovante-pix.pdf</p>
              <p className="text-xs text-muted">Comprovantes\11-2026</p>
            </div>
            <button type="button" className="text-xs font-semibold text-muted hover:text-danger">Remover</button>
          </div>
        ) : (
          <button
            type="button"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-3 py-3 text-label font-medium text-muted hover:bg-bg-subtle"
          >
            <Paperclip className="size-4" /> Anexar comprovante
          </button>
        )}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost">Cancelar</Button>
        <Button>
          <ThumbsUp /> Pagar {formatBRL(amount)}
        </Button>
      </div>
    </div>
  );
}

export default function ProtoPagar() {
  return (
    <div className="flex flex-col gap-12 bg-bg p-10">
      <div id="p1" className="flex w-fit flex-col gap-2">
        <Row />
        <Popup variant="simple" />
      </div>
      <div id="p2" className="flex w-fit flex-col gap-2">
        <Row late />
        <Popup variant="late" />
      </div>
    </div>
  );
}
