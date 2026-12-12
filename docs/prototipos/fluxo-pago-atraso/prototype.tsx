// PROTÓTIPO (dados fictícios) — barras com pago/a pagar/atraso e "Movimentações entre contas".
import { ArrowDownLeft, ArrowUpRight, Repeat } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { formatBRL } from '@effinance/shared';
import { Card, CardHeader } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatPill } from '@/components/ui/misc';
import { KpiCard } from '@/components/ui/kpi-card';
import { axisProps, CHART_COLORS, moneyAxisFormatter, StripeDefs } from '@/components/charts/chart-utils';

const data = [
  { label: 'Set', recebido: 0, aReceber: 0, pago: 0, aPagar: 0, atraso: 0 },
  { label: 'Out', recebido: 0, aReceber: 0, pago: 232400, aPagar: 0, atraso: 0 },
  { label: 'Nov', recebido: 641453, aReceber: 0, pago: 607246, aPagar: 0, atraso: 411371, current: true },
  { label: 'Dez', recebido: 0, aReceber: 640000, pago: 95000, aPagar: 380000, atraso: 0 },
  { label: 'Jan', recebido: 0, aReceber: 640000, pago: 0, aPagar: 690000, atraso: 0 },
  { label: 'Fev', recebido: 0, aReceber: 640000, pago: 0, aPagar: 690000, atraso: 0 },
];

function Legend({ color, label, kind }: { color: string; label: string; kind: 'solid' | 'striped' }) {
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
      <span
        className="size-2.5 rounded-sm"
        style={{
          background: kind === 'solid' ? color : `repeating-linear-gradient(45deg, ${color} 0 2px, color-mix(in oklab, ${color} 45%, transparent) 2px 4px)`,
        }}
      />
      {label}
    </span>
  );
}

function TooltipBox() {
  const row = (color: string, label: string, value: number, strong = false, striped = false) => (
    <div className="flex items-center justify-between gap-6">
      <span className="flex items-center gap-1.5 text-muted">
        <span
          className="size-2 rounded-sm"
          style={{ background: striped ? `repeating-linear-gradient(45deg, ${color} 0 2px, transparent 2px 4px)` : color }}
        />
        {label}
      </span>
      <span className={strong ? 'tabular font-semibold text-fg' : 'tabular text-fg'}>{formatBRL(value)}</span>
    </div>
  );
  return (
    <div className="absolute left-[408px] top-[96px] w-[250px] rounded-lg border border-border bg-surface px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-fg">Novembro</p>
      <div className="flex items-center justify-between font-semibold text-fg">
        <span>Receita</span>
        <span className="tabular">{formatBRL(641453)}</span>
      </div>
      <div className="mt-1 flex flex-col gap-0.5 pl-2">{row(CHART_COLORS.incomeStrong, 'Recebido', 641453)}</div>
      <div className="mt-2 flex items-center justify-between font-semibold text-fg">
        <span>Despesa</span>
        <span className="tabular">{formatBRL(1018617)}</span>
      </div>
      <div className="mt-1 flex flex-col gap-0.5 pl-2">
        {row(CHART_COLORS.expense, 'Pago', 607246)}
        {row(CHART_COLORS.danger, 'Em atraso', 411371)}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border pt-1.5 text-muted">
        <span>Resgates (entre contas)</span>
        <span className="tabular font-medium text-fg">+{formatBRL(400000)}</span>
      </div>
    </div>
  );
}

function Cashflow() {
  return (
    <Card className="relative w-[760px] p-5">
      <CardHeader
        title="Fluxo de caixa"
        subtitle="Receita vs Despesa · meses anteriores e próximos"
        action={
          <SegmentedControl
            size="sm"
            ariaLabel="Período"
            value="M"
            onChange={() => undefined}
            options={[
              { value: 'D', label: 'D' },
              { value: 'S', label: 'S' },
              { value: 'M', label: 'M' },
              { value: 'A', label: 'A' },
            ]}
          />
        }
      />
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        <Legend color={CHART_COLORS.incomeStrong} label="Recebido" kind="solid" />
        <Legend color={CHART_COLORS.income} label="A receber" kind="striped" />
        <Legend color={CHART_COLORS.expense} label="Pago" kind="solid" />
        <Legend color={CHART_COLORS.expense} label="A pagar" kind="striped" />
        <Legend color={CHART_COLORS.danger} label="Em atraso" kind="solid" />
      </div>
      <div className="mt-2 h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={6} margin={{ left: -8, right: 4, top: 8 }}>
            <StripeDefs />
            <CartesianGrid vertical={false} stroke="var(--app-chart-grid)" strokeDasharray="4 4" />
            <XAxis
              dataKey="label"
              {...axisProps}
              tick={(props) => {
                const { x, y, payload } = props as unknown as { x: number; y: number; payload: { value: string } };
                const cur = payload.value === 'Nov';
                return (
                  <text x={x} y={Number(y) + 12} textAnchor="middle" fontSize={12} fontWeight={cur ? 700 : 400} fill={cur ? 'var(--app-fg)' : 'var(--app-muted)'}>
                    {payload.value}
                  </text>
                );
              }}
            />
            <YAxis {...axisProps} tickFormatter={moneyAxisFormatter} width={52} domain={[0, 1500000]} ticks={[0, 500000, 1000000, 1500000]} />
            <Bar dataKey="recebido" stackId="r" fill={CHART_COLORS.incomeStrong} maxBarSize={30} stroke="var(--app-surface)" strokeWidth={1} />
            <Bar dataKey="aReceber" stackId="r" fill="url(#stripe-income)" radius={[8, 8, 0, 0]} maxBarSize={30} stroke="var(--app-surface)" strokeWidth={1} />
            <Bar dataKey="pago" stackId="d" fill={CHART_COLORS.expense} maxBarSize={30} stroke="var(--app-surface)" strokeWidth={1} />
            <Bar dataKey="atraso" stackId="d" fill={CHART_COLORS.danger} maxBarSize={30} stroke="var(--app-surface)" strokeWidth={1} />
            <Bar dataKey="aPagar" stackId="d" fill="url(#stripe-expense)" radius={[8, 8, 0, 0]} maxBarSize={30} stroke="var(--app-surface)" strokeWidth={1} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TooltipBox />
    </Card>
  );
}

function SplitBar({ parts }: { parts: { value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-bg-subtle">
      {parts.map((p, i) => (
        <span key={i} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
      ))}
    </div>
  );
}

function Kpis() {
  return (
    <div className="grid w-[760px] grid-cols-2 gap-4">
      <KpiCard
        label="Receitas"
        value={formatBRL(641453)}
        footerContent={
          <span className="flex w-[300px] flex-col gap-1.5">
            <SplitBar parts={[{ value: 641453, color: CHART_COLORS.incomeStrong }]} />
            <span>
              Recebido <b className="text-fg">{formatBRL(641453)}</b> · a receber {formatBRL(0)}
            </span>
          </span>
        }
      />
      <KpiCard
        label="Despesas"
        value={formatBRL(1018617)}
        footerContent={
          <span className="flex w-[300px] flex-col gap-1.5">
            <SplitBar
              parts={[
                { value: 607246, color: CHART_COLORS.expense },
                { value: 411371, color: CHART_COLORS.danger },
              ]}
            />
            <span>
              Pago <b className="text-fg">{formatBRL(607246)}</b> · <span className="font-semibold text-danger">em atraso {formatBRL(411371)}</span>
            </span>
          </span>
        }
      />
    </div>
  );
}

function MoveRow({ icon, label, detail, value, positive }: { icon: React.ReactNode; label: string; detail: string; value: number; positive: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary-soft-fg">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-label font-medium text-fg">{label}</span>
        <span className="block text-xs text-muted">{detail}</span>
      </span>
      <span className={positive ? 'tabular font-semibold text-success' : 'tabular font-semibold text-fg'}>
        {positive ? '+' : '−'}
        {formatBRL(value)}
      </span>
    </div>
  );
}

function Summary() {
  return (
    <Card className="w-[1180px] p-5">
      <CardHeader title="Resumo do período" subtitle="Novembro de 2026" />
      <div className="mt-4 grid grid-cols-[1fr_1fr_1fr] gap-4">
        <div className="flex flex-col rounded-xl border border-border p-5">
          <div className="flex items-center justify-between">
            <p className="text-label font-medium text-muted">Total de receitas</p>
            <p className="tabular text-display font-semibold tracking-tight">{formatBRL(641453)}</p>
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <StatPill label="Recebido 👍" value={formatBRL(641453)} tone="success" />
            <StatPill label="A receber 👎" value={formatBRL(0)} tone="danger" />
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-border px-3 pt-3 text-label">
            <span className="text-muted">Saldo (receitas − despesas)</span>
            <span className="tabular font-semibold text-danger">−{formatBRL(377164)}</span>
          </div>
        </div>
        <div className="flex flex-col rounded-xl border border-border p-5">
          <div className="flex items-center justify-between">
            <p className="text-label font-medium text-muted">Total de despesas</p>
            <p className="tabular text-display font-semibold tracking-tight">{formatBRL(1018617)}</p>
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <StatPill label="Pago 👍" value={formatBRL(607246)} tone="success" />
            <StatPill label="A pagar no prazo 👎" value={formatBRL(0)} tone="warning" />
            <StatPill label="Em atraso ⚠️" value={formatBRL(411371)} tone="danger" />
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-border px-3 pt-3 text-label">
            <span className="text-muted">Média mensal (6 meses)</span>
            <span className="tabular font-semibold text-brand-text">{formatBRL(503310)}</span>
          </div>
        </div>
        <div className="flex flex-col rounded-xl border border-border p-5">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-label font-medium text-muted">
              <Repeat className="size-4" /> Movimentações entre contas
            </p>
          </div>
          <p className="mt-1 text-xs text-muted">Dinheiro seu mudando de lugar: não é receita nem despesa.</p>
          <div className="mt-4 flex flex-col gap-3.5">
            <MoveRow icon={<ArrowDownLeft className="size-4" />} label="Resgates de aplicações" detail="BTG Pactual → Nubank · 2 resgates" value={400000} positive />
            <MoveRow icon={<ArrowUpRight className="size-4" />} label="Aplicações" detail="Nubank → Tesouro Selic 2029" value={50000} positive={false} />
          </div>
          <div className="mt-auto rounded-lg bg-warning-soft px-3 py-2.5 text-xs text-fg">
            Você gastou <b>{formatBRL(377164)}</b> a mais do que recebeu e cobriu com <b>{formatBRL(350000)}</b> líquidos da reserva.
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function ProtoFluxo() {
  return (
    <div className="flex flex-col gap-12 bg-bg p-10">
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
