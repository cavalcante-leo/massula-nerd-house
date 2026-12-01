const presencasService = require('../services/presenca.service');
const dataHelpers = require('../../helpers/data.helpers');
const jogadorService = require('../services/jogador.service');
const { responderErro } = require('../../helpers/erros');
const { ehIdValido } = require('../middlewares/validarIds');

exports.registrarPresenca = async (req, res) => {
  try {
    const { id_jogador } = req.params;
    const criado_por = req.usuario.id;

    const resultado = await presencasService.registrarPresencaDoJogador({
      id_jogador,
      data: req.body?.data,
      criado_por,
    });
    if (resultado.erro) {
      return res.status(resultado.erro.status).json({ erro: resultado.erro.mensagem });
    }
    const { jogador, presenca, resumo } = resultado;

    // A presença criada, com o resumo do jogador já recalculado: o "Marcar" da lista
    // atualiza total, patente, última presença e "Veio hoje" sem buscar o jogador de novo.
    // Mesmos campos de presença do formato do jogador (jogador.controller, comPresencas).
    return res.status(201).json({
      ...presenca.toJSON(),
      jogador: {
        id: jogador.id,
        nome: jogador.nome,
        total_presencas: resumo.total,
        patente: jogadorService.calcularPatente(resumo.total),
        ultima_presenca: resumo.ultima,
        presenca_hoje: resumo.idHoje ? { id: Number(resumo.idHoje) } : null,
      },
    });
  } catch (err) {
    return responderErro(res, err, 'Erro ao registrar presença.');
  }
};

exports.listarPresencas = async (req, res) => {
  try {
    const { inicio, fim, id_jogador } = req.query;
    if (id_jogador !== undefined && !ehIdValido(id_jogador)) {
      return res.status(400).json({ erro: 'id_jogador deve ser um inteiro positivo.' });
    }
    // Aceita dd/mm/aaaa ou AAAA-MM-DD (o <input type="date"> do frontend).
    const dataInicio = inicio ? dataHelpers.paraDataBanco(inicio) : null;
    const dataFim = fim ? dataHelpers.paraDataBanco(fim) : null;
    if ((inicio && !dataInicio) || (fim && !dataFim)) {
      return res.status(400).json({ erro: 'Datas de início ou fim inválidas. Use dd/mm/aaaa ou AAAA-MM-DD.' });
    }
    const presencas = await presencasService.listarPresencasPorPeriodo(dataInicio, dataFim, id_jogador);
    return res.json(presencas);
  } catch (err) {
    return responderErro(res, err, 'Erro ao listar presenças.');
  }
};

exports.removerPresenca = async (req, res) => {
  try {
    await presencasService.removerPresenca(req.params.id, req.usuario.id);
    return res.status(204).end();
  } catch (err) {
    return responderErro(res, err, 'Erro ao remover presença.');
  }
};
