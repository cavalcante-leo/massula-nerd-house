const { fn, col, literal } = require('sequelize');
const { Jogo, Partida, sequelize } = require('../models');
const { paraDataBanco, intervaloDoPeriodo } = require('../../helpers/data.helpers');
const jogoServices = require('../services/jogo.service');
const { responderErro } = require('../../helpers/erros');

const validarConfigCampos = (config) => {
  if (!Array.isArray(config)) return 'config_campos deve ser um array.';
  for (const campo of config) {
    if (!campo || typeof campo.nome !== 'string' || !campo.nome.trim()) {
      return 'Cada campo de config_campos deve ter um "nome" não vazio.';
    }
    if (!['texto', 'numero', 'booleano'].includes(campo.tipo)) {
      return 'O "tipo" de cada campo deve ser "texto", "numero" ou "booleano".';
    }
  }
  return null;
};

const IMAGEM_URL_MAX = 500;

// Capa do jogo: URL externa, só https (bloqueia javascript:/data: e conteúdo misto).
// null ou "" limpa a capa. Retorna { valor } ou { erro }.
const validarImagemUrl = (valor) => {
  if (valor === null || valor === '') return { valor: null };
  if (typeof valor !== 'string') return { erro: 'imagem_url deve ser uma URL https ou null.' };
  const texto = valor.trim();
  if (texto.length > IMAGEM_URL_MAX) {
    return { erro: `imagem_url deve ter no máximo ${IMAGEM_URL_MAX} caracteres.` };
  }
  let url;
  try {
    url = new URL(texto);
  } catch {
    return { erro: 'imagem_url deve ser uma URL https ou null.' };
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    return { erro: 'imagem_url deve ser uma URL https ou null.' };
  }
  return { valor: texto };
};

// Formato único do jogo em todas as respostas: as colunas + total de partidas registradas.
const responderJogo = async (res, status, jogo) => {
  const totalPartidas = await Partida.count({ where: { id_jogo: jogo.id } });
  return res.status(status).json({ ...jogo.toJSON(), total_partidas: totalPartidas });
};

// CREATE
exports.registrar = async (req, res) => {
  try {
    const { nome, descricao, config_campos, imagem_url } = req.body;
    const criado_por = req.usuario.id;

    if (!nome || !nome.trim()) {
      return res.status(400).json({ erro: 'Nome do jogo é obrigatório.' });
    }

    if (config_campos !== undefined) {
      const erroConfig = validarConfigCampos(config_campos);
      if (erroConfig) return res.status(400).json({ erro: erroConfig });
    }

    const imagem = imagem_url !== undefined ? validarImagemUrl(imagem_url) : { valor: null };
    if (imagem.erro) return res.status(400).json({ erro: imagem.erro });

    const jogo = await Jogo.create({
      nome,
      descricao,
      imagem_url: imagem.valor,
      config_campos: config_campos !== undefined ? config_campos : [],
      ativo: true,
      criado_por,
    });

    return res.status(201).json({ ...jogo.toJSON(), total_partidas: 0 });
  } catch (err) {
    return responderErro(res, err, 'Erro ao registrar jogo.');
  }
};

// Partidas ativas do jogo no período (para o "N no mês" das capas), no mesmo GROUP BY do
// total. Os limites são Dates do servidor (intervaloDoPeriodo), passados por escape.
const partidasNoPeriodo = ({ desde, ateExclusivo }) => {
  const cond = ['"partidas"."ativo" = true'];
  if (desde) cond.push(`"partidas"."jogada_em" >= ${sequelize.escape(desde.toISOString())}::timestamptz`);
  if (ateExclusivo) cond.push(`"partidas"."jogada_em" < ${sequelize.escape(ateExclusivo.toISOString())}::timestamptz`);
  return literal(`COUNT("partidas"."id") FILTER (WHERE ${cond.join(' AND ')})`);
};

// GET all
exports.listar = async (req, res) => {
  try {
    // inicio/fim opcionais: só dias, no fuso do clube, com o dia final inteiro (como no
    // dashboard). Com algum dos dois, cada jogo traz também `partidas_periodo`.
    const { inicio, fim } = req.query;
    const diaInicio = inicio ? paraDataBanco(inicio) : null;
    const diaFim = fim ? paraDataBanco(fim) : null;
    if ((inicio && !diaInicio) || (fim && !diaFim)) {
      return res.status(400).json({ erro: 'inicio/fim inválidos. Use dd/mm/aaaa ou AAAA-MM-DD.' });
    }
    if (diaInicio && diaFim && diaInicio > diaFim) {
      return res.status(400).json({ erro: 'inicio deve ser anterior ou igual a fim.' });
    }
    const periodo = diaInicio || diaFim
      ? intervaloDoPeriodo(diaInicio ?? undefined, diaFim ?? undefined)
      : null;

    const where = {};
    if (req.query.ativo === 'true' || req.query.ativo === '1') {
      where.ativo = true;
    } else if (req.query.ativo === 'false' || req.query.ativo === '0') {
      where.ativo = false;
    }

    const jogos = await Jogo.findAll({
      where,
      attributes: {
        include: [
          [fn('COUNT', col('partidas.id')), 'total_partidas'],
          ...(periodo ? [[partidasNoPeriodo(periodo), 'partidas_periodo']] : []),
        ],
      },
      include: [{ model: Partida, as: 'partidas', attributes: [], required: false }],
      group: ['Jogo.id'],
      order: [['nome', 'ASC']],
      subQuery: false,
    });

    return res.status(200).json(jogos.map((j) => {
      const obj = j.toJSON();
      const jogo = { ...obj, total_partidas: Number(obj.total_partidas) || 0 };
      if (periodo) jogo.partidas_periodo = Number(obj.partidas_periodo) || 0;
      return jogo;
    }));
  } catch (err) {
    return responderErro(res, err, 'Erro ao listar jogos.');
  }
};

// GET by ID
exports.obterPorID = async (req, res) => {
  try {
    const { id } = req.params;
    const jogo = await jogoServices.encontrarJogo(id);

    if (!jogo) {
      return res.status(404).json({ erro: 'Jogo não encontrado.' });
    }

    return await responderJogo(res, 200, jogo);
  } catch (err) {
    return responderErro(res, err, 'Erro ao buscar jogo.');
  }
};

// UPDATE
exports.atualizar = async (req, res) => {
  try {
    const { nome, descricao, config_campos, imagem_url } = req.body;
    const { id } = req.params;
    const atualizado_por = req.usuario.id;
    const jogo = await jogoServices.encontrarJogo(id);

    if (!jogo) {
      return res.status(404).json({ erro: 'Jogo não encontrado.' });
    }

    if (config_campos !== undefined) {
      const erroConfig = validarConfigCampos(config_campos);
      if (erroConfig) return res.status(400).json({ erro: erroConfig });
    }

    const imagem = imagem_url !== undefined ? validarImagemUrl(imagem_url) : null;
    if (imagem?.erro) return res.status(400).json({ erro: imagem.erro });

    if (nome !== undefined) jogo.nome = nome;
    if (descricao !== undefined) jogo.descricao = descricao;
    if (config_campos !== undefined) jogo.config_campos = config_campos;
    if (imagem) jogo.imagem_url = imagem.valor;

    jogo.atualizado_por = atualizado_por;
    await jogo.save();

    return await responderJogo(res, 200, jogo);
  } catch (err) {
    return responderErro(res, err, 'Erro ao atualizar jogo.');
  }
};

// SOFT DELETE
exports.desativar = async (req, res) => {
  try {
    const { id } = req.params;
    const jogo = await jogoServices.encontrarJogo(id);

    if (!jogo) {
      return res.status(404).json({ erro: 'Jogo não encontrado.' });
    }

    if (jogo.ativo) {
      jogo.ativo = false;
      jogo.atualizado_por = req.usuario.id;
      await jogo.save();
      return await responderJogo(res, 200, jogo);
    } else {
      return res.status(409).json({ erro: 'Jogo já está desativado.' });
    }
  } catch (err) {
    return responderErro(res, err, 'Erro ao desativar jogo.');
  }
};

// REATIVAR
exports.reativar = async (req, res) => {
  try {
    const { id } = req.params;
    const jogo = await jogoServices.encontrarJogo(id);

    if (!jogo) {
      return res.status(404).json({ erro: 'Jogo não encontrado.' });
    }

    if (!jogo.ativo) {
      jogo.ativo = true;
      jogo.atualizado_por = req.usuario.id;
      await jogo.save();
      return await responderJogo(res, 200, jogo);
    } else {
      return res.status(409).json({ erro: 'Jogo já está ativo.' });
    }
  } catch (err) {
    return responderErro(res, err, 'Erro ao reativar jogo.');
  }
};
