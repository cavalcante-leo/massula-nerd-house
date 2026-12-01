const { QueryTypes, Transaction } = require('sequelize');
const { sequelize } = require('../models');
const partidasService = require('./partidas.service');
const { FUSO_CLUBE } = require('../../helpers/data.helpers');

const ULTIMAS_PARTIDAS = 5;
const MAIS_JOGADOS = 5;

// Condições SQL de um período, com os parâmetros nomeados por `sufixo` (o período atual e o
// anterior entram na mesma consulta). Partida pelo instante (`jogada_em`); presença pelo dia
// (`data_presenca`); cadastro novo pelo instante de criação (`criado_em`), com os mesmos
// limites da partida.
const condicoesDoPeriodo = (periodo, dias, sufixo, replacements) => {
  const partida = ['p.ativo = true'];
  const presenca = ['jp.ativo = true'];
  const criado = [];
  if (periodo.desde) {
    replacements[`desde${sufixo}`] = periodo.desde;
    partida.push(`p.jogada_em >= :desde${sufixo}`);
    criado.push(`criado_em >= :desde${sufixo}`);
  }
  if (periodo.ateExclusivo) {
    replacements[`ate${sufixo}`] = periodo.ateExclusivo;
    partida.push(`p.jogada_em < :ate${sufixo}`);
    criado.push(`criado_em < :ate${sufixo}`);
  }
  if (dias.inicio) {
    replacements[`diaInicio${sufixo}`] = dias.inicio;
    presenca.push(`jp.data_presenca >= :diaInicio${sufixo}`);
  }
  if (dias.fim) {
    replacements[`diaFim${sufixo}`] = dias.fim;
    presenca.push(`jp.data_presenca <= :diaFim${sufixo}`);
  }
  return {
    partida: partida.join(' AND '),
    presenca: presenca.join(' AND '),
    criado: criado.length ? criado.join(' AND ') : 'true',
  };
};

// As quatro contagens de período, com o prefixo de coluna (`''` ou `anterior_`).
const colunasDoPeriodo = (c, prefixo) => `
  (SELECT COUNT(*) FROM partida p WHERE ${c.partida})::int AS ${prefixo}partidas,
  (SELECT COUNT(*) FROM jogador_presenca jp WHERE ${c.presenca})::int AS ${prefixo}presencas,
  (SELECT COUNT(*) FROM jogador WHERE ${c.criado})::int AS ${prefixo}novos_jogadores,
  (SELECT COUNT(*) FROM jogo WHERE ${c.criado})::int AS ${prefixo}novos_jogos`;

// Série diária do período (dias AAAA-MM-DD, inclusivos), com 0 nos dias sem nada.
// O dia da partida é o de `jogada_em` no fuso do clube. `AT TIME ZONE` com INTERVAL segue o
// sinal ISO (-03:00 = 3h atrás de UTC); com texto ('-03:00') o Postgres usa a convenção
// POSIX e inverte o sinal, jogando a partida das 23h30 para o dia seguinte. É o mesmo
// FUSO_CLUBE de `intervaloDoPeriodo`, então a soma da série bate com `partidas`.
const SQL_POR_DIA = (c) => `
  SELECT to_char(d.dia, 'YYYY-MM-DD') AS dia,
         COALESCE(pr.total, 0)::int AS presencas,
         COALESCE(pa.total, 0)::int AS partidas
  FROM generate_series(CAST(:diaInicio AS date), CAST(:diaFim AS date), INTERVAL '1 day') AS d(dia)
  LEFT JOIN (
    SELECT jp.data_presenca AS dia, COUNT(*) AS total
    FROM jogador_presenca jp WHERE ${c.presenca} GROUP BY 1
  ) pr ON pr.dia = d.dia::date
  LEFT JOIN (
    SELECT (p.jogada_em AT TIME ZONE CAST(:fusoClube AS interval))::date AS dia, COUNT(*) AS total
    FROM partida p WHERE ${c.partida} GROUP BY 1
  ) pa ON pa.dia = d.dia::date
  ORDER BY d.dia`;

// Os jogos com mais partidas ativas no período (desempate por nome e id, ordem estável).
// Jogo desativado continua contando: a partida aconteceu.
const SQL_MAIS_JOGADOS = (c) => `
  SELECT j.id, j.nome, COUNT(*)::int AS partidas
  FROM partida p
  JOIN jogo j ON j.id = p.id_jogo
  WHERE ${c.partida}
  GROUP BY j.id, j.nome
  ORDER BY partidas DESC, j.nome ASC, j.id ASC
  LIMIT ${MAIS_JOGADOS}`;

/**
 * KPIs, séries e partidas recentes do dashboard (mnh-docs/design.md, 5.2). As outras
 * agregações dos RF-004/005/006 (jogador e jogo da semana/mês/ano etc.) não entram aqui.
 * - `jogadores_ativos` e `jogos_ativos`: o cadastro de agora, sem período.
 * - `partidas` e `presencas`: no período. Só contam partidas e presenças ativas, como no
 *   ranking e na patente.
 * - `novos_jogadores` e `novos_jogos`: cadastrados no período (`criado_em`), ativos ou não.
 * - `anterior`: as mesmas quatro contagens no período de comparação, ou null.
 * - `por_dia`: `[{ dia, presencas, partidas }]` para cada dia do período, ou null quando
 *   `opcoes.porDia` é falso (período sem início ou fim, ou longo demais).
 * - `mais_jogados`: `[{ id, nome, partidas }]`, os 5 jogos com mais partidas no período.
 * - `ultimas_partidas`: as 5 mais recentes do período, no formato padrão da partida.
 *
 * `periodo`: `{ desde, ateExclusivo }`; `dias`: `{ inicio, fim }` em AAAA-MM-DD. Ambos com
 * campos opcionais (sem limite = desde sempre / até hoje). `anterior`: `{ periodo, dias }`
 * no mesmo formato, ou null.
 *
 * Os totais saem numa consulta só, e a série, os mais jogados e as últimas partidas vêm
 * depois, em sequência:
 * o pool tem 5 conexões, e várias consultas em paralelo por requisição esgotariam o pool
 * com poucos acessos simultâneos.
 *
 * Todas as leituras rodam em sequência numa transação REPEATABLE READ e READ ONLY: uma
 * conexão só, e um snapshot único (os totais e as últimas partidas veem o mesmo momento,
 * mesmo com partidas sendo gravadas durante a requisição).
 */
const obterDashboard = async (periodo, dias, anterior = null, opcoes = {}) => {
  const replacements = {};
  const atual = condicoesDoPeriodo(periodo, dias, '', replacements);
  const colunasAnterior = anterior
    ? `,${colunasDoPeriodo(condicoesDoPeriodo(anterior.periodo, anterior.dias, 'Anterior', replacements), 'anterior_')}`
    : '';

  return await sequelize.transaction(
    { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
    async (transaction) => {
      // O `readOnly` do Sequelize só escolhe réplica; o READ ONLY do Postgres é este SET,
      // que precisa vir antes da primeira leitura da transação.
      await sequelize.query('SET TRANSACTION READ ONLY', { transaction });

      const [linha] = await sequelize.query(
        `
        SELECT (SELECT COUNT(*) FROM jogador WHERE ativo = true)::int AS jogadores_ativos,
               (SELECT COUNT(*) FROM jogo WHERE ativo = true)::int AS jogos_ativos,
               ${colunasDoPeriodo(atual, '')}
               ${colunasAnterior}
        `,
        { replacements, type: QueryTypes.SELECT, transaction },
      );

      const totais = {
        jogadores_ativos: linha.jogadores_ativos,
        jogos_ativos: linha.jogos_ativos,
        partidas: linha.partidas,
        presencas: linha.presencas,
        novos_jogadores: linha.novos_jogadores,
        novos_jogos: linha.novos_jogos,
        anterior: anterior
          ? {
            partidas: linha.anterior_partidas,
            presencas: linha.anterior_presencas,
            novos_jogadores: linha.anterior_novos_jogadores,
            novos_jogos: linha.anterior_novos_jogos,
          }
          : null,
      };

      // A série precisa dos dois limites (generate_series); sem eles, null mesmo se pedida.
      const por_dia = opcoes.porDia && dias.inicio && dias.fim
        ? await sequelize.query(SQL_POR_DIA(atual), {
          replacements: { ...replacements, fusoClube: FUSO_CLUBE },
          type: QueryTypes.SELECT,
          transaction,
        })
        : null;

      const mais_jogados = await sequelize.query(SQL_MAIS_JOGADOS(atual), {
        replacements,
        type: QueryTypes.SELECT,
        transaction,
      });

      const ultimas_partidas = await partidasService.listarPartidas({}, periodo, ULTIMAS_PARTIDAS, transaction);
      return { ...totais, por_dia, mais_jogados, ultimas_partidas };
    },
  );
};

module.exports = { obterDashboard };
