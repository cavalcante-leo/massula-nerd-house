const { Jogador, JogadorPresenca } = require('../models');
const { fn, col } = require('sequelize');
const dataHelpers = require('../../helpers/data.helpers');
const jogadorServices = require('../services/jogador.service');
const presencaService = require('../services/presenca.service');
const { responderErro } = require('../../helpers/erros');

// Formato único do jogador em todas as respostas: as colunas + total de presenças ativas e
// a patente calculada a partir dele.
const comPresencas = (jogadorJson, totalPresencas) => ({
  ...jogadorJson,
  total_presencas: totalPresencas,
  patente: jogadorServices.calcularPatente(totalPresencas),
});

const responderJogador = async (res, status, jogador) => {
  const total = await presencaService.contarPresencasPorJogador(jogador.id);
  return res.status(status).json(comPresencas(jogador.toJSON(), total));
};

// CREATE
exports.registrar = async (req, res) => {
  try {
    const { nome, instagram, telefone } = req.body;
    const criado_por = req.usuario.id;

    if (!nome || !nome.trim()) {
      return res.status(400).json({ erro: 'Nome do jogador é obrigatório.' });
    }

    const jogador = await Jogador.create({
      nome,
      instagram,
      telefone,
      ativo: true,
      criado_por
    });

    return res.status(201).json(comPresencas(jogador.toJSON(), 0));
  } catch (err) {
    return responderErro(res, err, 'Erro ao registrar jogador.');
  }
};

// GET all
exports.listar = async (req, res) => {
  try {
    const where = {};

    if (req.query.ativo === 'true' || req.query.ativo === '1') {
      where.ativo = true;
    } else if (req.query.ativo === 'false' || req.query.ativo === '0') {
      where.ativo = false;
    }

    const jogadores = await Jogador.findAll({
      where,
      attributes: {
        include: [[fn('COUNT', col('presencas.id')), 'total_presencas']],
      },
      include: [{
        model: JogadorPresenca,
        as: 'presencas',
        attributes: [],
        // Só presenças ativas contam (presença removida = ativo false). LEFT JOIN com a
        // condição no ON, para jogadores sem presença continuarem na lista com 0.
        where: { ativo: true },
        required: false,
      }],
      group: ['Jogador.id'],
      order: [['nome', 'ASC']],
      subQuery: false,
    });

    const resposta = jogadores.map((j) => {
      const obj = j.toJSON();
      return comPresencas(obj, Number(obj.total_presencas) || 0);
    });

    return res.status(200).json(resposta);
  } catch (err) {
    return responderErro(res, err, 'Erro ao listar jogadores.');
  }
};

// GET by ID
exports.obterPorID = async (req, res) => {
  try {
    const { id } = req.params;
    const jogador = await jogadorServices.encontrarJogador(id);

    if (!jogador) {
      return res.status(404).json({ erro: 'Jogador não encontrado.' });
    }

    return await responderJogador(res, 200, jogador);
  } catch (err) {
    return responderErro(res, err, 'Erro ao buscar jogador.');
  }
};

// UPDATE
exports.atualizar = async (req, res) => {
  try {
    const { nome, instagram, telefone } = req.body;
    const { id } = req.params;
    const atualizado_por = req.usuario.id;
    const jogador = await jogadorServices.encontrarJogador(id);

    if (!jogador) {
      return res.status(404).json({ erro: 'Jogador não encontrado.' });
    }

    if (nome !== undefined) jogador.nome = nome;
    if (instagram !== undefined) jogador.instagram = instagram;
    if (telefone !== undefined) jogador.telefone = telefone;

    jogador.atualizado_por = atualizado_por;
    await jogador.save();

    return await responderJogador(res, 200, jogador);
  } catch (err) {
    return responderErro(res, err, 'Erro ao atualizar jogador.');
  }
};

// Desativar e reativar: 200 com o jogador atualizado; 409 se já estiver no estado pedido.
const alterarAtivo = (ativo, jaEsta, msgErro) => async (req, res) => {
  try {
    const jogador = await jogadorServices.encontrarJogador(req.params.id);

    if (!jogador) {
      return res.status(404).json({ erro: 'Jogador não encontrado.' });
    }
    if (jogador.ativo === ativo) {
      return res.status(409).json({ erro: jaEsta });
    }

    jogador.ativo = ativo;
    jogador.atualizado_por = req.usuario.id;
    await jogador.save();
    return await responderJogador(res, 200, jogador);
  } catch (err) {
    return responderErro(res, err, msgErro);
  }
};

// SOFT DELETE
exports.desativar = alterarAtivo(false, 'Jogador já está desativado.', 'Erro ao desativar jogador.');

// REATIVAR
exports.reativar = alterarAtivo(true, 'Jogador já está ativo.', 'Erro ao reativar jogador.');

// REGISTRAR PRESENÇA
// Mesmo fluxo de POST /presenca/registrar/:id_jogador, com o formato de resposta
// que a presença rápida do frontend espera.
exports.registrarPresenca = async (req, res) => {
  try {
    const resultado = await presencaService.registrarPresencaDoJogador({
      id_jogador: req.params.id,
      data: req.body.data,
      criado_por: req.usuario.id,
    });
    if (resultado.erro) {
      return res.status(resultado.erro.status).json({ erro: resultado.erro.mensagem });
    }
    const { jogador, presenca: novaPresenca, totalPresencas } = resultado;

    return res.status(200).json({
      sucesso: 'Presença registrada com sucesso.',
      jogador: {
        id: jogador.id,
        nome: jogador.nome,
        instagram: jogador.instagram,
        telefone: jogador.telefone,
        presencas_total: totalPresencas,
        patente: jogadorServices.calcularPatente(totalPresencas),
        data_presenca: dataHelpers.formatarParaExibicao(novaPresenca.data_presenca)
      }
    });
  } catch (err) {
    return responderErro(res, err, 'Erro ao registrar presença.');
  }
};
