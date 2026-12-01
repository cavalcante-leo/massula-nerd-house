const { JogadorPresenca, Jogador, sequelize } = require('../models');
const { Op, UniqueConstraintError, fn, col, literal } = require('sequelize');
const dataHelpers = require('../../helpers/data.helpers');
const jogadorService = require('./jogador.service');
const { ErroDominio } = require('../../helpers/erros');

// Presença removida fica com ativo = false (soft delete) e não conta para total nem patente.
const contarPresencasPorJogador = async (id_jogador, transaction = null) => {
  return await JogadorPresenca.count({ where: { id_jogador, ativo: true }, transaction });
};

// id da presença ativa de hoje (no fuso do clube) entre as linhas agregadas, ou NULL.
// `noJoin`: true quando a presença entra pelo include `presencas` do jogador (colunas
// qualificadas pelo alias). Nenhum texto de fora entra no SQL: o alias é fixo e a data,
// que vem de hojeNoClube(), ainda passa por escape.
const idDaPresencaDeHoje = ({ noJoin = false } = {}) => {
  const p = noJoin ? '"presencas".' : '';
  const hoje = sequelize.escape(dataHelpers.hojeNoClube());
  return fn('MAX', literal(`CASE WHEN ${p}"data_presenca" = ${hoje} THEN ${p}"id" END`));
};

// Resumo das presenças ativas de um jogador, numa consulta só: total, a data mais recente
// (AAAA-MM-DD, ou null se nunca veio) e o id da presença de hoje (ou null).
// Mesmo critério do `GET /jogador/listar`.
const resumoDePresencasDoJogador = async (id_jogador, transaction = null) => {
  const resumo = await JogadorPresenca.findOne({
    where: { id_jogador, ativo: true },
    attributes: [
      [fn('COUNT', col('id')), 'total'],
      [fn('MAX', col('data_presenca')), 'ultima'],
      [idDaPresencaDeHoje(), 'id_hoje'],
    ],
    raw: true,
    transaction,
  });
  return {
    total: Number(resumo?.total) || 0,
    ultima: resumo?.ultima ?? null,
    idHoje: resumo?.id_hoje ?? null,
  };
};

const verificarPresencaNaData = async (id_jogador, data_presenca, transaction = null) => {
  const presenca = await JogadorPresenca.findOne({
    where: { id_jogador, data_presenca, ativo: true },
    transaction,
  });
  return !!presenca;
};

const registrarNovaPresenca = async (id_jogador, data_presenca, criado_por, transaction = null) => {
  return await JogadorPresenca.create({ id_jogador, data_presenca, criado_por }, { transaction });
};

const ERRO_PRESENCA_DUPLICADA = { status: 409, mensagem: 'Presença já registrada para essa data.' };

/**
 * Fluxo completo de registro de presença, usado pelas duas rotas que registram presença.
 * Validações sem banco acontecem antes de abrir a transação; a transação é gerenciada
 * (commit/rollback automáticos), então nenhum retorno antecipado deixa conexão presa no pool.
 *
 * Retorna `{ erro: { status, mensagem } }` ou `{ jogador, presenca, totalPresencas }`.
 */
const registrarPresencaDoJogador = async ({ id_jogador, data, criado_por }) => {
  // Sem `data`: hoje no fuso do clube, pelo relógio do servidor (o "Marcar" da lista não
  // depende do relógio do navegador). Com `data`: dd/mm/aaaa ou AAAA-MM-DD, sempre uma data real.
  const dataPresenca = data === undefined || data === null
    ? dataHelpers.hojeNoClube()
    : dataHelpers.paraDataBanco(data);
  if (!dataPresenca) {
    return { erro: { status: 400, mensagem: 'Data inválida. Use dd/mm/aaaa ou AAAA-MM-DD.' } };
  }
  if (dataPresenca > dataHelpers.hojeNoClube()) {
    return { erro: { status: 400, mensagem: 'Não é possível registrar presença em data futura.' } };
  }

  try {
    return await sequelize.transaction(async (transaction) => {
      const jogador = await jogadorService.encontrarJogador(id_jogador, transaction);
      if (!jogador) {
        return { erro: { status: 404, mensagem: 'Jogador não encontrado.' } };
      }
      // O índice único (jogador, data) inclui as presenças removidas: registrar de novo
      // num dia removido reativa a linha em vez de inserir. O lock serializa registros
      // simultâneos do mesmo dia (o segundo vê a linha já ativa e recebe 409).
      const existente = await JogadorPresenca.findOne({
        where: { id_jogador, data_presenca: dataPresenca },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (existente?.ativo) {
        return { erro: ERRO_PRESENCA_DUPLICADA };
      }
      const presenca = existente
        ? await existente.update({ ativo: true, atualizado_por: criado_por }, { transaction })
        : await registrarNovaPresenca(id_jogador, dataPresenca, criado_por, transaction);
      const totalPresencas = await contarPresencasPorJogador(id_jogador, transaction);
      return { jogador, presenca, totalPresencas };
    });
  } catch (err) {
    // Duas requisições simultâneas para o mesmo dia: a segunda bate no índice único.
    if (err instanceof UniqueConstraintError) return { erro: ERRO_PRESENCA_DUPLICADA };
    throw err;
  }
};

// `inicio`/`fim`: strings AAAA-MM-DD (inclusivas) ou null para não limitar.
// `id_jogador` opcional: só as presenças desse jogador.
const listarPresencasPorPeriodo = async (inicio, fim, id_jogador = null) => {
  const periodo = {};
  if (inicio) periodo[Op.gte] = inicio;
  if (fim) periodo[Op.lte] = fim;
  return await JogadorPresenca.findAll({
    where: {
      ativo: true,
      ...(id_jogador ? { id_jogador } : {}),
      ...(Object.getOwnPropertySymbols(periodo).length ? { data_presenca: periodo } : {}),
    },
    include: [{ model: Jogador, as: 'jogador', attributes: ['id', 'nome'] }],
    order: [['data_presenca', 'ASC']],
  });
};

// Soft delete: a presença sai da contagem e da patente, mas a linha fica (auditoria) e
// pode ser reativada registrando o mesmo dia de novo.
const removerPresenca = async (id, atualizado_por) => {
  return await sequelize.transaction(async (transaction) => {
    const presenca = await JogadorPresenca.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!presenca || !presenca.ativo) throw new ErroDominio(404, 'Presença não encontrada.');
    return await presenca.update({ ativo: false, atualizado_por }, { transaction });
  });
};

module.exports = {
  removerPresenca,
  contarPresencasPorJogador,
  resumoDePresencasDoJogador,
  idDaPresencaDeHoje,
  verificarPresencaNaData,
  registrarNovaPresenca,
  registrarPresencaDoJogador,
  listarPresencasPorPeriodo,
};
