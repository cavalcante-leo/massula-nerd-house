const { QueryTypes, Transaction } = require('sequelize');
const { sequelize } = require('../models');
const partidasService = require('./partidas.service');

const ULTIMAS_PARTIDAS = 5;

/**
 * KPIs e partidas recentes do dashboard (mnh-docs/design.md, 4.2). As agregações dos
 * RF-004/005/006 (jogador e jogo da semana/mês/ano, jogos mais jogados etc.) não entram aqui.
 * - `jogadores_ativos` e `jogos_ativos`: o cadastro de agora, sem período.
 * - `partidas` e `presencas`: no período. Partida pelo instante (`jogada_em`) nos limites de
 *   `intervaloDoPeriodo`; presença pelo dia (`data_presenca`), com os mesmos dias. Só contam
 *   partidas e presenças ativas, como no ranking e na patente.
 * - `ultimas_partidas`: as 5 mais recentes do período, no formato padrão da partida.
 *
 * `periodo`: `{ desde, ateExclusivo }`; `dias`: `{ inicio, fim }` em AAAA-MM-DD. Ambos com
 * campos opcionais (sem limite = desde sempre / até hoje).
 *
 * Os quatro números saem numa consulta só: o pool tem 5 conexões, e várias consultas em
 * paralelo por requisição esgotariam o pool com poucos acessos simultâneos.
 *
 * Todas as leituras rodam em sequência numa transação REPEATABLE READ e READ ONLY: uma
 * conexão só, e um snapshot único (os totais e as últimas partidas veem o mesmo momento,
 * mesmo com partidas sendo gravadas durante a requisição).
 */
const obterDashboard = async (periodo, dias) => {
  const condPartida = ['p.ativo = true'];
  const condPresenca = ['jp.ativo = true'];
  const replacements = {};
  if (periodo.desde) {
    condPartida.push('p.jogada_em >= :desde');
    replacements.desde = periodo.desde;
  }
  if (periodo.ateExclusivo) {
    condPartida.push('p.jogada_em < :ateExclusivo');
    replacements.ateExclusivo = periodo.ateExclusivo;
  }
  if (dias.inicio) {
    condPresenca.push('jp.data_presenca >= :diaInicio');
    replacements.diaInicio = dias.inicio;
  }
  if (dias.fim) {
    condPresenca.push('jp.data_presenca <= :diaFim');
    replacements.diaFim = dias.fim;
  }

  return await sequelize.transaction(
    { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
    async (transaction) => {
      // O `readOnly` do Sequelize só escolhe réplica; o READ ONLY do Postgres é este SET,
      // que precisa vir antes da primeira leitura da transação.
      await sequelize.query('SET TRANSACTION READ ONLY', { transaction });

      const [totais] = await sequelize.query(
        `
        SELECT (SELECT COUNT(*) FROM jogador WHERE ativo = true)::int AS jogadores_ativos,
               (SELECT COUNT(*) FROM jogo WHERE ativo = true)::int AS jogos_ativos,
               (SELECT COUNT(*) FROM partida p WHERE ${condPartida.join(' AND ')})::int AS partidas,
               (SELECT COUNT(*) FROM jogador_presenca jp WHERE ${condPresenca.join(' AND ')})::int AS presencas
        `,
        { replacements, type: QueryTypes.SELECT, transaction },
      );

      const ultimas_partidas = await partidasService.listarPartidas({}, periodo, ULTIMAS_PARTIDAS, transaction);
      return { ...totais, ultimas_partidas };
    },
  );
};

module.exports = { obterDashboard };
