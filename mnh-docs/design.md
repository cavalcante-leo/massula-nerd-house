# Massula Nerd House: design do frontend Angular

> **Fonte única de verdade** para o frontend Angular que substitui o `mnh-frontend` (React, congelado). O visual vem da opção **L** dos mockups (`mockups/l/`, fora do Git): a mesa de jogo do clube (vinho, ouro, Josefin Sans, dado de patente) sobre folhas de algodão com sombra macia. Este arquivo precisa se sustentar sozinho, porque os mockups não são versionados.
>
> **Contratos de API** (corpos, respostas, erros) seguem o `mnh-backend/README.md`, que prevalece em caso de divergência. Este documento diz **o que cada tela mostra e como**, não o formato exato dos dados.

## 1. Visão geral

| Item | Valor |
|---|---|
| Produto | Massula Nerd House: painel de gestão do bar de jogos de tabuleiro |
| Usuários | `superadmin` e `admin`, no balcão, durante a noite de jogos |
| Uso principal | marcar presença de quem chegou, registrar partidas, consultar jogadores e ranking |
| Stack | Angular (standalone components) + CSS próprio com tokens; sem biblioteca de componentes visual |
| Estilo | **Mesa do clube**: fundo bege de feltro, cartões de algodão, barra lateral vinho, ação principal em ouro |
| Idioma | pt-BR em toda a interface |

## 2. Sistema de design

### 2.1 Princípios

1. **Uma mesa, cartões soltos.** O fundo é a mesa (bege com textura leve de feltro). Cada bloco é um cartão de algodão com canto de 16px, filete claro na borda superior e sombra macia projetada para baixo e para a direita. Nunca cartão dentro de cartão.
2. **Vinho é o clube, ouro é a ação.** Vinho marca identidade e estado resolvido (barra lateral, cartão "Na casa hoje", "Veio hoje", "Venceu", dia escolhido). Ouro marca a ação principal e a página atual. Não há terceira cor de destaque.
3. **Os números são o assunto.** KPIs, presenças e posições em Josefin Sans grande; números tabulares em Geist Mono nas tabelas.
4. **Rótulos em frase, não em caixa alta.** Rótulos, cabeçalhos de tabela, abas e etiquetas usam a fonte do texto, um passo menor, sem caixa alta e sem espaçamento extra.
5. **Sem decoração que não informe.** Sem gradientes coloridos, sem emoji como ícone, sem pontinho de status, sem setas coladas em links, sem "A · B · C".
6. **Todo estado é desenhado.** Cheio, vazio, carregando e erro existem em toda lista.

### 2.2 Tokens

Ficam em `src/styles/tokens.css`, carregado uma vez no `styles` do `angular.json`. Nenhuma cor ou fonte literal fora deste bloco.

```css
:root {
  color-scheme: light;

  /* Mesa e papel */
  --color-desk:        oklch(93.5% 0.02 85);   /* fundo da página (mesa) */
  --color-cotton:      oklch(98.8% 0.0045 80); /* cartões */
  --color-paper:       oklch(97% 0.006 55);
  --color-paper-2:     oklch(94.5% 0.007 55);  /* hover, faixa, célula de aviso */
  --color-paper-3:     oklch(91.5% 0.009 55);
  --color-rule:        oklch(87% 0.009 55);    /* divisória de tabela */
  --color-rule-2:      oklch(81% 0.011 55);    /* contorno, dia desabilitado */

  /* Tinta */
  --color-ink:         oklch(21% 0.012 38);
  --color-ink-2:       oklch(29% 0.013 40);
  --color-muted:       oklch(47% 0.013 45);

  /* Clube */
  --color-vinho:       oklch(38% 0.12 20);     /* estado resolvido, cartão Na casa hoje */
  --color-vinho-fundo: oklch(28% 0.08 18);     /* barra lateral, menu do celular */
  --color-vinho-claro: oklch(91% 0.03 20);     /* avatar */
  --color-rail-ink:    oklch(85% 0.03 50);     /* texto sobre vinho */
  --color-ouro-forte:  oklch(73% 0.12 84);     /* botão principal, página atual */
  --color-ouro-claro:  oklch(88% 0.09 88);     /* rótulo e foco sobre vinho, avatar */
  --color-ouro-tinta:  oklch(28% 0.06 30);     /* texto sobre ouro, ícones dos KPIs */
  --color-louro:       oklch(42% 0.06 150);    /* variação positiva */
  --color-louro-claro: oklch(93% 0.025 150);   /* avatar */
  --color-error:       oklch(52% 0.19 27);     /* variação negativa, erro */
  --color-focus:       oklch(46% 0.16 22);

  /* Capas do catálogo de jogos: cor e padrão fixos pelo nome do jogo */
  --capa-1: var(--color-vinho); --capa-2: var(--color-louro); --capa-3: oklch(66% 0.11 80);
  --capa-4: oklch(22% 0.011 40); --capa-5: oklch(44% 0.05 240); --capa-6: oklch(52% 0.1 45);

  /* Tipografia */
  --font-display: "Josefin Sans", ui-sans-serif, system-ui, sans-serif;  /* títulos e números grandes, 700 */
  --font-body:    "General Sans", ui-sans-serif, system-ui, sans-serif;  /* texto, rótulos, botões: 400/500/600 */
  --font-mono:    "Geist Mono", ui-monospace, monospace;                 /* números em tabela */
  --text-xs: 0.75rem; --text-sm: 0.875rem; --text-md: 1rem; --text-lg: 1.2rem;
  --text-xl: 1.44rem; --text-2xl: 1.728rem; --text-3xl: 2.074rem;
  --text-figure: 2.488rem; --text-figure-l: 3.583rem;

  /* Espaço */
  --space-3xs: 2px; --space-2xs: 4px; --space-xs: 8px; --space-sm: 12px; --space-md: 16px;
  --space-lg: 24px; --space-xl: 40px; --space-2xl: 64px;

  /* Forma */
  --radius-card: 16px; --radius-stock: 12px; --radius-input: 10px; --radius-pill: 999px;
  --control: 40px; --control-touch: 44px;
  --largura: 1240px;          /* largura máxima do conteúdo */
  --rail: 200px;              /* barra lateral */

  /* Matéria: luz, sombra e fundo, em componentes L C H para compor com alfa */
  --shade: 32% 0.03 50; --lit: 100% 0.005 80; --deep: 7% 0.01 40;
  --edge-stock: inset 0 1px 0 oklch(var(--lit) / 0.9), inset 0 -1px 0 oklch(var(--shade) / 0.07),
                0 0 0 0.5px oklch(var(--shade) / 0.22), 0 1px 0 oklch(var(--shade) / 0.12);
  --cast-stock: 6px 5px 10px -6px oklch(var(--shade) / 0.3);
  --cast-stock-lift: 12px 10px 18px -8px oklch(var(--shade) / 0.3);
  --cast-deep: 8px 8px 16px -8px oklch(var(--deep) / 0.45);  /* cartões vinho e barra */
  --press-groove: inset 1px 1.5px 2px oklch(var(--shade) / 0.16), inset -1px -1px 0 oklch(var(--lit) / 0.9),
                  0 0 0 0.5px oklch(var(--shade) / 0.2);

  /* Movimento */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --dur-micro: 120ms; --dur-short: 220ms;

  /* Camadas */
  --z-dropdown: 100; --z-sticky-nav: 300; --z-modal: 400; --z-toast: 500;
}
```

**Fontes:** General Sans pela Fontshare (`general-sans@400,500,600`), Josefin Sans 600/700 e Geist Mono 400/500 pelo Google Fonts, todas com `display=swap`. Antes de publicar, avaliar servir as três localmente (ver 8).

**Texturas:** `cotton.svg` (fibra do cartão) e `felt.svg` (feltro da mesa) são SVGs de `feTurbulence` em `src/assets/`. O fundo da página é `--color-desk` + um clarão de algodão no canto superior esquerdo + `felt.svg`, com `background-attachment: fixed`.

### 2.3 Base global

- `html, body { overflow-x: clip; }`; corpo com `line-height: 1.5`, fonte `--font-body` 16px.
- `h1` em Josefin 700, `--text-3xl`; `h2` em Josefin 700, `--text-lg`.
- Links sublinhados com `text-underline-offset: 0.2em` e sublinhado em `--color-rule-2`.
- `:focus-visible` em todo elemento interativo, aparecendo na hora: contorno 2px `--color-focus`; sobre vinho, `--color-ouro-claro`.
- Animações só em `transform`, `opacity`, `background-color`, `color` e `box-shadow`; nunca `transition: all`. Com `prefers-reduced-motion: reduce`, tudo termina de uma vez.

### 2.4 Componentes

Construir uma vez, em `src/app/ui/`, e compor as telas com eles.

**Botões** (`.btn`, altura `--control`, 44px no toque; canto `--radius-input`; General Sans 500 `--text-sm`; `white-space: nowrap`)
- **Padrão:** fundo algodão, `--edge-stock` + `--cast-stock`. Hover sobe 1px com `--cast-stock-lift`; ativo desce 1px.
- **Principal (`.btn-cheio`):** fundo `--color-ouro-forte`, texto `--color-ouro-tinta` 600, **sem sombra no texto**, sombra `--cast-stock`. Um por área. "Marcar presença" e "Nova partida" no cartão Na casa hoje usam os dois este estilo.
- **Resolvido (`.btn.prensado`):** fundo `--color-vinho`, texto algodão. É o estado ligado de "Veio hoje" (jogadores) e "Venceu" (nova partida); a classe acompanha o `aria-pressed`.
- **Desabilitado:** fundo `--color-paper-2`, texto `--color-muted`, `--press-groove`, sem hover.

**Segmento** (`.seg`): grupo de botões com `aria-pressed`, o escolhido em sulco (`--press-groove`). Uso restrito: hoje só onde a escolha é exclusiva e curta. Período (semana/mês/ano) e Ativos/Todos **foram retirados**; não reintroduzir.

**Campo** (`.input`): altura `--control`, fundo algodão, canto `--radius-input`, `--press-groove`; rótulo acima, em frase, `--text-sm` 600 `--color-ink-2`. Busca com ícone de lupa à esquerda.

**Cartão** (`.cartao`): fundo algodão + `cotton.svg`, canto `--radius-card`, `--edge-stock` + `--cast-stock`, `overflow: hidden`. Título `h2` à esquerda e link de ação à direita ("Ranking", "Ver todas", "Jogos").

**Avatar**: círculo de 36px com iniciais em General Sans 600. Três fundos que seguem a posição na lista (`data-c` 0, 1, 2): louro-claro/louro, ouro-claro/ouro-tinta, vinho-claro/vinho. Inativo: cinza e 60% de opacidade.

**Patente (dado)**: a patente 1 a 6 é a **face de um dado** de 28px (grade 3×3 de pontos, só os da face acesos), fundo algodão, contorno 1.5px `--color-ink-2`, canto 24% do lado. `role="img"` + `aria-label="Patente N"`; sem script, aparece o número. É a assinatura visual do produto: não trocar por pill "P1..P6".

**Tabela** (`.lista`): dentro de cartão; cabeçalho em frase `--text-sm` `--color-muted`; linhas com divisória `--color-rule`; números alinhados à direita em Geist Mono; hover `--color-paper-2`. Uma ação visível por linha, à direita.

**Barra lateral** (`nav.rail`, acima de 60rem): flutuante, fixa a 16px da borda esquerda, do topo e do fundo; 200px de largura; fundo `--color-vinho-fundo`, canto `--radius-card`, sombra `--cast-deep`. Cada item é ícone de 22px + nome à direita, altura 44px. Página atual: pílula `--color-ouro-forte` com texto `--color-ouro-tinta`. "Sair" no pé. **Sempre aberta, sem versão só com ícones, sem seta de seleção e sem botão de expandir.** O conteúdo começa depois dela (`body { padding-left: calc(var(--rail) + 32px) }`) e se centraliza em `--largura`.

**Topo e menu do celular** (até 60rem): faixa de 56px com o nome "Massula Nerd House" em Josefin vinho e o botão "Menu". O menu é um `<details>` que abre um painel vinho com **blocos** 4 por linha: ícone de 24px sobre o nome, 76px de altura, canto `--radius-stock`; o atual em ouro; "Sair" ocupa a linha inteira no fim. Esc fecha e devolve o foco ao botão.

**Indicador (KPI)**: cartão com rótulo + ícone de 18px em `--color-ouro-tinta`, número em Josefin 700 `--text-figure`, linha de variação em 600 `--text-sm`: louro se positiva, `--color-error` se negativa, `--color-muted` se neutra. Pode levar um mini gráfico de barras dos dias do mês (48px de altura, barras cinza, hoje em vinho, `role="img"` com `aria-label` que diz o pico).

**Cartão Na casa hoje**: cartão vinho com sombra `--cast-deep` e, no canto inferior direito, o **leão da logo com a juba**, recortado no disco vinho da logo, 440px (300px no celular), 14% de opacidade, `mix-blend-mode: luminosity`, atrás do conteúdo. Conteúdo: rótulo em `--color-ouro-claro`, número em Josefin `--text-figure-l` algodão, "jogadores marcaram presença", pilha de avatares (até 5 + "+N", sobreposição de 4px, anel vinho de 2px), link "Ver lista" e, no pé, os dois botões em ouro.

**Etapas** (nova partida): faixa de 3 células em cartão, cada uma com nome ("1. Jogo") e resumo do escolhido ("Catan"); a atual em tinta escura com texto claro. Cabe em uma linha no desktop; empilha no celular.

**Calendário** (`.calendario`): cartão de algodão de 296px; cabeçalho "Novembro de 2026" em Josefin com botões de mês anterior e próximo (ícones de chevron, 36px, redondos); letras dos dias D S T Q Q S S; dias como botões redondos de 36px com `aria-pressed` e `aria-label` completo ("21 de novembro"). Escolhido: fundo vinho; hoje: anel de 1.5px ouro; futuro e dias fechados: desabilitados em `--color-rule-2`, com uma nota curta embaixo. "Próximo mês" desabilita no mês corrente. Horário ao lado, campo de 112px. Substitui de vez o "Hoje / Ontem / Outra data".

**Capa de jogo** (catálogo): botão-cartão com capa colorida (`--capa-1..6` e um de 5 padrões, ambos derivados de um hash do nome, usados quando `jogo.imagem_url` é `null` ou a imagem falha ao carregar), iniciais grandes em Josefin, pílula "N no mês" (`partidas_periodo`) e, abaixo, nome e número de níveis. A imagem externa vai num `<img>` com `referrerpolicy="no-referrer"`, `loading="lazy"` e `alt` com o nome do jogo; no `error`, cai na capa ilustrativa. Colunas de no mínimo 176px; 2 por linha no celular.

**Estados**: vazio = frase que diz o que fazer + botão ("Nenhum jogador com esses filtros." + "Limpar filtros"); carregando = linhas-esqueleto na forma da tabela, com o rodapé "Carregando jogadores"; erro = frase do que falhou + "Tentar de novo", rodapé "Lista indisponível". Nunca "Ops!" nem pedido de desculpas.

**Confirmação**: modal só para confirmar ação destrutiva (desativar, excluir partida, tirar da partida). Criação e edição são telas.

**Toast**: cartão de algodão no canto inferior direito, some em ~3s, com o verbo da ação no passado ("Presença marcada").

### 2.5 Responsivo

| Faixa | Casca | Início |
|---|---|---|
| > 75rem | barra lateral | Na casa hoje ocupa 6 de 12 colunas e 2 linhas; KPIs 2×2 ao lado |
| 60 a 75rem | barra lateral | Na casa hoje em largura total; KPIs 2 por linha |
| ≤ 60rem | topo + menu em blocos | idem, padding menor |
| ≤ 40rem | topo + menu em blocos | botões do Na casa hoje dividem a largura; tabelas viram linhas empilhadas com rótulo por célula |

Conteúdo limitado a `--largura`, centralizado; em 1920 crescem as margens, não as grades.

## 3. Estrutura Angular

- `src/styles/tokens.css`, `base.css` e `components.css` globais; estilos de tela no próprio componente.
- `ui/`: `Botao`, `Cartao`, `Indicador`, `Patente`, `Avatar`, `PilhaAvatares`, `Tabela` (com slots de vazio, carregando e erro), `Calendario`, `CapaJogo`, `Etapas`, `MiniBarras`, `Toast`, `Confirmacao`.
- `casca/`: `BarraLateral` e `MenuCelular`, ambos a partir de uma lista única de itens com ícone, rota e papel mínimo.
- Filtros de lista ficam na URL (`?q=`, `?patente=3,4`), para recarregar e compartilhar.
- Ícones: SVG inline de 24×24, traço 1.8, `currentColor`, `aria-hidden`.
- **Idioma:** tudo em português, como no backend: interface, nomes de componentes, classes CSS, variáveis, serviços e comentários (`BarraLateral`, `.btn-cheio`, `presencaHoje`). Ficam em inglês só os nomes impostos pelo Angular e pelas bibliotecas (`ngOnInit`, `inject`, `HttpClient`) e os sufixos de arquivo da convenção (`.component.ts`, `.service.ts`).

## 4. Navegação

Itens da barra e do menu, nesta ordem: **Início, Presença, Jogadores, Partidas, Ranking, Jogos, Níveis, Usuários** (só `superadmin`) e **Sair**.

- `admin` vê tudo, exceto Usuários; em Jogos e Níveis não vê as ações de criar, editar, desativar e reativar.
- `superadmin` gerencia jogos, níveis do catálogo e usuários.
- O título de cada página é o `h1` da própria tela (no Início, a data: "Sábado, 21 de novembro"), sem subtítulo.

```
Login
└── (autenticado)
    ├── Início
    ├── Presença (período + registrar em /presencas/nova)
    ├── Jogadores: lista · /jogadores/novo · /jogadores/:id/editar · /jogadores/:id (perfil + abas)
    ├── Partidas: lista · /partidas/nova (3 etapas) · /partidas/:id/editar · /partidas/:id
    ├── Ranking
    ├── Jogos: catálogo · /jogos/novo · /jogos/:id/editar · /jogos/:id
    ├── Níveis: catálogo por jogo (superadmin edita)
    ├── Usuários (superadmin): lista · /usuarios/novo
    └── Meu perfil
```

## 5. Telas

Colunas e campos de estatística de partida são **sempre dinâmicos**, a partir de `config_campos` do jogo.

### 5.1 Login
- **Endpoint:** `POST /api/auth/login` → `{ accessToken, usuario }`. Público.
- Cartão de algodão centralizado sobre a mesa, com a logo acima, campos Usuário e Senha e o botão principal "Entrar". Erro em frase, abaixo do botão; 429 diz para esperar e tentar de novo.

### 5.2 Início
- **Endpoints:** `GET /api/dashboard?periodo=mes_atual&comparar=mes_anterior` (`periodo` com os dias usados, que dão a data do `h1` e o "hoje" do gráfico; KPIs com variação, `por_dia` para os mini gráficos e o gráfico, `mais_jogados` e últimas partidas); `GET /api/presenca/listar` do dia (Na casa hoje); `GET /api/ranking` (Mais vitórias).
- Cabeçalho: só o `h1` com a data. Sem seletor de período e sem subtítulo.
- Linha 1: cartão **Na casa hoje** (2.4) + quatro **indicadores** na ordem Jogadores ativos, Partidas, Presenças, Jogos ativos. Partidas e Presenças levam o mini gráfico do mês. A variação compara com o mês anterior ("+12 que outubro", "−3% que outubro") ou diz o novo ("+9 no mês", "2 novos na estante").
- Linha 2: **Presenças por dia** (barras do mês, eixo 0/15/30/45, hoje em vinho com rótulo "23 hoje") e **Mais vitórias** (top 7: posição, nome, vitórias; link "Ranking").
- Linha 3: **Últimas partidas** (hora, jogo, nível e mesa, vencedor; link "Ver todas") e **Mais jogados** (barras horizontais com o total; link "Jogos").

### 5.3 Jogadores: lista
- **Endpoints:** `GET /api/jogador/listar` (com `ultima_presenca` e `presenca_hoje`); `POST /api/presenca/registrar/:id_jogador` sem `data`; `DELETE /api/presenca/remover/:id`; `PUT /api/jogador/reativar/:id`.
- Cabeçalho com `h1` "Jogadores" e o principal "Novo jogador".
- Ferramentas: busca por nome ou apelido e filtro de patente com botões 1 a 6 (nenhum marcado = todas). **Sem filtro Ativos/Todos.**
- A lista mostra ativos e inativos; inativos ficam em cinza ("Inativo desde agosto") com a ação "Reativar".
- Colunas: Nome (avatar, nome, @instagram), Patente (dado), Última presença, Presenças, ação. A ação é "Marcar"; marcada, vira "Veio hoje" no estilo resolvido, e clicar de novo desfaz.
- Rodapé: "Mostrando N de M ativos" (**a contagem é só de ativos**) e a ordem ("Ordem: mais presenças"). "Mostrar mais 20" pagina.
- Estados: vazio, carregando e erro (2.4).

### 5.4 Jogador: cadastro e edição
- **Endpoints:** `POST /api/jogador/registrar`; `PUT /api/jogador/atualizar/:id`.
- Tela própria. Nome (obrigatório), Instagram, Telefone. Desativar/reativar fica no perfil, não no formulário. Validação junto do campo.

### 5.5 Jogador: perfil
- **Endpoints:** `GET /api/jogador/listar/:id`; `GET /api/jogador-nivel/jogador/:id_jogador`; `GET /api/presenca/listar?id_jogador=`.
- Cartão de perfil (avatar grande, nome, contatos, dado da patente, presenças) com "Marcar presença", "Editar" e "Desativar". Abas: Estatísticas, Níveis (nível por jogo, editável), Histórico de presenças.

### 5.6 Jogos: catálogo
- **Endpoint:** `GET /api/jogo/listar?periodo=mes_atual` (`partidas_periodo` para o "N no mês"). Criar, editar e desativar só `superadmin`.
- Grade de **capas** (2.4). Inativos em cinza, com "Reativar" para `superadmin`.

### 5.7 Jogo: cadastro e edição (superadmin)
- **Endpoints:** `POST /api/jogo/registrar`; `PUT /api/jogo/atualizar/:id`. `config_campos: [{ nome, tipo }]`, `tipo ∈ texto | numero | booleano`; `imagem_url` opcional (`https`, até 500 caracteres; vazio limpa).
- Tela própria. Nome, Descrição, Imagem da capa (URL, com prévia) e a lista de campos (nome + tipo + remover; "Adicionar campo").

### 5.8 Jogo: detalhe
- **Endpoints:** `GET /api/jogo/listar/:id`; `GET /api/jogador-nivel/jogo/:id_jogo`; `GET /api/nivel-jogo/jogo/:id_jogo`.
- Capa grande, descrição, campos do jogo, total de partidas, níveis do catálogo e jogadores por nível.

### 5.9 Partidas: lista
- **Endpoint:** `GET /api/partida/listar` com `id_jogo`, `id_nivel_jogo`, `id_jogador`, `jogada_em_inicio`, `jogada_em_fim`.
- Filtros na URL; tabela com hora/data, jogo, nível, jogadores, vencedor(es); ação "Ver". Excluir pede confirmação.

### 5.10 Nova partida (3 etapas)
- **Endpoint:** `POST /api/partida/registrar` → `{ id_jogo, nivel, jogada_em, participantes }`, numa transação só.
- Faixa de **etapas** no topo; "Voltar" e o principal "Continuar" (na última, "Registrar partida") no pé, à direita.
- **1. Jogo:** busca + catálogo de capas; escolher marca a capa e preenche o resumo da etapa.
- **2. Nível e data:** níveis do jogo como botões ("Nível 2 / Clássico") e o **calendário** (2.4) com o horário. Resumo: "Nível 2, hoje às 21:40" ou "Nível 2, 18/11 às 21:40".
- **3. Jogadores:** súmula com Jogador, Posição (−/+), campos de `config_campos` e "Venceu" (estilo resolvido; pode haver mais de um vencedor). Jogador sem nível no jogo ganha uma linha de aviso: "Sem nível neste jogo. Definir nível ou tire da partida."
- O `jogada_em` sai em ISO 8601 com fuso, a partir do dia e hora escolhidos.

### 5.11 Partida: detalhe
- **Endpoints:** `GET /api/partida/listar/:id`; `GET /api/partida/:id/ranking`; `GET /api/partida/:id_partida/jogadores`.
- Cabeçalho (jogo, nível, data e hora), pódio dos 3 primeiros e a súmula com as colunas dinâmicas. Editar resultado e tirar jogador pelas rotas de participante (`POST/PUT/DELETE /api/partida/:id_partida/jogador/:id_jogador`).

### 5.12 Presença
- **Endpoints:** `GET /api/presenca/listar?inicio&fim&id_jogador`; `POST /api/presenca/registrar/:id_jogador` (`{ data }` opcional; sem ela, vale hoje no clube); `DELETE /api/presenca/remover/:id`.
- Período no calendário, "Registrar presença" e a tabela (Data, Jogador, Registrado por). A marcação rápida do dia fica na lista de jogadores.

### 5.13 Ranking
- **Endpoint:** `GET /api/ranking`. Tabela de posições com vitórias; os 3 primeiros em destaque.

### 5.14 Níveis
- **Endpoints:** `GET /api/nivel-jogo/jogo/:id_jogo`, `GET /api/nivel-jogo/:id`; `POST /api/nivel-jogo/registrar`, `PUT /api/nivel-jogo/atualizar|desativar|reativar/:id` (superadmin); `PUT /api/jogador-nivel/jogador/:id_jogador/jogo/:id_jogo`.
- Catálogo de níveis por jogo; o nível de cada jogador se define no perfil dele ou pelo atalho da nova partida.

### 5.15 Usuários (superadmin)
- **Endpoints:** `GET /api/usuario/listar`; `POST /api/usuario/registrar` (`senha ≥ 8`, `tipo ∈ admin | superadmin`); `PUT /api/usuario/atualizar|desativar|reativar/:id`.
- Tabela (Nome, Usuário, Tipo, Situação) e tela de cadastro.

### 5.16 Meu perfil
- **Endpoints:** `GET /api/auth/me`; `GET /api/usuario/listar/:id`.
- Cartão simples com nome, usuário e tipo. "Alterar senha" desabilitado até existir rota.

## 6. Regras de dados para a interface

- **Patente:** pelo total de presenças: 1 (<10), 2 (≥10), 3 (≥50), 4 (≥100), 5 (≥200), 6 (≥300). Exibida como dado (2.4).
- **Campos dinâmicos:** `texto` vira campo de texto, `numero` campo numérico, `booleano` caixa de marcar no formulário e "Sim/Não" na tabela.
- **Exigência de nível:** jogador só entra em partida se tiver nível no jogo; a UI avisa na linha e oferece o atalho.
- **Soft delete:** `ativo` em jogadores, jogos, usuários, níveis e presenças; partida é apagada de vez. Ativar e desativar só por `/desativar` e `/reativar`.
- **Datas:** entrada `dd/mm/aaaa` ou `AAAA-MM-DD`; `jogada_em` em ISO 8601 com fuso; a UI exibe `dd/mm/aaaa` ou "hoje"/"ontem".
- **Respostas:** sucesso devolve o recurso; criar 201; remover 204; erro `{ erro: "mensagem" }`, mostrada como está. Login devolve `{ accessToken, usuario }`.
- **Autenticação:** `Authorization: Bearer <token>`; sem token vai ao Login; 401 encerra a sessão e volta ao Login.

## 7. De onde vem cada dado da L

Os dados do mockup que não são colunas simples já vêm prontos da API. O formato exato está no `mnh-backend/README.md`.

| Na tela | Fonte |
|---|---|
| "Veio hoje" e desfazer | `presenca_hoje` (`{ id }` ou `null`) em cada jogador de `GET /api/jogador/listar`. "Hoje" é o do clube, pelo relógio do servidor. "Marcar" chama `POST /api/presenca/registrar/:id_jogador` **sem `data`** (vale hoje no clube); desfazer chama `DELETE /api/presenca/remover/:id` com o `id` de `presenca_hoje` ou da resposta do registro. |
| Coluna Última presença | `ultima_presenca` (`AAAA-MM-DD` ou `null`) no jogador. Depois do "Marcar", a linha usa o `jogador` devolvido pelo registro (total, patente, última presença e `presenca_hoje` já recalculados). |
| Paginação "Mostrar mais 20" e ordem "mais presenças" | No cliente: `GET /api/jogador/listar` devolve a lista inteira, e busca, filtro de patente, ordem e paginação acontecem sobre ela. |
| Variação dos KPIs ("+12 que outubro") | `GET /api/dashboard?periodo=mes_atual&comparar=mes_anterior` devolve `anterior` com o **mesmo trecho do mês anterior** (01–18/11 contra 01–18/10; no dia 31, o mês anterior curto termina no último dia). |
| "+9 no mês" e "2 novos na estante" | `novos_jogadores` e `novos_jogos` do período (cadastros por `criado_em`). |
| Mini gráficos e Presenças por dia | `por_dia: [{ dia, presencas, partidas }]`, um item por dia do período, com zeros, e a partida no dia do clube. |
| Mais jogados | `mais_jogados: [{ id, nome, partidas }]`, top 5 do período. |
| "N no mês" nas capas | `partidas_periodo` em cada jogo de `GET /api/jogo/listar?periodo=mes_atual`. |
| Imagem da capa | `imagem_url` do jogo (URL `https` ou `null`). |
| Dias fechados no calendário | Não existe dado de funcionamento; o mockup supõe terças fechadas (ver 8). |

O mês corrente e o "hoje" vêm do servidor (`periodo=mes_atual`, no fuso do clube): o frontend não calcula datas com o relógio do navegador, e usa o `periodo` devolvido pelo dashboard para a data do `h1` e o dia destacado no gráfico. Quando precisar de um dia fora disso (calendário), usar o offset fixo do clube (-03:00), nunca o fuso do navegador. KPIs, variação, séries, mais jogados e últimas partidas saem de uma chamada só ao `GET /api/dashboard`; "Na casa hoje" (`presenca/listar` do dia) e "Mais vitórias" (`ranking`) são chamadas à parte.

## 8. Decisões em aberto

- **Fontes locais ou CDN:** a Fontshare é uma origem a mais e sem garantia de disponibilidade; servir General Sans localmente é mais seguro.
- **Dias de funcionamento:** confirmar se o clube fecha às terças antes de bloquear dias no calendário.
- **Dois botões em ouro** no cartão Na casa hoje: pedido explícito; nenhuma das duas ações se destaca como principal.
