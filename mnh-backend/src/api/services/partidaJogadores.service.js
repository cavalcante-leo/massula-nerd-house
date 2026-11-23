const {
  PartidaResultado, Jogador, JogadorNivelJogo, NivelJogo,
} = require('../models');
const { ErroDominio } = require('../../helpers/erros');
const { ehIdValido } = require('../middlewares/validarIds');
const jogadorNivelService = require('./jogadorNivel.service');

// Limite de participantes por partida no POST com a lista: barra corpos abusivos, que
// fariam a transação segurar conexão e locks por muito tempo.
const MAX_PARTICIPANTES = 100;

const encontrarParticipante = async (id_partida, id_jogador, transaction = null) => {
  return await PartidaResultado.findOne({ where: { id_partida, id_jogador }, transaction });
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

/**
 * Confere `estatisticas` contra o `config_campos` do jogo. Devolve a mensagem de erro ou
 * null. Campos fora do config_campos não são checados.
 */
const validarEstatisticas = (configCampos, estatisticas) => {
  if (estatisticas === undefined || estatisticas === null) return null;
  if (typeof estatisticas !== 'object' || Array.isArray(estatisticas)) {
    return 'estatisticas deve ser um objeto.';
  }
  for (const campo of configCampos) {
    const valor = estatisticas[campo.nome];
    if (valor === undefined || valor === null) continue;
    if (campo.tipo === 'numero' && typeof valor !== 'number') {
      return `O campo "${campo.nome}" deve ser numérico.`;
    }
    if (campo.tipo === 'booleano' && typeof valor !== 'boolean') {
      return `O campo "${campo.nome}" deve ser booleano (true/false).`;
    }
    if (campo.tipo === 'texto' && typeof valor !== 'string') {
      return `O campo "${campo.nome}" deve ser texto.`;
    }
  }
  return null;
};

/**
 * Formato dos dados de um participante (sem banco). Lança ErroDominio(400).
 * `configCampos`: o config_campos do jogo; sem ele, `estatisticas` não é checado.
 */
const validarCamposParticipante = (dados, configCampos = null) => {
  const { posicao_final, vencedor, estatisticas } = dados;
  if (posicao_final !== undefined && posicao_final !== null) {
    if (!Number.isInteger(Number(posicao_final)) || Number(posicao_final) < 1) {
      throw new ErroDominio(400, 'posicao_final deve ser inteiro >= 1.');
    }
  }
  if (vencedor !== undefined && typeof vencedor !== 'boolean') {
    throw new ErroDominio(400, 'vencedor deve ser true ou false.');
  }
  if (configCampos) {
    const erro = validarEstatisticas(configCampos, estatisticas);
    if (erro) throw new ErroDominio(400, erro);
  }
};

/**
 * Regras de banco para o jogador entrar numa partida do jogo: precisa existir (404) e ter
 * nível cadastrado no jogo (400). Lança ErroDominio.
 */
const exigirJogadorApto = async (id_jogador, id_jogo, transaction = null) => {
  const jogador = await Jogador.findByPk(id_jogador, { attributes: ['id'], transaction });
  if (!jogador) throw new ErroDominio(404, 'Jogador não encontrado.');
  const nivel = await jogadorNivelService.encontrarNivel(id_jogador, id_jogo, transaction);
  if (!nivel) {
    throw new ErroDominio(400, `Jogador ${id_jogador} não possui nível cadastrado para o jogo ${id_jogo}. Cadastre o nível em PUT /api/jogador-nivel/jogador/${id_jogador}/jogo/${id_jogo} antes de adicioná-lo à partida.`);
  }
};

// Reescreve a mensagem do ErroDominio com um prefixo (qual participante falhou).
const comPrefixo = (prefixo, fn) => {
  try {
    fn();
  } catch (err) {
    if (err instanceof ErroDominio) throw new ErroDominio(err.status, `${prefixo}: ${err.message}`);
    throw err;
  }
};

/**
 * Formato da lista `participantes` do POST de partida (sem banco): lista de objetos com
 * `id_jogador` válido, campos válidos e sem jogador repetido. Lança ErroDominio(400).
 * As estatísticas são checadas depois, com o config_campos do jogo.
 */
const validarListaParticipantes = (lista) => {
  if (!Array.isArray(lista)) throw new ErroDominio(400, 'participantes deve ser uma lista.');
  if (lista.length > MAX_PARTICIPANTES) {
    throw new ErroDominio(400, `Uma partida aceita no máximo ${MAX_PARTICIPANTES} participantes.`);
  }
  const vistos = new Set();
  const repetidos = new Set();
  lista.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new ErroDominio(400, `participantes[${i}] deve ser um objeto.`);
    }
    if (!ehIdValido(String(item.id_jogador))) {
      throw new ErroDominio(400, `participantes[${i}].id_jogador deve ser um inteiro positivo.`);
    }
    comPrefixo(`participantes[${i}]`, () => validarCamposParticipante(item));
    const id = Number(item.id_jogador);
    if (vistos.has(id)) repetidos.add(id);
    vistos.add(id);
  });
  if (repetidos.size) {
    throw new ErroDominio(400, `Jogador repetido na partida: ${[...repetidos].join(', ')}.`);
  }
};

// Estatísticas de cada participante contra o config_campos do jogo. Lança ErroDominio(400).
const validarEstatisticasDaLista = (lista, configCampos) => {
  lista.forEach((item, i) => {
    comPrefixo(`participantes[${i}]`, () => validarCamposParticipante({ estatisticas: item.estatisticas }, configCampos));
  });
};

/**
 * Versão em lote de exigirJogadorApto, para a criação com participantes: duas consultas
 * para a lista toda, e o erro cita todos os ids com problema de uma vez.
 */
const exigirJogadoresAptos = async (ids, id_jogo, transaction = null) => {
  const existentes = new Set((await Jogador.findAll({
    where: { id: ids }, attributes: ['id'], transaction,
  })).map((j) => j.id));
  const inexistentes = ids.filter((id) => !existentes.has(id));
  if (inexistentes.length) {
    throw new ErroDominio(404, `Jogador não encontrado: ${inexistentes.join(', ')}.`);
  }

  const comNivel = new Set((await JogadorNivelJogo.findAll({
    where: { id_jogador: ids },
    attributes: ['id_jogador'],
    include: [{ model: NivelJogo, as: 'nivelJogo', attributes: [], where: { id_jogo } }],
    transaction,
  })).map((v) => v.id_jogador));
  const semNivel = ids.filter((id) => !comNivel.has(id));
  if (semNivel.length) {
    throw new ErroDominio(400, `Jogadores sem nível cadastrado para o jogo ${id_jogo}: ${semNivel.join(', ')}. Cadastre o nível em PUT /api/jogador-nivel/jogador/:id_jogador/jogo/${id_jogo} antes.`);
  }
};

// `transaction` opcional: a criação de partida com participantes grava tudo numa só.
const adicionarParticipante = async (id_partida, id_jogador, dados = {}, transaction = null) => {
  const existe = await encontrarParticipante(id_partida, id_jogador, transaction);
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
  }, { transaction });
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
  validarEstatisticas,
  validarCamposParticipante,
  validarListaParticipantes,
  validarEstatisticasDaLista,
  exigirJogadorApto,
  exigirJogadoresAptos,
  adicionarParticipante,
  atualizarParticipante,
  removerParticipante,
};
