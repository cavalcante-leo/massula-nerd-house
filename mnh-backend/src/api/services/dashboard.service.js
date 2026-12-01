const { QueryTypes, Transaction } = require('sequelize');
const { sequelize } = require('../models');
const partidasService = require('./partidas.service');

const ULTIMAS_PARTIDAS = 5;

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

/**
 * KPIs e partidas recentes do dashboard (mnh-docs/design.md, 5.2). As agregações dos
 * RF-004/005/006 (jogador e jogo da semana/mês/ano etc.) não entram aqui.
 * - `jogadores_ativos` e `jogos_ativos`: o cadastro de agora, sem período.
 * - `partidas` e `presencas`: no período. Só contam partidas e presenças ativas, como no
 *   ranking e na patente.
 * - `novos_jogadores` e `novos_jogos`: cadastrados no período (`criado_em`), ativos ou não.
 * - `anterior`: as mesmas quatro contagens no período de comparação, ou null.
 * - `ultimas_partidas`: as 5 mais recentes do período, no formato padrão da partida.
 *
 * `periodo`: `{ desde, ateExclusivo }`; `dias`: `{ inicio, fim }` em AAAA-MM-DD. Ambos com
 * campos opcionais (sem limite = desde sempre / até hoje). `anterior`: `{ periodo, dias }`
 * no mesmo formato, ou null.
 *
 * Os números saem numa consulta só: o pool tem 5 conexões, e várias consultas em
 * paralelo por requisição esgotariam o pool com poucos acessos simultâneos.
 *
 * Todas as leituras rodam em sequência numa transação REPEATABLE READ e READ ONLY: uma
 * conexão só, e um snapshot único (os totais e as últimas partidas veem o mesmo momento,
 * mesmo com partidas sendo gravadas durante a requisição).
 */
const obterDashboard = async (periodo, dias, anterior = null) => {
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

      const ultimas_partidas = await partidasService.listarPartidas({}, periodo, ULTIMAS_PARTIDAS, transaction);
      return { ...totais, ultimas_partidas };
    },
  );
};

module.exports = { obterDashboard };
