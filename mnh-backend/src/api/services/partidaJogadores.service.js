const { PartidaResultado, Jogador } = require('../models');
const { ErroDominio } = require('../../helpers/erros');

const encontrarParticipante = async (id_partida, id_jogador) => {
  return await PartidaResultado.findOne({ where: { id_partida, id_jogador } });
};

// O participante no formato de resposta (o mesmo da lista): colunas + jogador { id, nome }.
const obterParticipante = async (id_partida, id_jogador) => {
  return await PartidaResultado.findOne({
    where: { id_partida, id_jogador },
    include: [{ model: Jogador, as: 'jogador', attributes: ['id', 'nome'] }],
  });
};

const listarParticipantesDaPartida = async (id_partida) => {
  return await PartidaResultado.findAll({
    where: { id_partida },
    include: [{ model: Jogador, as: 'jogador', attributes: ['id', 'nome'] }],
    order: [['posicao_final', 'ASC']],
  });
};

const adicionarParticipante = async (id_partida, id_jogador, dados = {}) => {
  const existe = await encontrarParticipante(id_partida, id_jogador);
  if (existe) throw new ErroDominio(409, 'Jogador já está na partida.');
  // A posição pode chegar como texto ("1"); sem converter, a comparação estrita marcava
  // vencedor = false e a vitória sumia do ranking. Vários vencedores por partida são
  // permitidos (empate, jogo cooperativo): `vencedor` explícito sempre prevalece.
  const posicao = dados.posicao_final == null ? null : Number(dados.posicao_final);
  return await PartidaResultado.create({
    id_partida,
    id_jogador,
    posicao_final: posicao,
    estatisticas: dados.estatisticas ?? {},
    vencedor: dados.vencedor ?? (posicao === 1),
  });
};

// Lista branca: só o resultado do jogador é editável. id_partida/id_jogador vêm da URL e
// não mudam (trocar o jogador = remover e adicionar).
const CAMPOS_EDITAVEIS_PARTICIPANTE = ['posicao_final', 'estatisticas', 'vencedor'];

const atualizarParticipante = async (id_partida, id_jogador, dados) => {
  const participante = await encontrarParticipante(id_partida, id_jogador);
  if (!participante) throw new ErroDominio(404, 'Participante não encontrado.');
  const update = {};
  for (const campo of CAMPOS_EDITAVEIS_PARTICIPANTE) {
    if (dados[campo] !== undefined) update[campo] = dados[campo];
  }
  await participante.update(update);
  return participante;
};

const removerParticipante = async (id_partida, id_jogador) => {
  const participante = await encontrarParticipante(id_partida, id_jogador);
  if (!participante) throw new ErroDominio(404, 'Participante não encontrado.');
  await participante.destroy();
};

module.exports = {
  encontrarParticipante,
  obterParticipante,
  listarParticipantesDaPartida,
  adicionarParticipante,
  atualizarParticipante,
  removerParticipante,
};
