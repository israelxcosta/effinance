// PROTÓTIPO v2 (dados fictícios): fluxo de caixa divergente, cards Receitas/Despesas e Resumo do período.
import { useState, type ReactNode } from 'react';
import { ArrowLeftRight, ArrowRight, Info, TrendingUp, TriangleAlert } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBRL } from '@effinance/shared';
import { Card, CardHeader } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { moneyAxisFormatter } from '@/components/charts/chart-utils';
import { cn } from '@/lib/utils';

/*
 * Chart tokens proposed for index.css (state = color, direction = position):
 *   realizado (recebido/pago) · previsto (a receber/a pagar, listrado) · em atraso (status, sempre com ícone).
 */
const TOKENS = `
.flow {
  --flow-real: #2a4c9f;
  --flow-prev-line: #7d98d8;
  --flow-prev-bg: #eef2fb;
  --flow-late: #e5484d;
  --flow-band: var(--app-bg-subtle);
}
[data-theme='dark'] .flow {
  --flow-real: #9e9d97;
  --flow-prev-line: #9e9d97;
  --flow-prev-bg: #353535;
  --flow-late: #e5484d;
  --flow-band: var(--app-surface-muted);
}
`;

type Part = 'recebido' | 'aReceber' | 'pago' | 'atraso' | 'aPagar';
interface Month {
  key: string;
  label: string;
  name: string;
  projected: boolean;
  recebido: number;
  aReceber: number;
  pago: number;
  atraso: number;
  aPagar: number;
  resgates: number;
  aplicacoes: number;
}

const MONTHS: Month[] = [
  { key: '2026-09', label: 'Set', name: 'Setembro', projected: false, recebido: 0, aReceber: 0, pago: 0, atraso: 0, aPagar: 0, resgates: 0, aplicacoes: 0 },
  { key: '2026-10', label: 'Out', name: 'Outubro', projected: false, recebido: 0, aReceber: 0, pago: 232400, atraso: 0, aPagar: 0, resgates: 0, aplicacoes: 0 },
  { key: '2026-11', label: 'Nov', name: 'Novembro', projected: false, recebido: 641453, aReceber: 0, pago: 607246, atraso: 411371, aPagar: 0, resgates: 400000, aplicacoes: 50000 },
  { key: '2026-12', label: 'Dez', name: 'Dezembro', projected: true, recebido: 0, aReceber: 640000, pago: 95000, atraso: 0, aPagar: 380000, resgates: 0, aplicacoes: 0 },
  { key: '2027-01', label: 'Jan', name: 'Janeiro de 2027', projected: true, recebido: 0, aReceber: 640000, pago: 0, atraso: 0, aPagar: 690000, resgates: 0, aplicacoes: 0 },
  { key: '2027-02', label: 'Fev', name: 'Fevereiro de 2027', projected: true, recebido: 0, aReceber: 640000, pago: 0, atraso: 0, aPagar: 690000, resgates: 0, aplicacoes: 0 },
];
const CURRENT = 2;

// Stack order, from the zero line outwards. Expenses are negative so they grow downwards.
const INCOME: Part[] = ['recebido', 'aReceber'];
const EXPENSE: Part[] = ['pago', 'atraso', 'aPagar'];
const FILL: Record<Part, string> = {
  recebido: 'var(--flow-real)',
  aReceber: 'url(#flow-prev)',
  pago: 'var(--flow-real)',
  atraso: 'var(--flow-late)',
  aPagar: 'url(#flow-prev)',
};

const income = (m: Month) => m.recebido + m.aReceber;
const expense = (m: Month) => m.pago + m.atraso + m.aPagar;
const money = (v: number) => (v === 0 ? '—' : formatBRL(v));
const signed = (v: number) => (v === 0 ? '—' : `${v > 0 ? '+' : '−'}${formatBRL(Math.abs(v))}`);

/* ---------------------------------------------------------------- marks */

/** Column segment: 2px surface gap towards the zero line, 4px round corners only on the outer data end. */
function segmentShape(part: Part) {
  const stack = INCOME.includes(part) ? INCOME : EXPENSE;
  const up = stack === INCOME;
  return function Segment(props: unknown) {
    const { x, y, width, height, payload } = props as { x: number; y: number; width: number; height: number; payload: Month };
    if (!payload[part]) return <g />;
    const idx = stack.indexOf(part);
    const outer = stack.slice(idx + 1).every((p) => !payload[p]);
    let top = Math.min(y, y + height);
    let bottom = Math.max(y, y + height);
    // 2px surface gap on the inner side: between segments, and off the zero line (so in/out never fuse).
    const gap = 2;
    if (up) bottom -= gap;
    else top += gap;
    const h = bottom - top;
    if (h <= 0) return <g />;
    const r = outer ? Math.min(4, h) : 0;
    const w = width;
    const d = up
      ? `M${x},${bottom} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${bottom} Z`
      : `M${x},${top} V${bottom - r} Q${x},${bottom} ${x + r},${bottom} H${x + w - r} Q${x + w},${bottom} ${x + w},${bottom - r} V${top} Z`;
    return <path d={d} fill={FILL[part]} />;
  };
}

function Swatch({ part, className }: { part: Part; className?: string }) {
  const prev = part === 'aReceber' || part === 'aPagar';
  return (
    <span
      aria-hidden
      className={cn('size-2.5 shrink-0 rounded-xs', className)}
      style={{
        background: prev
          ? 'repeating-linear-gradient(135deg, var(--flow-prev-line) 0 1.5px, var(--flow-prev-bg) 1.5px 3.5px)'
          : FILL[part],
      }}
    />
  );
}

/* ---------------------------------------------------------- 1. Fluxo */

function ReadoutRow({ part, label, value, late }: { part: Part; label: string; value: number; late?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <Swatch part={part} />
      <span className="flex min-w-0 flex-1 items-center gap-1 text-muted">
        {label}
        {late && value ? <TriangleAlert className="size-3.5 text-danger" aria-label="atenção" /> : null}
      </span>
      <span className={cn('tabular', value ? 'font-medium text-fg' : 'text-subtle', late && value && 'font-semibold text-danger')}>{money(value)}</span>
    </div>
  );
}

function Readout({ m }: { m: Month }) {
  const net = income(m) - expense(m);
  const moves = m.resgates - m.aplicacoes;
  return (
    <div className="flex flex-col" aria-live="polite">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-title font-semibold text-fg">{m.name}</p>
        {m.projected ? <span className="text-xs text-subtle">previsto</span> : null}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between text-xs">
        <span className="text-muted">Saldo</span>
        <span className={cn('tabular text-label font-semibold', net < 0 ? 'text-danger' : net > 0 ? 'text-success' : 'text-subtle')}>{signed(net)}</span>
      </div>

      <div className="mt-4 flex items-baseline justify-between text-label font-semibold text-fg">
        <span>Receitas</span>
        <span className="tabular">{money(income(m))}</span>
      </div>
      <div className="mt-1.5 flex flex-col gap-1">
        <ReadoutRow part="recebido" label="Recebido" value={m.recebido} />
        <ReadoutRow part="aReceber" label="A receber" value={m.aReceber} />
      </div>

      <div className="mt-4 flex items-baseline justify-between text-label font-semibold text-fg">
        <span>Despesas</span>
        <span className="tabular">{money(expense(m))}</span>
      </div>
      <div className="mt-1.5 flex flex-col gap-1">
        <ReadoutRow part="pago" label="Pago" value={m.pago} />
        <ReadoutRow part="atraso" label="Em atraso" value={m.atraso} late />
        <ReadoutRow part="aPagar" label="A pagar no prazo" value={m.aPagar} />
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <div className="flex items-baseline justify-between text-label font-semibold text-fg">
          <span className="flex items-center gap-1.5">
            <ArrowLeftRight className="size-3.5 text-muted" aria-hidden />
            Entre contas
          </span>
          <span className={cn('tabular', !moves && 'font-normal text-subtle')}>{signed(moves)}</span>
        </div>
        <div className="mt-1.5 flex flex-col gap-1 pl-5 text-xs">
          <div className="flex justify-between">
            <span className="text-muted">Resgates</span>
            <span className={cn('tabular', m.resgates ? 'font-medium text-fg' : 'text-subtle')}>{signed(m.resgates)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Aplicações</span>
            <span className={cn('tabular', m.aplicacoes ? 'font-medium text-fg' : 'text-subtle')}>{signed(-m.aplicacoes)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const signedAxis = (v: number) => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${moneyAxisFormatter(Math.abs(v))}`);

function Cashflow() {
  const [mode, setMode] = useState<'D' | 'S' | 'M' | 'A'>('M');
  const [hover, setHover] = useState(CURRENT);
  const data = MONTHS.map((m) => ({ ...m, pago: -m.pago, atraso: -m.atraso, aPagar: -m.aPagar, src: m }));
  const active = MONTHS[hover]!;
  return (
    <Card className="flow w-[680px] p-5">
      <CardHeader
        title="Fluxo de caixa"
        action={
          <SegmentedControl
            size="sm"
            ariaLabel="Período do gráfico"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'D', label: 'D' },
              { value: 'S', label: 'S' },
              { value: 'M', label: 'M' },
              { value: 'A', label: 'A' },
            ]}
          />
        }
      />
      <div className="mt-4 grid grid-cols-[1fr_224px] gap-6">
        <div className="h-[316px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              stackOffset="sign"
              barCategoryGap="34%"
              margin={{ left: -4, right: 0, top: 6, bottom: 0 }}
              onMouseMove={(s) => {
                const i = Number((s as { activeTooltipIndex?: number | string }).activeTooltipIndex);
                if (Number.isInteger(i) && i >= 0) setHover(i);
              }}
              onMouseLeave={() => setHover(CURRENT)}
            >
              <defs>
                <pattern id="flow-prev" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
                  <rect width="5" height="5" fill="var(--flow-prev-bg)" />
                  <rect width="1.6" height="5" fill="var(--flow-prev-line)" />
                </pattern>
              </defs>
              <ReferenceArea x1={active.label} x2={active.label} fill="var(--flow-band)" fillOpacity={1} radius={10} ifOverflow="extendDomain" />
              <CartesianGrid vertical={false} stroke="var(--app-chart-grid)" horizontalValues={[-1000000, -500000, 500000]} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                interval={0}
                tick={(props) => {
                  const { x, y, payload } = props as unknown as { x: number; y: number; payload: { value: string; index: number } };
                  const m = MONTHS[payload.index]!;
                  const on = payload.index === hover;
                  return (
                    <text
                      x={x}
                      y={Number(y) + 10}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={on || payload.index === CURRENT ? 600 : 400}
                      fill={on ? 'var(--app-fg)' : m.projected ? 'var(--app-subtle)' : 'var(--app-muted)'}
                    >
                      {payload.value}
                    </text>
                  );
                }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={44}
                tick={{ fill: 'var(--app-subtle)', fontSize: 11 }}
                tickFormatter={signedAxis}
                domain={[-1100000, 700000]}
                ticks={[-1000000, -500000, 0, 500000]}
              />
              <ReferenceLine y={0} stroke="var(--app-border-strong)" />
              <Tooltip content={() => null} cursor={false} isAnimationActive={false} />
              {[...INCOME, ...EXPENSE].map((p) => (
                <Bar key={p} dataKey={p} stackId="flow" maxBarSize={24} isAnimationActive={false} shape={segmentShape(p)} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="border-l border-border pl-6">
          <Readout m={active} />
        </div>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------- 2. KPIs */

type Split = { part: Part; value: number }[];

/**
 * KpiCard with two proposed slots: `aside` (right of the label) and `split` — the footer's top edge
 * becomes a 4px segmented strip (2px gaps), so the split costs no extra height.
 */
function Kpi({
  label,
  value,
  aside,
  split,
  children,
  danger,
}: {
  label: string;
  value: string;
  aside?: ReactNode;
  split?: Split;
  children: ReactNode;
  danger?: boolean;
}) {
  const shown = (split ?? []).filter((p) => p.value > 0);
  const total = shown.reduce((a, p) => a + p.value, 0);
  return (
    <div className={cn('group flex flex-col overflow-hidden rounded-xl border shadow-xs', danger ? 'border-danger bg-danger' : 'border-border bg-surface')}>
      <div className="flex-1 p-4">
        <div className={cn('flex items-center justify-between gap-2 text-label font-medium', danger ? 'text-on-semantic/90' : 'text-muted')}>
          <span className="flex items-center gap-1.5">
            {label}
            <Info className={cn('size-3.5', danger ? 'text-on-semantic/75' : 'text-subtle')} aria-hidden />
          </span>
          {aside}
        </div>
        <div className={cn('mt-2 text-right text-display font-semibold tracking-tight', danger ? 'text-on-semantic' : 'text-fg')}>{value}</div>
      </div>
      {split ? (
        <div className="flex h-1 gap-0.5 bg-surface" aria-hidden>
          {shown.map((p) => (
            <span key={p.part} className="flex h-full" style={{ flexGrow: p.value / total, flexBasis: 0 }}>
              <SwatchFill part={p.part} />
            </span>
          ))}
        </div>
      ) : (
        <div className={cn('h-px', danger ? 'bg-on-semantic/15' : 'bg-border')} />
      )}
      <div
        className={cn(
          'flex items-center justify-between gap-3 px-4 py-2.5 text-xs',
          danger ? 'bg-black/10 text-on-semantic/90' : 'bg-surface-muted text-muted',
        )}
      >
        <div className="flex min-w-0 flex-1 gap-5">{children}</div>
        <ArrowRight className={cn('size-3.5 shrink-0', danger ? 'text-on-semantic/80' : 'text-subtle')} aria-hidden />
      </div>
    </div>
  );
}

function SwatchFill({ part }: { part: Part }) {
  const prev = part === 'aReceber' || part === 'aPagar';
  return (
    <span
      className="h-full w-full"
      style={{
        background: prev ? 'repeating-linear-gradient(135deg, var(--flow-prev-line) 0 1.5px, var(--flow-prev-bg) 1.5px 3.5px)' : FILL[part],
      }}
    />
  );
}

/** Footer figure: swatch + label over the amount. */
function Figure({ part, label, value, late, onDanger }: { part?: Part; label: string; value: number | string; late?: boolean; onDanger?: boolean }) {
  const on = typeof value === 'string' || value > 0;
  return (
    <div className="min-w-0 whitespace-nowrap">
      <div className={cn('flex items-center gap-1.5', onDanger ? 'text-on-semantic/85' : 'text-muted')}>
        {part ? <Swatch part={part} className="size-2" /> : null}
        {label}
        {late && on ? <TriangleAlert className="size-3 text-danger" aria-label="atenção" /> : null}
      </div>
      <div
        className={cn(
          'tabular mt-0.5 text-label',
          onDanger ? 'font-semibold text-on-semantic' : on ? 'font-semibold text-fg' : 'text-subtle',
          late && on && 'text-danger',
        )}
      >
        {typeof value === 'string' ? value : money(value)}
      </div>
    </div>
  );
}

function Kpis() {
  const nov = MONTHS[CURRENT]!;
  const overdueAll = 467101;
  return (
    <div className="flow grid w-[1316px] grid-cols-4 gap-4">
      <Kpi
        label="Receitas"
        value={formatBRL(income(nov))}
        split={[
          { part: 'recebido', value: nov.recebido },
          { part: 'aReceber', value: nov.aReceber },
        ]}
      >
        <Figure part="recebido" label="Recebido" value={nov.recebido} />
        <Figure part="aReceber" label="A receber" value={nov.aReceber} />
      </Kpi>
      <Kpi
        label="Despesas"
        value={formatBRL(expense(nov))}
        aside={
          <span className="flex items-center gap-1 text-xs font-semibold text-danger" title="vs outubro">
            <TrendingUp className="size-3.5" aria-hidden />
            338%
          </span>
        }
        split={[
          { part: 'pago', value: nov.pago },
          { part: 'atraso', value: nov.atraso },
          { part: 'aPagar', value: nov.aPagar },
        ]}
      >
        <Figure part="pago" label="Pago" value={nov.pago} />
        <Figure part="atraso" label="Em atraso" value={nov.atraso} late />
        <Figure part="aPagar" label="A pagar" value={nov.aPagar} />
      </Kpi>
      <Kpi danger label="Contas atrasadas" value={formatBRL(overdueAll)} aside={<span className="text-xs font-semibold text-on-semantic">12 contas</span>}>
        <Figure onDanger label="Deste mês" value={formatBRL(nov.atraso)} />
        <Figure onDanger label="Meses anteriores" value={formatBRL(overdueAll - nov.atraso)} />
      </Kpi>
      <Kpi label="Patrimônio" value={`−${formatBRL(452735)}`}>
        <Figure label="Investido" value={formatBRL(1250000)} />
      </Kpi>
    </div>
  );
}

/* ---------------------------------------------------------- 3. Resumo */

function LedgerRow({ part, label, value, late, sub }: { part?: Part; label: ReactNode; value: string; late?: boolean; sub?: ReactNode }) {
  const empty = value === '—';
  return (
    <div className="flex items-center gap-2.5 py-2">
      {part ? <Swatch part={part} /> : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-sm text-fg">
          {label}
          {late && !empty ? <TriangleAlert className="size-3.5 text-danger" aria-label="atenção" /> : null}
        </div>
        {sub ? <div className="mt-0.5 text-xs text-muted">{sub}</div> : null}
      </div>
      <span className={cn('tabular text-sm', empty ? 'text-subtle' : 'font-semibold text-fg', late && !empty && 'text-danger')}>{value}</span>
    </div>
  );
}

function Column({ title, total, icon, minor, children, foot }: { title: string; total: string; icon?: ReactNode; minor?: boolean; children: ReactNode; foot: ReactNode }) {
  return (
    <section className="flex flex-col px-6 first:pl-0 last:pr-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-1.5 text-label font-medium text-muted">
          {icon}
          {title}
        </h3>
        {/* Transfers are not income or expense: their net total stays one step below the two totals. */}
        <p className={cn('font-semibold tracking-tight text-fg', minor ? 'text-lg' : 'text-display')}>{total}</p>
      </div>
      <div className="mt-3 flex flex-col divide-y divide-border">{children}</div>
      <div className="mt-auto border-t border-border pt-3">{foot}</div>
    </section>
  );
}

function Route({ from, to }: { from: string; to: string }) {
  return (
    <span className="flex items-center gap-1">
      {from}
      <ArrowRight className="size-3 text-subtle" aria-label="para" />
      {to}
    </span>
  );
}

function Summary() {
  const nov = MONTHS[CURRENT]!;
  const net = income(nov) - expense(nov);
  return (
    <Card className="flow w-[1316px] p-5">
      <CardHeader title="Resumo do período" subtitle="Novembro de 2026" />
      <div className="mt-5 grid grid-cols-3 divide-x divide-border">
        <Column
          title="Total de receitas"
          total={formatBRL(income(nov))}
          foot={
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-muted">Saldo do mês</span>
              <span className={cn('tabular font-semibold', net < 0 ? 'text-danger' : 'text-success')}>{signed(net)}</span>
            </div>
          }
        >
          <LedgerRow part="recebido" label="Recebido" value={money(nov.recebido)} />
          <LedgerRow part="aReceber" label="A receber" value={money(nov.aReceber)} />
        </Column>
        <Column
          title="Total de despesas"
          total={formatBRL(expense(nov))}
          foot={
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-muted">Média mensal (6 meses)</span>
              <span className="tabular font-semibold text-fg">{formatBRL(503310)}</span>
            </div>
          }
        >
          <LedgerRow part="pago" label="Pago" value={money(nov.pago)} />
          <LedgerRow part="atraso" label="Em atraso" value={money(nov.atraso)} late />
          <LedgerRow part="aPagar" label="A pagar no prazo" value={money(nov.aPagar)} />
        </Column>
        <Column
          title="Movimentações entre contas"
          icon={<ArrowLeftRight className="size-3.5" aria-hidden />}
          minor
          total={signed(nov.resgates - nov.aplicacoes)}
          foot={
            <p className="text-sm text-muted">
              Você gastou <span className="tabular font-semibold text-fg">{formatBRL(-net)}</span> a mais do que recebeu e cobriu com{' '}
              <span className="tabular font-semibold text-fg">{formatBRL(nov.resgates - nov.aplicacoes)}</span> líquidos de resgates.
            </p>
          }
        >
          <LedgerRow label="Resgates" sub={<Route from="BTG Pactual" to="Nubank" />} value={signed(nov.resgates)} />
          <LedgerRow label="Aplicações" sub={<Route from="Nubank" to="Tesouro Selic 2029" />} value={signed(-nov.aplicacoes)} />
        </Column>
      </div>
    </Card>
  );
}

export default function ProtoFluxoV2() {
  return (
    <div className="flex flex-col gap-12 bg-bg p-10">
      <style>{TOKENS}</style>
      <div id="p1" className="w-fit">
        <Cashflow />
      </div>
      <div id="p2" className="w-fit">
        <Kpis />
      </div>
      <div id="p3" className="w-fit">
        <Summary />
      </div>
    </div>
  );
}
