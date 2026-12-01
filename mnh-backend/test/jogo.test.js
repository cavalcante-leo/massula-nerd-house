const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararAmbiente } = require('./helpers/ambiente');
const { hojeNoClube } = require('../src/helpers/data.helpers');

// Um ambiente por arquivo (ver helpers/ambiente.js).
let amb;
let token;
before(async () => {
  amb = await prepararAmbiente();
  token = amb.tokenSuperadmin();
});
after(async () => { await amb?.encerrar(); });

const CAMPOS_JOGO = [
  'ativo', 'atualizado_em', 'atualizado_por', 'config_campos', 'criado_em', 'criado_por',
  'descricao', 'id', 'imagem_url', 'nome', 'total_partidas',
];
const CAMPOS_NIVEL = [
  'ativo', 'atualizado_em', 'atualizado_por', 'criado_em', 'criado_por', 'id', 'id_jogo',
  'jogo', 'modelo', 'nivel',
];
const chaves = (o) => Object.keys(o).sort();

describe('jogo: respostas no envelope padrão', () => {
  let jogo;

  before(async () => {
    const r = await amb.req('POST', '/jogo/registrar', { nome: `Envelope jogo ${Date.now()}`, config_campos: [{ nome: 'pontos', tipo: 'numero' }] }, token);
    assert.equal(r.status, 201);
    jogo = r.json;
  });

  it('criar, obter, listar e atualizar devolvem o mesmo formato, com total_partidas', async () => {
    assert.deepEqual(chaves(jogo), CAMPOS_JOGO);
    assert.equal(jogo.total_partidas, 0);

    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-11-21T22:00:00Z' }, token);

    const obtido = (await amb.req('GET', `/jogo/listar/${jogo.id}`, undefined, token)).json;
    assert.deepEqual(chaves(obtido), CAMPOS_JOGO);
    assert.equal(obtido.total_partidas, 1);

    const daLista = (await amb.req('GET', '/jogo/listar', undefined, token)).json.find((j) => j.id === jogo.id);
    assert.deepEqual(chaves(daLista), CAMPOS_JOGO);
    assert.equal(daLista.total_partidas, 1);

    const atualizado = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { descricao: 'nova' }, token);
    assert.equal(atualizado.status, 200);
    assert.deepEqual(chaves(atualizado.json), CAMPOS_JOGO);
    assert.equal(atualizado.json.descricao, 'nova');
  });

  it('desativar e reativar devolvem o jogo; repetir responde 409 com erro', async () => {
    const des = await amb.req('PUT', `/jogo/desativar/${jogo.id}`, undefined, token);
    assert.equal(des.status, 200);
    assert.equal(des.json.ativo, false);
    assert.deepEqual((await amb.req('PUT', `/jogo/desativar/${jogo.id}`, undefined, token)).json, { erro: 'Jogo já está desativado.' });

    const rea = await amb.req('PUT', `/jogo/reativar/${jogo.id}`, undefined, token);
    assert.equal(rea.status, 200);
    assert.equal(rea.json.ativo, true);
    const reaDeNovo = await amb.req('PUT', `/jogo/reativar/${jogo.id}`, undefined, token);
    assert.equal(reaDeNovo.status, 409);
    assert.deepEqual(reaDeNovo.json, { erro: 'Jogo já está ativo.' });
  });
});

describe('jogo: imagem_url (capa)', () => {
  const CAPA = 'https://exemplo.com/capas/catan.jpg';
  const ERRO = { erro: 'imagem_url deve ser uma URL https ou null.' };
  let jogo;

  before(async () => {
    const r = await amb.req('POST', '/jogo/registrar', { nome: `Capa ${Date.now()}`, imagem_url: `  ${CAPA}  ` }, token);
    assert.equal(r.status, 201);
    jogo = r.json;
  });

  it('registrar aceita https e grava sem espaços; sem o campo, fica null', async () => {
    assert.equal(jogo.imagem_url, CAPA);
    const semCapa = (await amb.req('POST', '/jogo/registrar', { nome: `Sem capa ${Date.now()}` }, token)).json;
    assert.equal(semCapa.imagem_url, null);
  });

  it('recusa o que não é URL https, com 400', async () => {
    const invalidas = [
      'http://exemplo.com/a.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://usuario:senha@exemplo.com/a.jpg',
      'não é url',
      42,
      { url: CAPA },
    ];
    for (const imagem_url of invalidas) {
      const criar = await amb.req('POST', '/jogo/registrar', { nome: `Inválida ${Date.now()}`, imagem_url }, token);
      assert.equal(criar.status, 400, String(imagem_url));
      assert.deepEqual(criar.json, ERRO);
      const editar = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url }, token);
      assert.equal(editar.status, 400, String(imagem_url));
    }
    const obtido = (await amb.req('GET', `/jogo/listar/${jogo.id}`, undefined, token)).json;
    assert.equal(obtido.imagem_url, CAPA);
  });

  it('recusa mais de 500 caracteres; aceita exatamente 500', async () => {
    const base = 'https://exemplo.com/';
    const com500 = base + 'a'.repeat(500 - base.length);
    const longa = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url: `${com500}a` }, token);
    assert.equal(longa.status, 400);
    assert.deepEqual(longa.json, { erro: 'imagem_url deve ter no máximo 500 caracteres.' });
    const exata = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url: com500 }, token);
    assert.equal(exata.status, 200);
    assert.equal(exata.json.imagem_url, com500);
  });

  it('PUT sem o campo mantém a capa; null e "" limpam', async () => {
    await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url: CAPA }, token);
    const mantida = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { descricao: 'x' }, token);
    assert.equal(mantida.json.imagem_url, CAPA);
    const limpa = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url: null }, token);
    assert.equal(limpa.status, 200);
    assert.equal(limpa.json.imagem_url, null);
    await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url: CAPA }, token);
    const vazia = await amb.req('PUT', `/jogo/atualizar/${jogo.id}`, { imagem_url: '' }, token);
    assert.equal(vazia.json.imagem_url, null);
  });
});

describe('jogo: partidas_periodo na listagem', () => {
  // Setembro de 2018 só é usado aqui: o banco é compartilhado entre os arquivos de teste.
  let jogo;
  const daLista = async (q) => {
    const r = await amb.req('GET', `/jogo/listar${q ? `?${q}` : ''}`, undefined, token);
    assert.equal(r.status, 200, q);
    return r.json.find((j) => j.id === jogo.id);
  };

  before(async () => {
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Capa período ${Date.now()}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    for (const jogada_em of [
      '2018-09-01T00:30:00-03:00', // primeiro minuto do mês no clube
      '2018-09-15T20:00:00-03:00',
      '2018-09-30T23:30:00-03:00', // ainda setembro no clube (outubro em UTC)
      '2018-10-01T00:30:00-03:00', // outubro
    ]) {
      assert.equal((await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em }, token)).status, 201);
    }
  });

  it('com período, conta as partidas do período no fuso do clube; o total não muda', async () => {
    const setembro = await daLista('inicio=01/09/2018&fim=30/09/2018');
    assert.equal(setembro.partidas_periodo, 3);
    assert.equal(setembro.total_partidas, 4);
    assert.equal((await daLista('inicio=2018-10-01')).partidas_periodo, 1);
    assert.equal((await daLista('fim=2018-09-01')).partidas_periodo, 1);
    assert.equal((await daLista('inicio=2018-08-01&fim=2018-08-31')).partidas_periodo, 0);
  });

  it('periodo=mes_atual: igual a pedir do dia 01 até hoje do clube', async () => {
    const hoje = hojeNoClube();
    await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: new Date().toISOString() }, token);
    const nomeado = await daLista('periodo=mes_atual');
    const explicito = await daLista(`inicio=${hoje.slice(0, 8)}01&fim=${hoje}`);
    assert.equal(nomeado.partidas_periodo, explicito.partidas_periodo);
    assert.ok(nomeado.partidas_periodo >= 1);
    const r = await amb.req('GET', '/jogo/listar?periodo=mes_atual&fim=2018-09-30', undefined, token);
    assert.equal(r.status, 400);
  });

  it('sem período, o campo não sai', async () => {
    assert.deepEqual(Object.keys(await daLista()).sort(), CAMPOS_JOGO);
  });

  it('período inválido ou invertido responde 400', async () => {
    for (const q of ['inicio=2018-02-31', 'fim=xx', 'inicio=2018-09-01T00:00:00Z', 'inicio=2018-10-01&fim=2018-09-01']) {
      const r = await amb.req('GET', `/jogo/listar?${q}`, undefined, token);
      assert.equal(r.status, 400, q);
      assert.deepEqual(Object.keys(r.json), ['erro']);
    }
  });
});

describe('nível do jogo: respostas no envelope padrão', () => {
  let jogo;
  let nivel;

  before(async () => {
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Envelope nível ${Date.now()}` }, token)).json;
    const r = await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 2, modelo: 'Avançado' }, token);
    assert.equal(r.status, 201);
    nivel = r.json;
  });

  it('criar, obter, listar e atualizar devolvem o nível com o jogo', async () => {
    assert.deepEqual(chaves(nivel), CAMPOS_NIVEL);
    assert.deepEqual(nivel.jogo, { id: jogo.id, nome: jogo.nome });

    assert.deepEqual(chaves((await amb.req('GET', `/nivel-jogo/${nivel.id}`, undefined, token)).json), CAMPOS_NIVEL);
    const lista = (await amb.req('GET', `/nivel-jogo/jogo/${jogo.id}`, undefined, token)).json;
    assert.deepEqual(lista.map(chaves), [CAMPOS_NIVEL]);

    const atualizado = await amb.req('PUT', `/nivel-jogo/atualizar/${nivel.id}`, { modelo: 'Expert' }, token);
    assert.equal(atualizado.status, 200);
    assert.deepEqual(chaves(atualizado.json), CAMPOS_NIVEL);
    assert.equal(atualizado.json.modelo, 'Expert');
  });

  it('desativar e reativar devolvem o nível; repetir responde 409 com erro', async () => {
    const des = await amb.req('PUT', `/nivel-jogo/desativar/${nivel.id}`, undefined, token);
    assert.equal(des.status, 200);
    assert.equal(des.json.ativo, false);
    assert.deepEqual(Object.keys((await amb.req('PUT', `/nivel-jogo/desativar/${nivel.id}`, undefined, token)).json), ['erro']);

    const rea = await amb.req('PUT', `/nivel-jogo/reativar/${nivel.id}`, undefined, token);
    assert.equal(rea.status, 200);
    assert.equal(rea.json.ativo, true);
  });
});

describe('nível do jogo: ativo só pelas rotas próprias', () => {
  it('PUT com ativo responde 400 e não desativa nível com jogador vinculado', async () => {
    const sufixo = Date.now();
    const jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Trava nível ${sufixo}` }, token)).json;
    const nivel = (await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token)).json;
    const jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Trava ${sufixo}` }, token)).json;
    assert.equal((await amb.req('PUT', `/jogador-nivel/jogador/${jogador.id}/jogo/${jogo.id}`, { nivel: 1 }, token)).status, 200);

    const r = await amb.req('PUT', `/nivel-jogo/atualizar/${nivel.id}`, { ativo: false }, token);
    assert.equal(r.status, 400);
    assert.match(r.json.erro, /desativar/);
    assert.equal((await amb.req('GET', `/nivel-jogo/${nivel.id}`, undefined, token)).json.ativo, true);

    // A rota própria continua aplicando a trava.
    assert.equal((await amb.req('PUT', `/nivel-jogo/desativar/${nivel.id}`, undefined, token)).status, 409);
  });
});
