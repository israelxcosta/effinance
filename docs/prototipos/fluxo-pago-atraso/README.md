# Protótipo: fluxo de caixa com pago / a pagar / em atraso (aguardando aprovação)

Pedido do usuário (2026-12-12): gráficos e relatórios devem separar despesas efetivas, previstas e
em atraso; resgate de aplicação deveria aparecer.

Recomendação: resgate e aplicação **não** entram em Receitas/Despesas (são transferências entre contas
do próprio usuário; contar de novo inflaria a renda). Ficam visíveis num bloco próprio,
"Movimentações entre contas", e no detalhe do mês.

- `1-fluxo-de-caixa.png`: barras empilhadas. Receita = Recebido (cheio) + A receber (listrado);
  Despesa = Pago (rosa cheio) + Em atraso (vermelho) + A pagar no prazo (listrado). Detalhe do mês
  com as partes e os resgates.
- `2-cards.png`: cards Receitas/Despesas com barra dividida no rodapé (recebido · a receber; pago · em atraso).
- `3-resumo.png`: Resumo do período com "A pagar no prazo" e "Em atraso" separados e o bloco
  "Movimentações entre contas" (resgates, aplicações e a frase que explica como o déficit foi coberto).
- `prototype.tsx`: código da prévia (dados fictícios, baseados no novembro do usuário).
