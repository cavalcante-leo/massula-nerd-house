const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararAmbiente } = require('./helpers/ambiente');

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
