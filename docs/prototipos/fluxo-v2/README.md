# Protótipo v2: fluxo de caixa, cards Receitas/Despesas e Resumo do período (aguardando aprovação)

Dados fictícios (novembro do usuário). Substitui a v1 (`../fluxo-pago-atraso/`), reprovada. Nada das
telas reais foi alterado; `prototype.tsx` é o código da prévia (Recharts + componentes de `components/ui`).

- `1-fluxo-de-caixa.png` / `1-fluxo-de-caixa-escuro.png`: mês atual (novembro) em hover.
- `2-cards.png`: linha de 4 KPIs (Receitas e Despesas redesenhados; Contas atrasadas e Patrimônio só
  ganham o mesmo rodapé de figuras para alinhar).
- `3-resumo.png`: Resumo do período (Metas vai para outra linha).

## Decisões

**Regra única de cor nas 3 peças: a cor indica o estado e a posição indica a direção.**
Realizado (recebido/pago) = azul-marinho sólido; previsto (a receber/a pagar) = listrado azul claro;
em atraso = vermelho, sempre com ícone ⚠ e rótulo. O vermelho fica **reservado** para atraso.
Por isso a despesa deixou de ser rosa: na v1, rosa (pago), rosa listrado (a pagar) e vermelho (atraso)
eram da mesma família e brigavam.

1. **Fluxo de caixa: colunas divergentes.** Receitas sobem do zero e despesas descem, com uma coluna
   por mês (24px) e não mais um par de barras. Eixo com sinal (+5k / 0 / −5k / −10k), grade sólida
   fina, 2px de respiro entre segmentos e no zero, ponta de 4px arredondada só na extremidade.
   A empilhagem sai do zero em ordem temporal: pago → em atraso → a pagar no prazo.
   **Sem tooltip flutuante:** a legenda é o painel à direita, que mostra os valores do mês
   apontado (padrão: mês atual; meses futuros aparecem como "previsto"). Nada cobre as barras e o
   layout não pula (linhas zeradas viram "—"). O mês apontado ganha uma faixa `bg-subtle` atrás e o
   rótulo em negrito. "Entre contas" (resgates/aplicações) fica no painel, fora das barras.
2. **Cards KPI.** O total continua à direita. O rodapé, que nos 4 cards traz o detalhe do card,
   passa a ter figuras (rótulo com amostra de cor + valor). A divisão vira uma faixa de 4px na borda
   superior do rodapé, sem altura extra, e os 4 cards ficam alinhados. A variação % sobe para a linha
   do rótulo. Contas atrasadas ganha "Deste mês R$ 4.113,71 / Meses anteriores R$ 557,30" e "12 contas"
   no topo: explica por que o número vermelho difere do "em atraso" do card Despesas.
3. **Resumo do período: um card, 3 colunas separadas por linhas finas** (sem card dentro de card, sem
   pílulas coloridas, sem emoji). Linhas com amostra de cor iguais às do gráfico, valores neutros
   (vermelho só em atraso e no saldo negativo), zero = "—". Movimentações entre contas tem o total
   um degrau abaixo (`text-lg`): não é receita nem despesa. A leitura do mês fica no rodapé da coluna.

## Paleta (validador `dataviz/scripts/validate_palette.js`)

| Papel | Claro | Escuro (surface `#2B2B2B`) |
| --- | --- | --- |
| Realizado (recebido/pago) | `#2A4C9F` (brand-600) | `#9E9D97` |
| Previsto: listras / fundo | `#7D98D8` / `#EEF2FB` | `#9E9D97` / `#353535` |
| Em atraso (status, + ícone) | `#E5484D` (= `chart-negative`) | `#E5484D` |
| Faixa do hover | `bg-subtle` | `surface-muted` |

- Claro `"#2A4C9F,#E5484D" --mode light`: **todas PASS** (faixa de L, croma ≥ 0,10, CVD ΔE 19,5,
  visão normal ΔE 34,3, contraste ≥ 3:1).
- Listrado vs sólido `"#7D98D8,#2A4C9F" --ordinal`: **todas PASS** (L monotônico, ΔL ≥ 0,06,
  2,86:1 no branco, um só matiz).
- Escuro `"#9E9D97,#E5484D" --mode dark --surface "#2B2B2B"`: PASS em faixa de L, CVD (ΔE 9,9),
  visão normal (ΔE 20,4) e contraste. **FAIL só no croma do cinza**, que é intencional: o modo escuro
  é neutro, sem o azul da marca (decisão do usuário em `docs/historico.md`). A identidade fica com a
  posição, a textura e o painel com rótulos. Cinzas testados e descartados: `#B5B4AE`/`#CAC9C3`
  (fora da faixa de L), `#9C9B95` com `#F27A7D` (CVD 4,3).

Tokens propostos para `index.css` (a prévia os define localmente na classe `.flow`): `--app-chart-real`,
`--app-chart-prev-line`, `--app-chart-prev-bg` e `--app-chart-late` (= `chart-negative`).

## O que mudou em relação à v1

| v1 | v2 |
| --- | --- |
| Tooltip flutuante cobrindo Dez–Jan | Painel lateral fixo (legenda + detalhe), nada sobre as barras |
| 5 cores; rosa/rosa listrado/vermelho parecidos | 2 cores + textura; vermelho só para atraso |
| Par de barras de 30px por mês, grade tracejada | 1 coluna divergente de 24px, grade sólida, respiro de 2px |
| Barra do card não chegava à borda; texto vermelho solto | Faixa na borda do rodapé; figuras alinhadas nos 4 cards |
| Card dentro de card, pílulas verde/amarelo/vermelho com emoji, caixa amarela, texto de ajuda | Colunas com linhas finas, valores neutros, sem emoji nem texto de ajuda |
| "A receber R$ 0,00" em vermelho | "—" em tom sutil |

## Para a implementação

- `KpiCard`: slots `aside` (ao lado do rótulo) e `split` (faixa) + rodapé de largura total.
- `CashflowCard`: `stackOffset="sign"`, `shape` próprio (respiro e ponta), painel ligado a
  `onMouseMove`/foco do teclado. Abaixo de ~1024px o painel desce para baixo do gráfico.
- A frase da leitura é por competência: os R$ 4.113,71 em atraso ainda não saíram da conta, então
  "cobriu" vale como leitura do mês, não do caixa. Confirmar o texto com o usuário.
- "Investido R$ 12.500,00" no card Patrimônio é fictício (o pedido não trazia esse valor).
