const {
  Partida, Jogo, NivelJogo, PartidaResultado, Jogador, sequelize,
} = require('../models');
const { Op } = require('sequelize');
const { ErroDominio } = require('../../helpers/erros');
const nivelJogoService = require('./nivelJogo.service');
const partidaJogadoresService = require('./partidaJogadores.service');

const exigirJogoAtivo = async (id_jogo, transaction = null) => {
  const jogo = await Jogo.findByPk(id_jogo, { attributes: ['id', 'ativo', 'config_campos'], transaction });
  if (!jogo) throw new ErroDominio(404, `Jogo com id ${id_jogo} não encontrado.`);
  if (!jogo.ativo) throw new ErroDominio(400, 'Jogo desativado: não é possível registrar partidas nele.');
  return jogo;
};

const encontrarPartida = async (id) => {
  return await Partida.findByPk(id, {
    include: [
      { model: Jogo, as: 'jogo', attributes: ['id', 'nome'] },
      { model: NivelJogo, as: 'nivelJogo', attributes: ['id', 'nivel', 'modelo'] },
    ],
  });
};

// Formato único da partida nas respostas (detalhe, lista, criar, atualizar): as colunas +
// jogo { id, nome } + nivelJogo { id, nivel, modelo } + vencedores [{ id, nome }] + total_jogadores.
const INCLUDES_PARTIDA = [
  { model: Jogo, as: 'jogo', attributes: ['id', 'nome'] },
  { model: NivelJogo, as: 'nivelJogo', attributes: ['id', 'nivel', 'modelo'] },
  {
    model: PartidaResultado,
    as: 'resultados',
    attributes: ['id', 'posicao_final', 'vencedor'],
    include: [{ model: Jogador, as: 'jogador', attributes: ['id', 'nome'] }],
  },
];

const formatarPartida = (partida) => {
  const json = partida.toJSON();
  const resultados = json.resultados || [];
  // Pode haver vários vencedores (README, "Vencedor"). Só `vencedor = true` conta, como no
  // ranking: sem fallback para o 1º lugar, que fazia a partida mostrar um vencedor que o
  // ranking não contava. Ordem estável: posição e depois nome.
  json.vencedores = resultados
    .filter((r) => r.vencedor && r.jogador)
    .sort((a, b) => (a.posicao_final ?? Infinity) - (b.posicao_final ?? Infinity)
      || a.jogador.nome.localeCompare(b.jogador.nome))
    .map((r) => ({ id: r.jogador.id, nome: r.jogador.nome }));
  json.total_jogadores = resultados.length;
  delete json.resultados;
  return json;
};

// A partida no formato de resposta, ou null se não existir.
const obterPartida = async (id) => {
  const partida = await Partida.findByPk(id, { include: INCLUDES_PARTIDA });
  return partida ? formatarPartida(partida) : null;
};

// `periodo`: `{ desde, ateExclusivo }` de `intervaloDoPeriodo` (data.helpers), ou null.
// `limite`: opcional, as N mais recentes (o dashboard usa 5).
// `transaction`: opcional, para ler no mesmo snapshot de quem chama (o dashboard).
const listarPartidas = async (filtros = {}, periodo = null, limite = null, transaction = null) => {
  const where = {};
  if (filtros.id_jogo) where.id_jogo = filtros.id_jogo;
  if (filtros.id_nivel_jogo) where.id_nivel_jogo = filtros.id_nivel_jogo;
  if (filtros.id_jogador) {
    // Filtra pelas partidas em que o jogador participou, mas continua trazendo todos os
    // resultados de cada uma (senão vencedores e total_jogadores sairiam só do jogador).
    const participacoes = await PartidaResultado.findAll({
      attributes: ['id_partida'],
      where: { id_jogador: filtros.id_jogador },
      raw: true,
      transaction,
    });
    where.id = participacoes.map((r) => r.id_partida);
  }
  if (periodo?.desde || periodo?.ateExclusivo) {
    where.jogada_em = {};
    if (periodo.desde) where.jogada_em[Op.gte] = periodo.desde;
    if (periodo.ateExclusivo) where.jogada_em[Op.lt] = periodo.ateExclusivo;
  }
  const partidas = await Partida.findAll({
    where,
    include: INCLUDES_PARTIDA,
    // id desempata partidas no mesmo instante: ordem estável, e o limite não oscila.
    order: [['jogada_em', 'DESC'], ['id', 'DESC']],
    ...(limite ? { limit: limite } : {}),
    transaction,
  });

  return partidas.map(formatarPartida);
};

/**
 * Cria a partida e, se vierem, os participantes (formato já validado por
 * validarListaParticipantes) numa transação só: qualquer erro desfaz tudo, e não sobra
 * partida pela metade.
 */
const criarPartida = async (dados) => {
  const { id_jogo, nivel, jogada_em, criado_por, participantes = [] } = dados;

  return await sequelize.transaction(async (transaction) => {
    const jogo = await exigirJogoAtivo(id_jogo, transaction);
    const nivelJogo = await nivelJogoService.exigirNivelAtivo(id_jogo, nivel, transaction);

    if (participantes.length) {
      partidaJogadoresService.validarEstatisticasDaLista(participantes, jogo.config_campos || []);
      const ids = participantes.map((p) => Number(p.id_jogador));
      await partidaJogadoresService.exigirJogadoresAptos(ids, jogo.id, transaction);
    }

    const partida = await Partida.create({
      id_jogo,
      id_nivel_jogo: nivelJogo.id,
      jogada_em,
      criado_por,
    }, { transaction });

    for (const p of participantes) {
      await partidaJogadoresService.adicionarParticipante(partida.id, Number(p.id_jogador), {
        posicao_final: p.posicao_final,
        estatisticas: p.estatisticas,
        vencedor: p.vencedor,
      }, transaction);
    }
    return partida;
  });
};

const atualizarPartida = async (id, dados, atualizado_por) => {
  const partida = await encontrarPartida(id);
  if (!partida) throw new ErroDominio(404, 'Partida não encontrada.');

  // Lista branca: só estes campos vêm do cliente. criado_por, ativo, criado_em etc. nunca.
  const update = { atualizado_por };
  if (dados.jogada_em !== undefined) update.jogada_em = dados.jogada_em;
  if (dados.id_jogo !== undefined) update.id_jogo = dados.id_jogo;

  const idJogo = update.id_jogo ?? partida.id_jogo;
  const trocouJogo = Number(idJogo) !== partida.id_jogo;
  if (trocouJogo) {
    // Os participantes têm nível e estatísticas do jogo atual; trocar o jogo os deixaria
    // inconsistentes. Para corrigir o cadastro, remova os participantes antes.
    const participantes = await PartidaResultado.count({ where: { id_partida: partida.id } });
    if (participantes > 0) {
      throw new ErroDominio(409, 'Não é possível trocar o jogo de uma partida que já tem participantes. Remova os participantes antes.');
    }
    await exigirJogoAtivo(idJogo);
  }
  // Trocar de jogo sem informar o nível mantém o número do nível, mas no catálogo do novo
  // jogo: id_nivel_jogo nunca pode apontar para um nível de outro jogo.
  const nivel = dados.nivel ?? (trocouJogo ? partida.nivelJogo?.nivel : undefined);
  if (nivel !== undefined) {
    const nivelJogo = await nivelJogoService.exigirNivelAtivo(idJogo, nivel);
    update.id_nivel_jogo = nivelJogo.id;
  }

  await partida.update(update);
  return partida;
};

// Hard delete (README): apaga os resultados e a partida juntos; sem isso, a FK
// partida_resultado → partida barra o DELETE de qualquer partida com participantes.
const removerPartida = async (id) => {
  await sequelize.transaction(async (transaction) => {
    const partida = await Partida.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!partida) throw new ErroDominio(404, 'Partida não encontrada.');
    await PartidaResultado.destroy({ where: { id_partida: partida.id }, transaction });
    await partida.destroy({ transaction });
  });
};

const obterRankingPartida = async (id_partida) => {
  return await PartidaResultado.findAll({
    where: { id_partida },
    include: [{ model: Jogador, as: 'jogador', attributes: ['id', 'nome'] }],
    order: [['posicao_final', 'ASC']],
  });
};

module.exports = {
  encontrarPartida,
  obterPartida,
  listarPartidas,
  criarPartida,
  atualizarPartida,
  removerPartida,
  obterRankingPartida,
};
