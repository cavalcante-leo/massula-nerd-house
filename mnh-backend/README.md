# Massula Nerd House — Backend

API REST do sistema de gestão do clube de jogos **Massula Nerd House**.

- **Stack:** Node.js + Express + Sequelize + PostgreSQL
- **Auth:** JWT (`Authorization: Bearer <token>`), papéis `admin` e `superadmin`
- **Prefixo:** `/api` (health check em `GET /api/health`)

## Como rodar (local)

```bash
npm install
cp .env.example .env          # ajuste JWT_SECRET
docker compose up -d          # Postgres + serviço "migrate" (aplica as migrations)
npm run db:seed               # cria o superadmin (exige SEED_SUPERADMIN_* no ambiente)
npm run dev                   # nodemon
npm start                     # produção
npm run lint
npm test                      # testes de API (exige o Postgres do docker compose rodando)
```

O `npm test` (`test/executar.js`) cria **um** banco descartável `mnh_api_test_<pid>` no Postgres local, aplica as migrations, cria um superadmin e roda os arquivos `test/**/*.test.js` em série (`node:test`). No fim, mesmo com falha, apaga o banco.
- **Isolamento:** o runner **não lê o `.env`** e recusa hosts que não sejam locais. Para outro Postgres local, use `TEST_DATABASE_ADMIN_URL`.
- **Dados compartilhados:** todos os arquivos usam o mesmo banco. Cada teste cria os próprios dados, com nomes únicos, e não supõe tabelas vazias.
- **Tokens:** vêm do helper (`tokenSuperadmin()`/`tokenPara(usuario)`), sem passar pela rota de login.
- **Um arquivo só:** `npm test -- test/smoke.test.js`.

Variáveis obrigatórias: `DATABASE_URL`, `JWT_SECRET`. Opcionais: `PORT` (3000), `JWT_EXPIRES_IN` (8h), `CORS_ORIGINS`, `TRUST_PROXY` (0), `DIRECT_URL`, `DB_SSL`, `DB_SSL_CA`, `DB_POOL_MAX` (5), `DB_POOL_MIN` (0). Todas documentadas em [`.env.example`](.env.example).

## Banco de dados e migrations

O schema é controlado **só** por migrations do `sequelize-cli` em `db/migrations` (o DDL inicial está em `db/sql/0001_initial_schema.sql`). Os models em `src/api/models` precisam refletir o schema.

| Script | O que faz |
|---|---|
| `npm run db:migrate` | aplica migrations pendentes |
| `npm run db:status` | lista migrations `up`/`down` |
| `npm run db:migrate:undo` | reverte a última (a inicial exige `PERMITIR_DOWN_DESTRUTIVO=true`) |
| `npm run db:seed` | cria o superadmin inicial (idempotente) |

O CLI usa `DIRECT_URL` ou, na falta, `DATABASE_URL`, e recusa o transaction pooler (porta 6543).

**Regras:**

- Mudança de schema = migration **+** model **+** `mnh-docs/banco-de-dados.md` no mesmo commit.
- Toda tabela nova deve ter `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` na própria migration.
- Nunca usar `sequelize.sync()`.

## Banco em nuvem (Supabase + Render)

1. O projeto Supabase está em **`us-east-2`**: crie o serviço do Render em **Ohio**. O banco deve ficar perto da API, não do usuário.
2. No Supabase, desligue a **Data API** (*Settings → API*). O RLS sem policies já bloqueia `anon`/`authenticated`; a Data API desligada é a segunda barreira.
3. Use o **session pooler** (porta 5432) em `DATABASE_URL`. O Render só tem IPv4, então a conexão direta `db.<ref>.supabase.co` (IPv6) não funciona.
4. Defina `DB_SSL=true` e `DB_SSL_CA` com o certificado de *Database Settings → SSL*. O SSL sempre verifica o certificado; sem a CA correta, a conexão falha.
5. Da sua máquina, com o `.env` apontando para o Supabase: `npm run db:migrate`, depois `npm run db:status`, depois `npm run db:seed`. Remova as `SEED_*` em seguida.
6. No Render, configure só `NODE_ENV=production`, `DATABASE_URL`, `DB_SSL`, `DB_SSL_CA`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGINS` (ver o item 7) e `TRUST_PROXY=1` (o Render tem um proxy à frente da API; sem isso, o rate limit do login trata todos os usuários como um IP só). Fora de `NODE_ENV=development|test` (inclusive sem `NODE_ENV`), a API **não sobe** se o `JWT_SECRET` tiver menos de 32 caracteres ou for o placeholder do `.env.example`.
7. **Frontend (static site no Render, outro domínio):** o navegador só deixa o frontend chamar a API se a origem dele estiver em `CORS_ORIGINS`. Use a URL exata do static site, com esquema e sem barra no fim (ex.: `https://mnh-web.onrender.com`); várias origens vão separadas por vírgula. **Sem `CORS_ORIGINS`, a API aceita qualquer origem.** O token vai no header `Authorization: Bearer`, sem cookie, então não é preciso `credentials`.

Limitações do plano free: o Supabase pausa após 7 dias sem uso e não tem backup baixável; o Render hiberna após 15 min sem tráfego (cold start de ~30–60s).

## Principais grupos de rotas

| Grupo | Base | Observação |
|---|---|---|
| Auth | `/api/auth` | login com rate limit; `GET /me` devolve o usuário do token (401 se expirado, inválido ou desativado) |
| Usuários | `/api/usuario` | listar/registrar/atualizar/desativar/reativar (superadmin); o usuário sai sempre com as colunas, nunca com `senha_hash` |
| Jogadores | `/api/jogador` | CRUD, desativar e reativar. O jogador sai sempre com as colunas + `total_presencas`, `patente`, `ultima_presenca` (`AAAA-MM-DD` ou `null`) e `presenca_hoje` (`{ id }` da presença de hoje no fuso do clube, para desfazer com `DELETE /presenca/remover/:id`, ou `null`), contando só presenças ativas. `GET /listar` devolve a lista inteira, sem paginação |
| Jogos | `/api/jogo` | CRUD (superadmin para mutações). O jogo sai com as colunas + `total_partidas`. `GET /listar?inicio&fim` ou `?periodo=mes_atual` (dias, no fuso do clube, como no dashboard; inválidos, invertidos ou ambíguos → 400) acrescenta `partidas_periodo`, as partidas ativas do período, para o "N no mês" das capas; sem período, o campo não sai |
| Catálogo de níveis | `/api/nivel-jogo` | CRUD de `nivel_jogo` por jogo (superadmin para mutações) |
| Partidas | `/api/partida` | CRUD + ranking + participantes; `GET /listar` filtra por `id_jogo`, `id_nivel_jogo`, `id_jogador` e período. A partida sai sempre no mesmo formato: colunas, `jogo { id, nome }`, `nivelJogo { id, nivel, modelo }`, `vencedores` (`[{ id, nome }]`, vazio se ninguém venceu) e `total_jogadores`. Participante sai com `jogador { id, nome }`. `POST /registrar` aceita `participantes` opcional (ver "Partida com participantes") |
| Presenças | `/api/presenca` | registrar (`POST /registrar/:id_jogador`, a única rota de registro; responde a presença + `jogador { id, nome, total_presencas, patente, ultima_presenca, presenca_hoje }` já recalculado), listar (período e `id_jogador` opcionais), remover (`DELETE /remover/:id`, 204) |
| Níveis do jogador | `/api/jogador-nivel` | obter/listar/definir nível |
| Ranking | `/api/ranking` | ranking geral por vitórias (`id_jogo`, `inicio`, `fim` opcionais) |
| Dashboard | `/api/dashboard` | KPIs e as 5 partidas mais recentes (`inicio`, `fim` opcionais) |

## Regras de negócio

- **Patente:** `1` (<10 presenças), `2` (≥10), `3` (≥50), `4` (≥100), `5` (≥200), `6` (≥300).
- **Presença:** data `dd/mm/aaaa` ou `AAAA-MM-DD`, não futura (no fuso do clube); sem `data` (ou `null`) no corpo, vale **hoje** no fuso do clube, pelo relógio do servidor. Uma `data` vazia (`""`) é inválida (400). A data é única por jogador/dia. Remover é soft delete (`ativo=false`): sai do total e da patente, e registrar o mesmo dia de novo reativa a linha. Remover uma presença já removida responde 404.
- **Nível:**
  - o jogador só entra em partida se tiver nível cadastrado para o jogo, e tem **um** nível por jogo: definir de novo substitui o anterior;
  - o catálogo (`/nivel-jogo`) é só do superadmin. Partida e "definir nível" exigem um nível **ativo** do catálogo (400 caso contrário) e nunca criam nem reativam níveis;
  - partidas só podem ser criadas em jogo ativo.
- **Desativar nível:** bloqueado (409) se houver jogadores vinculados. Ativar e desativar só pelas rotas `/desativar` e `/reativar`; o `PUT /atualizar` recusa `ativo` (400).
- **Vencedor:** uma partida pode ter **mais de um** vencedor (empate, jogo cooperativo), e todos contam vitória no ranking. Ao adicionar o participante, `vencedor` vem de `posicao_final = 1` (número ou texto); depois, o `PUT` do participante define `vencedor` explicitamente. Só `vencedor = true` faz alguém vencer: o 1º lugar sem a marca não aparece em `vencedores` nem conta no ranking.
- **Partida com participantes:** `POST /partida/registrar` aceita `participantes: [{ id_jogador, posicao_final?, estatisticas?, vencedor? }]` (até 100). A partida e todos os participantes são gravados numa **transação única**: qualquer erro desfaz tudo. Erros: lista ou item inválido, jogador repetido ou estatística fora do `config_campos` → 400; jogador inexistente → 404; jogador sem nível no jogo → 400. As mensagens citam os ids (ou `participantes[i]`) com problema. A resposta é a partida no formato padrão (201); os participantes ficam em `GET /partida/:id/jogadores`. As rotas por participante continuam valendo para editar depois.
- **Ranking geral** (`GET /ranking`): por jogador, `vitorias` (`vencedor = true`), `partidas` jogadas e `percentual_vitorias` (1 casa decimal). Ordena por vitórias e depois por %, e o empate nos dois divide a `posicao`. Só entra quem jogou no recorte. Jogador desativado continua no ranking, com `ativo: false`. O período segue o de `/partida/listar`: dias no fuso de Brasília, com o dia final inteiro.
- **Dashboard** (`GET /dashboard`): `{ periodo, jogadores_ativos, jogos_ativos, partidas, presencas, novos_jogadores, novos_jogos, anterior, por_dia, mais_jogados, ultimas_partidas }`. Os dois primeiros são o cadastro de agora, sem período. `partidas` e `presencas` contam só as ativas no período; `novos_jogadores` e `novos_jogos` contam os cadastros feitos no período (`criado_em`), ativos ou não; `ultimas_partidas` são as 5 mais recentes dele, no formato padrão da partida. `inicio` e `fim` aceitam só **dias** (`dd/mm/aaaa` ou `AAAA-MM-DD`), no fuso de Brasília e com o dia final inteiro; inválidos ou `inicio` depois de `fim` → 400. Sem período, conta desde sempre. Todas as leituras saem de um snapshot único (transação só de leitura).
  - `periodo=mes_atual` troca `inicio`/`fim` pelo mês corrente até hoje, calculados no servidor no fuso do clube (o frontend não depende do relógio do navegador). Junto com `inicio` ou `fim`, ou com outro valor → 400. A resposta sempre traz `periodo: { inicio, fim }` com os dias usados (`AAAA-MM-DD` ou `null`).
  - `por_dia: [{ dia, presencas, partidas }]`: um item por dia do período (`AAAA-MM-DD`, em ordem, com 0 nos dias vazios), para os mini gráficos e o "Presenças por dia". A partida conta no dia de `jogada_em` no fuso do clube, então a soma da série bate com `partidas` e `presencas`. Só sai com `inicio` e `fim` e até 366 dias; fora disso é `null` (os totais continuam valendo).
  - `mais_jogados: [{ id, nome, partidas }]`: os 5 jogos com mais partidas ativas no período (desempate por nome e id), inclusive jogo desativado; lista vazia se ninguém jogou.
  - `comparar=mes_anterior` preenche `anterior: { partidas, presencas, novos_jogadores, novos_jogos }` com o **mesmo trecho do mês anterior**: os mesmos dias, um mês antes, cortados no último dia do mês (01–18/11 → 01–18/10; 01–31/03 → 01–28/02). Exige `inicio` e `fim` no mesmo mês; fora disso, ou outro valor em `comparar` → 400. Sem `comparar`, `anterior` é `null`.
- **Desativar usuário:** só o superadmin, nunca a si mesmo, e só pelas rotas `/desativar` e `/reativar`; o `PUT /atualizar` recusa `ativo` (400).
- **Soft delete:** `ativo` em jogador/jogo/usuário/nível/presença; partida usa hard delete.
- **Capa do jogo (`imagem_url`):** opcional no `POST /jogo/registrar` e no `PUT /jogo/atualizar/:id`. Aceita só URL `https://` sem usuário/senha, até 500 caracteres (espaços nas pontas são removidos); `null` ou `""` limpa. Outro valor → 400. O backend nunca busca a imagem; se ela faltar ou não carregar, o frontend mostra a capa ilustrativa.
- **`config_campos`:** validado como `[{ nome, tipo: "texto" | "numero" }]`.

## Convenção de respostas

Toda rota segue o mesmo envelope.

| Caso | Status | Corpo |
|---|---|---|
| Ler um recurso | 200 | o recurso (objeto) |
| Listar | 200 | array de recursos |
| Criar | 201 | o recurso criado |
| Atualizar, desativar, reativar | 200 | o recurso atualizado |
| Remover | 204 | sem corpo |
| Erro (validação, conflito, não encontrado, permissão) | 4xx/5xx | `{ "erro": "<mensagem>" }` |

- **Sem `sucesso`:** o status HTTP já diz se deu certo. Nenhuma resposta usa `sucesso`, nem em erro.
- **Exceção:** o login responde `{ accessToken, usuario }`, porque entrega uma credencial junto do usuário.
- **Datas:** colunas `DATE` saem como `AAAA-MM-DD`; instantes (`TIMESTAMPTZ`) em ISO 8601. Datas de entrada aceitam `dd/mm/aaaa` ou `AAAA-MM-DD`; `jogada_em` exige ISO com fuso.
- **Erros 500:** mensagem genérica, sem detalhe interno (`responderErro` em `src/helpers/erros.js`).

## Pendências conhecidas

- Agregações dos RF-004/005/006 (jogador e jogo da semana/mês/ano, presenças por patente, agregações dos detalhes de jogador e de jogo) ainda sem endpoint. Já existem o ranking geral e, no `GET /dashboard`, os KPIs, a série por dia e os jogos mais jogados do período.
