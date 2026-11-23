const partidaJogadoresService = require('../services/partidaJogadores.service');
const partidaService = require('../services/partidas.service');
const jogoService = require('../services/jogo.service');
const { responderErro } = require('../../helpers/erros');

// Adicionar e atualizar respondem o participante no mesmo formato da lista.
const responderParticipante = async (res, status, id_partida, id_jogador) => {
  const participante = await partidaJogadoresService.obterParticipante(id_partida, id_jogador);
  if (!participante) return res.status(404).json({ erro: 'Participante não encontrado.' });
  return res.status(status).json(participante);
};

exports.adicionarJogadorNaPartida = async (req, res) => {
  try {
    const { id_partida, id_jogador } = req.params;
    // Por esta rota só a posição entra: o vencedor é derivado dela, e vencedor explícito e
    // estatísticas vêm pelo PUT.
    const dados = { posicao_final: req.body.posicao_final };
    partidaJogadoresService.validarCamposParticipante(dados);

    const partida = await partidaService.encontrarPartida(id_partida);
    if (!partida) return res.status(404).json({ erro: 'Partida não encontrada.' });

    await partidaJogadoresService.exigirJogadorApto(id_jogador, partida.id_jogo);
    await partidaJogadoresService.adicionarParticipante(id_partida, id_jogador, dados);
    return await responderParticipante(res, 201, id_partida, id_jogador);
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ erro: 'Jogador já registrado nessa partida.' });
    }
    return responderErro(res, err, 'Erro ao adicionar jogador à partida.');
  }
};

exports.listarParticipantes = async (req, res) => {
  try {
    const { id_partida } = req.params;
    const participantes = await partidaJogadoresService.listarParticipantesDaPartida(id_partida);
    return res.json(participantes);
  } catch (err) {
    return responderErro(res, err, 'Erro ao listar participantes.');
  }
};

exports.atualizarParticipante = async (req, res) => {
  try {
    const { id_partida, id_jogador } = req.params;
    const dados = req.body;
    partidaJogadoresService.validarCamposParticipante(dados);

    if (dados.estatisticas !== undefined) {
      const partida = await partidaService.encontrarPartida(id_partida);
      if (!partida) return res.status(404).json({ erro: 'Partida não encontrada.' });
      const jogo = await jogoService.encontrarJogo(partida.id_jogo);
      partidaJogadoresService.validarCamposParticipante(
        { estatisticas: dados.estatisticas },
        jogo?.config_campos || [],
      );
    }

    await partidaJogadoresService.atualizarParticipante(id_partida, id_jogador, dados);
    return await responderParticipante(res, 200, id_partida, id_jogador);
  } catch (err) {
    return responderErro(res, err, 'Erro ao atualizar participante.');
  }
};

exports.removerParticipante = async (req, res) => {
  try {
    const { id_partida, id_jogador } = req.params;
    await partidaJogadoresService.removerParticipante(id_partida, id_jogador);
    return res.status(204).end();
  } catch (err) {
    return responderErro(res, err, 'Erro ao remover participante.');
  }
};
