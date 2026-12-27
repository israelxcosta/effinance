# Histórico de decisões do Effinance

Memória do projeto entre sessões. Um hook (`.claude/settings.json`, `SessionStart`) injeta este
arquivo no contexto ao iniciar, retomar, limpar ou compactar a conversa.

**Como manter:** registre cada decisão nova (o quê, por quê, onde) na seção do tema e uma linha no
diário no fim. Seja curto: o arquivo inteiro entra no contexto. Detalhes ficam nos commits e em
`docs/`.

## Preferências do usuário

- Conversar **somente em pt-BR**. Código, nomes e comentários em inglês; UI em pt-BR.
- Antes de concluir qualquer trabalho: `pnpm typecheck && pnpm test`.
- Commits grandes vêm em etapas `wip(...)` (checkpoints "não verificado") seguidas de um commit
  consolidado e verificado que lista o que foi testado.

## Estado atual

- Branches: `claude/stoic-keller-ozk4zt` (onde o trabalho segue) e `claude/ecstatic-bell-m0uo3h`
  (padrão do repositório, parado em `8f74015`).
- Último marco verificado: polimento visual de 2026-11-25 (212 testes da API, 94 da web, 10 do
  shared); antes dele, `8f74015` (revisão de segurança da importação e do Open Finance).
- Ambiente de nuvem próprio **"effinance"** (env_01EvZFr3XSCbLfmo2Z858ur7): libera `uizze.sh` e tem
  script de preparo (Postgres com senha `postgres`, bancos `effinance` e `effinance_test`,
  `pnpm install`, `.env`). Ao começar: `service postgresql start`.
- **Instalador Windows:** rascunho de release "Effinance para Windows (teste)" (tag `desktop-latest`,
  só para quem tem acesso ao repo), recriado a cada push que toca o app; 1º build verde em 699b9f1.
- Relatório da auditoria visual: https://claude.ai/artifact/BP1CRYFMPbyznXLa4ySeto
- **Demo publicada** (artifact privado no claude.ai, mesmo link sempre):
  https://claude.ai/artifact/GpG6q9Df2QALZExqP9Xtqv (republicada com o polimento em 2026-11-25,
  `publish_files` em modo `replace`). Login `demo@effinance.app` / `demo12345`
  (espaço "Família Costa" compartilhado com `rafael@effinance.app`).
- Pendências: PRs do Dependabot #1 (Postgres 16→18 no compose) e #2 (Node 22→26 na imagem) estão
  abertos e **não devem ser aceitos sem testes**: o projeto e o guia AWS fixam Node 22 e PG 16
  (o banco local deve casar com o RDS).

## Decisões por tema

### Arquitetura

- Monorepo pnpm: `packages/shared` é o contrato (Zod, tipos, catálogos, utilitários) e muda
  primeiro; `apps/api` (Fastify 5 + Drizzle + PostgreSQL 16); `apps/web` (React 19 + Vite +
  Tailwind v4 + TanStack Query).
- Dinheiro em centavos inteiros; datas de calendário `YYYY-MM-DD`.
- Agentes por função em `.claude/agents/` (backend, frontend, UI) e quatro especialistas de
  segurança por linguagem/camada (Node API, React web, Postgres/SQL, infra/supply chain).

### Regras financeiras

- Recorrência e lançamentos fixos são materializados sob demanda, com escopos
  esta/próximas/todas.
- "Recorrente" sem quantidade (vazio ou 0) é uma série sem fim; a opção "Fixa mensal" saiu do
  formulário.
- Compra no cartão só fica "vencida" quando a fatura vence, não na data da compra.
- **Decisão do usuário (2026-12-12):** despesa do cartão é reconhecida na **data do pagamento da
  fatura (vencimento)**, não na data da compra: cada parcela entra nas categorias, no dashboard, nos
  relatórios e em Contas a pagar no mês de vencimento da sua fatura (`recognizedDate`). A data da
  compra continua sendo a mostrada na linha.
- **Decisão do usuário (2026-12-23):** Contas a pagar **não lista compras do cartão uma a uma**: cada
  fatura é um lançamento só ("Fatura <cartão>", vencimento e total). As compras ficam na tela do cartão.
- **Decisão do usuário (2026-11-26):** compras parceladas entram nos relatórios e nas categorias **mês a
  mês, pelas parcelas** (regime de caixa): 1.000 em 5x = 200/mês em Vestuário, não 1.000 na compra.
  Nada de chave "pela compra / pelas parcelas" por enquanto (foi proposta e adiada). Despesas comuns
  contam pelo **vencimento** (Dashboard, categorias, comparação); Extrato e Fluxo de caixa usam a data
  de **pagamento** ("Pago em").
- Antecipação de parcelas: as últimas parcelas pendentes passam para hoje (no cartão, entram na
  fatura aberta).
- Divisão de um lançamento em 2 a 10 categorias: uma transação por parte, ligadas por
  `split_group_id`.
- Mês ativo global (guardado por aba): vale para contas a pagar e receber, extrato,
  transferências, faturas e relatórios. Visões de vários meses ficam locais à tela.

- **Metas guardadas numa aplicação** (pedido: a reserva de emergência sai da conta corrente por
  transferência): o campo da meta é "Aplicação" (só contas de investimento ou poupança; metas antigas
  mantêm a conta até trocar). No aporte, "Sair de" (ao guardar) / "Voltar para" (ao retirar) lança
  a transferência — Aplicação ou Resgate — vinculada por `goal_contributions.transfer_id`
  (migração 0010, FK composta, SET NULL). Padrão: a última conta usada ou a primeira corrente;
  opção "Já estava na aplicação" (sem transferência). Excluir o aporte apaga a transferência.
- **Meta com título** (pedido, no lugar da prévia `reserva-investimentos`): na meta, "Corretora ou
  banco" (conta de investimento ou poupança) e "Título" (só para conta de investimento). Guardar =
  compra do título em Investimentos (renda fixa por valor: quantidade 1, preço = valor), com a
  Aplicação saindo da conta corrente; vínculo `goal_contributions.purchase_id` (0011). Retirar =
  Resgate (sem venda na carteira ainda). Na carteira, renda fixa mostra só o valor (sem quantidade e
  preço médio) e o nome do título.
- **Venda e proventos** (pedido; método como Kinvo/Gorila/Investidor10): venda com preço, taxas e
  resultado pelo **preço médio** (o médio do que fica não muda; vender tudo leva o custo inteiro);
  o resultado fica na venda (`investment_sales`, migração 0012) e entra **só no saldo da corretora**
  (`accountMovements`), fora de receitas/despesas e relatórios; no extrato da corretora vira linha
  somente leitura. **Proventos** (Dividendos, JCP, Juros, Rendimento) = receita em **Rendimentos ›
  subcategoria** (criada se faltar; padrão agora tem JCP e Rendimento) na conta da corretora
  (`investment_incomes` + transação, CASCADE). Página: botão Provento; totais Total investido,
  Disponível nas corretoras, Proventos no ano, Resultado de vendas; card "Disponível nas corretoras"
  com Transferir (Resgate pré-preenchido) e Aplicar (compra sem "Pago com"); colunas Proventos e
  Resultado; vender/provento por ativo (no celular, dentro do ativo aberto). Renda fixa vende por valor
  (valor aplicado que sai + valor recebido). Retirar de meta com título = venda do título + Resgate.

### Visual (UI)

- Estilo Graniq em azul-marinho, fonte Plus Jakarta Sans e logo em minúsculas ("effinance").
- Modo escuro neutro (preto, grafite e off-white), sem o azul da marca.
- Despesas em tons de vermelho.
- Topbar sem busca nem selo PRO; o sino fica na barra flutuante de ações.
- **Pedido do usuário:** barra flutuante **só com ícones** (web e desktop), com dica e nome acessível
  em cada um; despesa = menos (vermelho), receita = mais (verde), para não depender só da cor.
- Select customizado (Radix) com a API do select nativo, para funcionar com o react-hook-form.
- **Pedido do usuário (2026-11-26):** calendário de datas com cantos arredondados. O seletor nativo do
  navegador não aceita estilo, então todo `type="date"` virou `<DateInput>` (`components/ui/date-input.tsx`):
  campo dd/mm/aaaa que aceita digitação + popover arredondado (raio 2xl, dias em círculo, escolha de mês
  e ano, Limpar/Hoje, teclado como o nativo, `min`/`max`). Mesma API do input nativo (valor ISO,
  `register` do react-hook-form), como o Select. Lógica pura em `lib/calendar.ts` com testes.
- **Pedido do usuário (2026-11-26):** "Nova categoria" (no lançamento e na página de categorias) tem o
  campo **Categoria pai**: "Nenhuma" cria categoria principal; escolher uma cria subcategoria (herda tipo,
  ícone e cor do pai, editáveis). O texto buscado no seletor vira o nome sugerido. A API já validava.
- **Pedido do usuário (2026-11-26):** no dashboard, o card **Eficiência** deu lugar a **Contas atrasadas**,
  card vermelho sólido (`KpiCard tone="danger"`) com o total e a quantidade de despesas pendentes já
  vencidas (qualquer mês), levando a `/contas-a-pagar?status=overdue`. Contas vencidas **saíram dos
  insights** (`reports/insights.ts`). Textos dos insights encurtados (título ≤ 40, descrição ≤ 90
  caracteres, testado) e o InsightCard mantém altura fixa ao trocar com as setas.
- **Pedido do usuário (2026-11-26), aprovado "do jeito que está":** aba **Evolução** em Relatórios
  (`GET /reports/evolution`, `evolution-tab.tsx`): categorias × meses/trimestres/anos (6–36 meses até o
  mês ativo), receitas e despesas com subcategorias, % da receita, mapa de calor, Média/Total fixos à
  direita, Resultado com "% guardado", exportação CSV (pt-BR, `;`, BOM, proteção contra fórmulas) e
  clique no valor abrindo contas a pagar/receber filtradas. Valores neutros e **com centavos**.
  Médias dividem só pelos períodos com movimento (meses antes do primeiro lançamento não diluem).
- **Pedido do usuário (2026-11-26):** nada de barra de rolagem horizontal. Evolução sem minigráficos
  (pedido) e sempre cabendo no card (`lib/evolution-layout.ts`: tira centavos, depois mostra só os
  períodos mais recentes que cabem, com aviso; exportação mantém tudo). Abas de Relatórios,
  Configurações, Transferências e Comparação viram Select em tela estreita
  (`ResponsiveSegmentedControl`); tabelas escondem colunas secundárias no celular/tablet. Varredura
  em 1440/1280/1024/768/390 px sem rolagem horizontal.
- **Pedido do usuário (2026-11-26):** no seletor de categoria, digitar com o campo focado abre a lista
  com o texto na busca; ao abrir por clique, o foco vai para a busca.
- **Pedido do usuário (2026-11-26):** botão direito (ou toque longo) no 👎 e o menu "…" da linha têm
  **"Pagar/Receber outro valor…"**. Valor menor: o lançamento passa a ser o valor pago (só esta
  ocorrência; a série segue com o previsto). Valor maior: o lançamento mantém o previsto e a diferença
  vira um lançamento **já pago**, na data do pagamento, "Juros e multa — <descrição>", na subcategoria
  **Juros e multas** (em Impostos e taxas; criada automaticamente em espaços antigos) ou na categoria
  escolhida. Em receitas, a diferença vai para a categoria do próprio lançamento por padrão.
  **Ajuste do usuário (2026-11-26):** juros e multa só quando **pago depois do vencimento**, com chave
  "Lançar como juros e multa" (ligada por padrão, pode desligar). Em dia, ou com a chave desligada, o valor
  maior **corrige o próprio lançamento** (correção de valor, consumo maior em contas fixas). API:
  `differenceAs` ('fees' | 'amount'); 'fees' em dia é recusado.
- **Pedido do usuário (2026-11-26):** página **Investimentos** (`/investimentos`, menu lateral), só com o
  **cadastro das compras** por enquanto: ativo/ticker (maiúsculas), tipo (ação, FII, ETF, BDR, renda fixa,
  cripto, outro), nome, corretora (conta do tipo Investimento, opcional), data, quantidade (até 8 casas;
  "1.500" = mil e quinhentos), preço por unidade e taxas. Posição por ticker com quantidade, total
  investido e **preço médio com taxas** (`packages/shared/utils/portfolio.ts`); o formulário mostra o
  preço médio antes/depois de "Comprar mais". Tabela `investment_purchases` (migração 0007, RLS como as
  demais, exportação LGPD). As compras **não** mexem em saldos nem lançamentos. Sem cotação por enquanto
  (proposta brapi.dev adiada pelo usuário); vendas e dividendos ficam para depois.
- **Pedido do usuário (2026-11-26):** espaçamentos do Dashboard inteligente: Saúde financeira ocupa a
  altura do card de Insights (medidor centralizado); insight ímpar ocupa a linha toda; "Fixas x variáveis"
  cresce com a linha; legenda dos donuts com largura máxima e centralizada em cards largos.
- **Polimento de 2026-11-25 (skill `ui-taste` do uizze.sh, em `.claude/skills/ui-taste`):** escala de
  tipos fechada em 8 tokens (`text-2xs` 11, `xs` 12, `label` 13, `sm` 14, `title` 15, `lg` 18,
  `heading` 22, `display` 26), sem `text-[Npx]`; `cn()` registra a escala no tailwind-merge (senão
  `text-title` apaga `text-danger`, com teste em `lib/utils.test.ts`). Cores de texto escurecidas para
  AA no tema claro (success `#0D7A3D`, danger `#C92F35`, warning `#8F5C12`, muted `#5F636A`, subtle
  `#73777E`); gráficos usam `chart-positive/negative`. Alturas: barra de filtros 40, formulário 44,
  compacto 32. Raios só da escala (aninhado = externo − padding).
- **Pedido do usuário:** valores dos cards de total (KpiCard, MiniStat, saldos do extrato) **alinhados
  à direita**.
- Linha de lançamento no celular (< 448px de container): sem ícone de categoria, valor na linha do
  nome, categoria e prazo numa linha só.
- Regra de cor de valor: receita `success`, despesa/vencido `danger`, `warning` só para "a pagar/vence
  em breve", investimento `brand-text`, resto neutro. Texto sobre preenchimento success/danger usa
  `text-on-semantic` (branco no claro, `#1E1E1E` no escuro).
- Estilos de html/body fora de `@layer`, para que o esqueleto do artifact do claude.ai não os
  sobrescreva.

### Demo sem servidor

- `vite build --mode demo` gera `apps/web/dist-demo`: as rotas reais da API rodam no navegador
  sobre o PGlite, com IndexedDB por navegador, seed na primeira carga e roteamento por hash.
- O bundle de arquivos do PGlite vai como `assets/pglite-fs.txt` (gzip+base64), porque há hosts
  que recusam `.data`. Por isso, ao publicar, **não envie `assets/pglite-*.data`**.
- A demo não tem CSP `<meta>`: o host a embute no próprio HTML. A chave mestra da demo é pública
  e fixa.
- Para forçar o re-seed nos navegadores que já têm dados antigos, suba `SEED_VERSION` em
  `apps/web/src/demo/server.ts`.
- **Publicar ou atualizar:** `pnpm --filter @effinance/web build:demo` e republicar
  `dist-demo/index.html` com os `assets/` no **mesmo artifact** (URL acima), sem o `.data`.

### Effinance para Windows (desktop)

- `apps/desktop` (Electron 45 + electron-builder NSIS) carrega o build `vite build --mode desktop`
  (`dist-desktop`) pelo protocolo `app://effinance/`. Flags em `lib/demo.ts`: `IS_LOCAL_API` (API no
  navegador, rotas por hash), `IS_DESKTOP`, `IS_DEMO = local && !desktop`.
- Banco PGlite em `idb://effinance`, **sem relaxedDurability**, sem seed; chave mestra aleatória do
  Electron (DPAPI/safeStorage); "licença local" (trigger em `subscriptions` → sempre ativa,
  `business_monthly`); Open Finance desligado; aba Assinatura vira **Backup**; sem "Esqueci a senha".
- **Pedido do usuário:** no desktop **não há espaços (Família/Empresa) nem membros**: some a seção
  "Espaços"/"Novo espaço" do menu da conta e do menu "Mais", e a aba Membros. A web (SaaS) mantém.
- **Pedido do usuário:** backup **automático ao fechar**, em **texto (.txt)**, guardando os **últimos
  30 dias** (um arquivo por dia: `effinance-backup-AAAA-MM-DD.txt`), no computador
  (`Documentos\Effinance\Backups`) e no Google Drive (pasta "Effinance › Backups"; até 2026-12-12 era "Effinance Backups" na raiz).
- Formato: `EFFINANCE-BACKUP 1` + cabeçalho JSON + base64 de AES-256-GCM(gzip(JSON {masterKey,
  snapshot})); senha do backup → PBKDF2-SHA256 600k; cabeçalho autenticado (AAD). O snapshot é JSON
  de todas as tabelas (`json_agg`), restaurado com `json_populate_recordset` numa transação com
  `session_replication_role = replica` (`apps/web/src/desktop/snapshot.ts`).
- **Decisão do usuário: backup na nuvem automático, sem instalar nada e sem sincronizar pasta**
  (Google Drive para computador e OneDrive foram descartados). Caminho: **Entrar com Google** dentro
  do app → upload direto pela API do Drive a cada fechamento (pasta "Effinance Backups", 30 dias).
  O registro OAuth ("App para computador") é feito **uma vez por quem publica** e embutido no
  instalador pelos secrets do GitHub; sem ele, o botão fica desativado e as credenciais podem ser
  coladas em "Avançado".
- OAuth de app instalado (navegador do sistema, loopback 127.0.0.1,
  PKCE), escopo **só `drive.file`**. Credenciais do Google Cloud digitadas no app ou embutidas no build pelos secrets
  `GOOGLE_OAUTH_CLIENT_ID/SECRET`. Publicar o app OAuth "Em produção" (no modo Teste o token expira em
  7 dias).
- Instalador: workflow `.github/workflows/desktop.yml` (windows-latest) → rascunho de release
  `desktop-latest` (via `gh`, sem action de terceiros). No Linux o NSIS exige Wine 32 bits.
- Teste ponta a ponta com o Electron real (Xvfb + CDP): criar conta, lançar despesa, senha, fechar →
  backup de ~6 KB; perfil novo restaura e mostra a despesa. Fechar por `window.close()` ou SIGTERM
  não dispara o evento `close`; usar `BrowserWindow.close()` (inspetor do main).
- Segurança (auditoria `docs/seguranca/auditoria-desktop.md`): IPC só responde à página
  `app://effinance/` de topo e valida argumentos; `finishRestore` só aceita a chave do backup aberto;
  links externos só `https:`; permissões do navegador negadas (exceto escrever na área de
  transferência); backup restaurado com teto de 64 MiB (arquivo) e 256 MiB (descompactado); Electron
  Fuses ligados no `electron-builder.yml` (sem RunAsNode/NODE_OPTIONS/--inspect, só `app.asar` com
  integridade) e DevTools só fora do instalador. **Conferir no Windows** que o instalador abre.

### SaaS e segurança

- Workspaces (pessoal, família ou empresa) com papéis owner, editor e viewer, e convites por link.
- PostgreSQL compartilhado com **RLS forçada**: cada requisição roda em transação com o papel
  `effinance_app` e `app.workspace_id` fixado. Os testes usam papel de privilégio mínimo.
- Criptografia de envelope por workspace (local ou AWS KMS), AES-256-GCM com AAD e índice cego
  HMAC para CPF/CNPJ. Excluir o workspace destrói a chave.
- Sessões: access token de 15 min e refresh rotativo com detecção de reuso; 2FA TOTP com códigos
  de recuperação; sessão de no máximo 90 dias.
- Cobrança via Mercado Pago, com webhook HMAC e status sempre reconsultado; provedor `fake` em
  dev e na demo. Sem assinatura válida, o espaço fica somente leitura (402).
- Auditoria de segurança consolidada em `9614352`: 29 achados na API, 11 no SQL, 11 na web e 19
  na infra.
- Supply chain: pnpm fixado por hash, `minimumReleaseAge` de 24 h, `strictDepBuilds`, imagens
  por digest e CI com gitleaks.
- Auditoria de 2026-11 com skills (`.agents/skills`, travadas em `skills-lock.json`):
  security-review, security-best-practices, security-threat-model; os checklists de Firebase e
  Better Auth valem só como referência adaptada. Agentes por camada em `.claude/agents/security-*`
  (novo: `security-electron-desktop`). Relatórios em `docs/seguranca/` (modelo de ameaças +
  `auditoria-2026-11.md`). Decisões: limite de senhas erradas **por conta** (login e
  reautenticação); token do convite no fragmento (`/convite#token=`); toda coluna de referência é FK
  composta dentro do espaço (0009/0010); CSV sem injeção de fórmula; CI roda em `claude/**`;
  instalador publicado por job sem código do repo, com atestado de proveniência.
- Pendentes de decisão do usuário (modelo de ameaças): verificação de e-mail / senha para exportar
  / 2FA obrigatório no SaaS; senha do backup mais forte + KDF Argon2id; `REDIS_URL`/`TRUST_PROXY`
  obrigatórios em produção; assinatura de código do instalador.

### Importação e Open Finance

- Importação de OFX/CSV (Nubank, Inter, Itaú, Bradesco, C6 e genérico), com prévia de
  duplicados, idempotência por `externalId` e lotes que podem ser desfeitos.
- Open Finance via agregador **Pluggy**, somente leitura (provedor simulado em dev, testes e
  demo). Tombstones evitam recriar o que o usuário apagou.
- Limites contra ReDoS e travamento: até 201 colunas, 20 mil linhas e 3000 transações OFX.
- Só quem conectou o banco, ou o proprietário, pode revogar ou renovar a conexão.

## Diário

- 2026-10-20: base do monorepo, API, web, demo PGlite, SaaS multi-tenant e auditoria de
  segurança.
- 2026-10-21: importação OFX/CSV, Open Finance e revisão de segurança (`8f74015`). Demo publicada
  no artifact.
- 2026-10-21: a conversa anterior foi apagada por engano; o código estava salvo no GitHub. Na
  nova sessão, o ambiente foi conferido (typecheck e testes verdes) e o build da demo era idêntico
  ao publicado. Criados este histórico, o hook de leitura automática e a regra de conversar só em
  pt-BR.
- 2026-11-25: instalada a skill `ui-taste` (uizze.sh); auditoria visual publicada e polimento aplicado
  (tipos, cores AA, alturas, raios, totais à direita, linha de lançamento no celular).
- 2026-11-25: app para Windows (Electron) com banco local e backup cifrado ao fechar (30 dias, local +
  Google Drive); instalador gerado pelo GitHub Actions.
- 2026-11-25: barra flutuante só com ícones; desktop sem espaços compartilhados nem aba Membros.
- 2026-11-25: pasta sincronizada removida; o backup na nuvem é só "Entrar com Google" (API do Drive),
  com o registro OAuth embutido no instalador.
- 2026-11-25: registro OAuth do Google criado pelo usuário (projeto "My First Project" da organização
  efficio.com.br, Externo, Em produção, escopo só `drive.file`, domínio autorizado efficio.com.br) e
  secrets `GOOGLE_OAUTH_CLIENT_ID/SECRET` no GitHub; o instalador passa a sair com "Entrar com Google"
  pronto. Ícone do app estava ignorado pelo `.gitignore` (`build/`): liberado `apps/desktop/build/`.
  Pendência: página de Política de Privacidade real em efficio.com.br (hoje aponta para a home).
- 2026-11-26: SmartScreen ("O Windows protegeu o computador") é esperado sem assinatura de código;
  assinar (Azure Trusted Signing ou certificado OV) fica para quando outras pessoas instalarem.
- 2026-11-26: calendário próprio `<DateInput>` no lugar do seletor de data nativo em todas as telas.
- 2026-11-26: criar subcategoria direto do lançamento (campo "Categoria pai" em Nova categoria).
- 2026-11-26: dashboard com card vermelho de contas atrasadas (no lugar de Eficiência); insights mais curtos e sem vencidas.
- 2026-11-26: parceladas seguem mês a mês pelas parcelas; chave de regime adiada pelo usuário.
- 2026-11-26: relatório **Evolução por categoria** (aba Evolução) implementado como o protótipo aprovado.
- 2026-11-26: telas sem rolagem horizontal (Evolução se ajusta à largura, abas viram Select); busca do seletor de categoria ao digitar.
- 2026-11-26: pagar outro valor (menor ajusta; maior lança juros e multa em categoria própria).
- 2026-11-26: linha de lançamento: coluna Conta/Cartão só em linhas largas (@4xl, 160→224 px); no card Próximos vencimentos a descrição aparece inteira.
- 2026-11-26: módulo **Investimentos** (compras e preço médio) e espaçamentos do Dashboard inteligente.
- 2026-11-26: juros e multa só com pagamento atrasado e chave para desligar.
- 2026-11-26: dashboard com o navegador ‹ mês › do extrato; clicar no nome abre grade de mês/ano (dia/semana: calendário; ano: lista de anos) em todas as telas com o navegador.
- 2026-11-26: Fluxo de caixa do dashboard centrado no período: M = 2 meses antes + atual + 3 depois (pelo vencimento, via /reports/evolution); D = 6 dias antes/7 depois; S = 3 semanas antes/4 depois; A = 2 anos antes/1 depois. Atual em negrito, futuros mais claros (previstos).
- 2026-11-26: sem a legenda "Mais claro = previsto" no fluxo de caixa (pedido do usuário: futuro já é óbvio). Protótipo de Metas no Resumo + Gastos por categoria em barras horizontais aguarda aprovação (`docs/prototipos/dashboard-metas-categorias/`). Arrastar/redimensionar cards: pendente.
- 2026-11-26: **corretoras** implementadas: corretora = conta do tipo investimento; padrão "Carteira" criada no 1º uso; na compra, "Pago com" lança uma **Aplicação** (transferência) da conta para a corretora, vinculada (`investment_purchases.transfer_id`, migração 0008, sem FK porque `transactions` não tem chave (workspace_id, id); id só definido pelo servidor). Editar refaz a aplicação; excluir apaga junto; apagar a aplicação no Extrato só desvincula. Painel: Total investido, Investido no mês, Ativos, Corretoras, "Por corretora" e coluna Corretora; botão Corretoras (lista + nova). Formulário sem textos de ajuda (pedido).
- 2026-11-26: instalador atualizado (build 17, commit 53ede53) e demo republicada com tudo do dia. Pendentes: arrastar/redimensionar cards do dashboard; ~~retirar o menu "Transferências e investimentos"~~ (feito: item removido do menu lateral; transferir pela barra flutuante, histórico no Extrato; a rota /transferencias continua para links antigos).
- 2026-11-26: Evolução com períodos futuros (pedido): últimos 6/12/24/36, 6 antes e 6 depois, próximos 6/12 e personalizado (mês inicial/final, até 36). Sem rótulo "previsto" nem legendas extras (o usuário prefere menos textos de ajuda e descrições).
- 2026-11-26: dashboard: Metas no Resumo do período; Gastos por categoria em barras horizontais (legenda à direita, valor no hover) ao lado de Próximos vencimentos; Distribuição das receitas em barras espelhadas (nascendo da direita). Pagar outro valor: só a chave "Lançar como juros e multa" com legenda curta (sem caixas de explicação); **receitas sem juros e multa** (valor maior corrige o lançamento; API recusa 'fees' em receitas).
- 2026-11-26: auditoria de segurança com as 5 skills pedidas (6 frentes; relatórios em `docs/seguranca/`); metas com aplicação e aporte por transferência (reserva de emergência).
- 2026-11-26: prévia `docs/prototipos/reserva-investimentos/` aguardando aprovação: meta "Acompanhar por Investimentos" (soma ativos marcados como reserva; renda fixa entra automaticamente; chave por ativo; "Aplicar" abre a compra com a chave "Contar na Reserva").
- 2026-11-26: meta com corretora/banco + título: aportes viram compras de renda fixa em Investimentos (usuário preferiu isso à prévia de reserva por investimentos).
- 2026-11-26: venda com resultado (saldo da corretora, fora de receitas/despesas) e proventos (receita em Rendimentos) nos investimentos; prévia `investimentos-vendas-proventos` implementada.
- 2026-11-26: Gastos por categoria com barras juntas (gap pequeno, sem espalhar pela altura do card), a pedido.
- 2026-12-12: barra flutuante usa a conta/cartão da tela (Extrato com conta: despesa/receita nessa conta, transferência saindo dela; tela do cartão: despesa no cartão), via `useScreenSource`.
- 2026-12-12: **comprovantes** (app Windows): pagar e anexar / anexar / ver / desvincular; arquivo em Documentos\Effinance\Comprovantes\MM-AAAA (mês do vencimento; "/" não é permitido em pastas) + Drive Effinance/Comprovantes/MM-AAAA; o lançamento guarda só a referência (`transactions.receipt`, migração 0013). Web/demo não mostram a opção.
- 2026-12-12: no formulário, "Pago em" repete a Data enquanto não for mudado à mão (mudar o "Pago em" não muda a Data).
- 2026-12-12: CI falhou por avisos novos de dependências (cross-spawn crítico, react-router e tar altos): react-router 8.5.4; overrides cross-spawn ^7.1.2, tar ^8.1.6 (electron-builder só usa tar.extract), minimatch ^11.0.10; glob GHSA-c6wh-w8c3-cv3g aceito em auditConfig (só @electron/asar 3 no build do instalador; glob 14 tem outra API). Empacotamento local verificado.
- 2026-12-12: Extrato com botão de ordem (Mais antigas ↓ / Mais recentes ↑), lembrado no aparelho (localStorage); "Saldo do dia" continua sendo o saldo após o último lançamento do dia.
- 2026-12-12: **popup único de pagamento** (aprovado): um clique no 👎 abre o popup ancorado (valor previsto editável, Pago em, Conta, juros e multa quando atrasada e maior, Anexar comprovante só no app Windows, "Pagar R$ X"); 👍 volta a pendente direto. Sai o menu de botão direito; no "…" fica um "Pagar…" (abre o popup).
- 2026-12-12: subcategorias editáveis com "Categoria principal" na edição e arrastar a etiqueta para outro card (POST /categories/:id/move; lançamentos e séries recorrentes acompanham; só para principal ativa do mesmo tipo). Arrastar é só com mouse (HTML5); no celular, pela edição.
- 2026-12-12: comprovante que não foi ao Drive (desconectado ou recusado) agora entra numa fila (settings.pendingReceipts) reenviada no backup ao fechar, em "Fazer backup agora", ao conectar o Drive e em "Enviar agora" (card do Drive mostra pendentes e último erro); avisos dizem o motivo. Teste do envio binário em pastas aninhadas.
- 2026-12-12: Drive unificado: **Effinance › Backups** e **Effinance › Comprovantes** (igual a Documentos\Effinance). A pasta antiga "Effinance Backups" (raiz) é renomeada e movida para dentro de Effinance no primeiro uso, com os backups; configuração nova `driveBackupFolderId`.
- 2026-12-12: formulário de lançamento: com status Pago (app Windows) aparece "Anexar comprovante", salvo junto ao criar/editar (sem passar pelo popup). Parcelado: "Começar na parcela" (`startInstallment`): compra antiga lançada depois cria só da parcela N em diante, com número e datas contados da compra; sugere a parcela do mês atual (mensal) até a pessoa mudar.
- 2026-12-12: card "Gastos no cartão" do dashboard mostra a **fatura a pagar** (a mais antiga fechada/vencida com saldo, com selo do status) e, abaixo, a aberta; antes mostrava só a aberta e não batia com a fatura vencida. Tela Cartões usa a mesma regra ("Faturas a pagar"). API: `pendingInvoices` no cartão.
- 2026-12-12: compras no cartão passam a contar no vencimento da fatura em relatórios, dashboard e filtros de período (decisão acima).
- 2026-12-12: corretoras (contas de investimento) saem do "Conta ou Cartão" do lançamento de receita/despesa, do popup de pagamento e dos diálogos de pagar; só aparecem se o lançamento já usa uma. Dinheiro de corretora se move por transferência, compra, venda e provento em Investimentos.
- 2026-12-13: **Empréstimo** (Contas a receber › "Empréstimo", "É um empréstimo?" na nova receita e na paleta de comandos): valor recebido entra como receita recebida em "Empréstimos" na conta escolhida; parcelas viram despesas pendentes em "Financeiro › Empréstimos" (criadas no 1º uso), mensais a partir do 1º vencimento. Parcela e total a pagar se ajustam juntos; juros, taxa a.m. e a.a. (tabela Price) calculados na tela e gravados nas observações. Entrada conta como receita e parcelas como despesa: no fim do empréstimo o saldo líquido é o custo dos juros. POST /loans.
- 2026-12-23: **fatura como conta única** (decisão acima): `GET /transactions?cardView=invoices` (linhas `invoice`), usado em Contas a pagar, sino, "Contas atrasadas" e próximos vencimentos do dashboard (os três ignoravam o cartão). 👎 na linha paga a fatura; a linha abre as compras. Com filtro (categoria, busca…) a linha mostra só a parte da fatura que bate com o filtro.
- 2026-12-23: revisão geral dos números: `test/consistency.test.ts` cruza dashboard, relatórios, contas a pagar, cartões, extrato, fluxo de caixa e investimentos sobre a demo inteira (9 meses). Corrigido: fatura só vence no dia seguinte ao vencimento; "Desfazer pagamento" da fatura (não existia na tela) e, com dois pagamentos, reabre só as compras daquele; pagar fatura não oferece corretoras; fixas do dashboard contam o cartão no vencimento. Pendente (não alterado): o saldo previsto do Extrato não desconta as faturas a vencer, o Fluxo de caixa sim.
- 2026-12-26: **"Esqueci minha senha" no app Windows** (pedido: senha temporária por e-mail). Sem servidor não há remetente de e-mail, então a tela `/esqueci-senha` do desktop confirma o dono pelo **login do Google** (`openid email`, sem guardar acesso, e-mail verificado igual ao da conta) ou pela **senha do backup**, e abre a criação da nova senha (mesmo token de uso único da versão online). Zera o bloqueio por tentativas; o 2FA continua valendo. Envio por e-mail fica para quando houver o servidor de licenças.
- 2026-12-26: venda de licenças (só análise, sem decisão): app instalado + servidor pequeno de licenças, com distribuição pela Microsoft Store (assinatura grátis, MSIX), antes de um SaaS.
- 2026-12-26: CI barrou por alertas novos: vite 8.3.7+ (crítico, só no servidor de desenvolvimento), es-toolkit 1.53.1+ (via recharts) e semver 7.8.6+ atualizados. A exceção do gitleaks para senhas falsas de teste passou a aceitar também `password = '…senha…'`.
- 2026-12-27: Relatórios › Categorias: a subcategoria (e "Sem categoria") abre ali mesmo os lançamentos que somam o valor, com o mesmo período e filtro; compras do cartão uma a uma, no mês da fatura; clicar edita. API: `GET /transactions?unclassified=true` (sem subcategoria, com `categoryId`; sem categoria, sozinho). Teste cruza cada subcategoria com a soma dos lançamentos.
- 2026-12-27: **decisão do usuário:** no gráfico de Relatórios › Categorias, as subcategorias continuam com a cor da própria categoria (tons diferentes por subcategoria foram oferecidos e recusados).
