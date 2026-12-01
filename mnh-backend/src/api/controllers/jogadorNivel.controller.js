const jogadorNivelService = require('../services/jogadorNivel.service');
const { Jogador, Jogo } = require('../models');
const { responderErro } = require('../../helpers/erros');

exports.obterNivel = async (req, res) => {
  try {
    const { id_jogador, id_jogo } = req.params;
    const nivel = await jogadorNivelService.encontrarNivel(id_jogador, id_jogo);
    if (!nivel) return res.status(404).json({ erro: 'Nível não encontrado' });
    return res.json(nivel);
  } catch (err) {
    return responderErro(res, err, 'Erro ao buscar nível do jogador.');
  }
};

exports.listarNiveisPorJogador = async (req, res) => {
  try {
    const { id_jogador } = req.params;
    const niveis = await jogadorNivelService.encontrarNiveisPorJogador(id_jogador);
    return res.json(niveis);
  } catch (err) {
    return responderErro(res, err, 'Erro ao listar níveis do jogador.');
  }
};

exports.listarNiveisPorJogo = async (req, res) => {
  try {
    const { id_jogo } = req.params;
    const niveis = await jogadorNivelService.encontrarNiveisPorJogo(id_jogo);
    return res.json(niveis);
  } catch (err) {
    return responderErro(res, err, 'Erro ao listar níveis do jogo.');
  }
};

exports.definirNivel = async (req, res) => {
  try {
    const { id_jogador, id_jogo } = req.params;
    const { nivel } = req.body;
    if (!nivel || nivel < 1) return res.status(400).json({ erro: 'Nível deve ser >= 1' });

    // verificar se jogador e jogo existem
    const jogador = await Jogador.findByPk(id_jogador);
    const jogo = await Jogo.findByPk(id_jogo);
    if (!jogador || !jogo) return res.status(404).json({ erro: 'Jogador ou Jogo não encontrado' });

    await jogadorNivelService.criarOuAtualizarNivel(id_jogador, id_jogo, nivel);
    // O vínculo no mesmo formato do GET /jogador/:id_jogador/jogo/:id_jogo (com nivelJogo).
    return res.status(200).json(await jogadorNivelService.encontrarNivel(id_jogador, id_jogo));
  } catch (err) {
    return responderErro(res, err, 'Erro ao definir nível do jogador.');
  }
};