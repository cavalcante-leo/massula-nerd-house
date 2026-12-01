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

const CAMPOS_JOGADOR = [
  'ativo', 'atualizado_em', 'atualizado_por', 'criado_em', 'criado_por', 'id', 'instagram',
  'nome', 'patente', 'telefone', 'total_presencas', 'ultima_presenca', 'presenca_hoje',
].sort();

describe('jogador: respostas no envelope padrão', () => {
  let jogador;

  before(async () => {
    const r = await amb.req('POST', '/jogador/registrar', { nome: `Envelope ${Date.now()}`, telefone: '81999990000' }, token);
    assert.equal(r.status, 201);
    jogador = r.json;
  });

  it('criar, obter, listar e atualizar devolvem o mesmo formato, sem sucesso', async () => {
    assert.deepEqual(Object.keys(jogador).sort(), CAMPOS_JOGADOR);
    assert.equal(jogador.total_presencas, 0);
    assert.equal(jogador.patente, 1);

    const obtido = (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;
    assert.deepEqual(Object.keys(obtido).sort(), CAMPOS_JOGADOR);

    const lista = (await amb.req('GET', '/jogador/listar', undefined, token)).json;
    assert.deepEqual(Object.keys(lista.find((j) => j.id === jogador.id)).sort(), CAMPOS_JOGADOR);

    const atualizado = await amb.req('PUT', `/jogador/atualizar/${jogador.id}`, { instagram: '@envelope' }, token);
    assert.equal(atualizado.status, 200);
    assert.deepEqual(Object.keys(atualizado.json).sort(), CAMPOS_JOGADOR);
    assert.equal(atualizado.json.instagram, '@envelope');
  });

  it('o total de presenças aparece no detalhe e na atualização', async () => {
    await amb.req('POST', `/presenca/registrar/${jogador.id}`, { data: '01/06/2026' }, token);
    assert.equal((await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json.total_presencas, 1);
    const atualizado = (await amb.req('PUT', `/jogador/atualizar/${jogador.id}`, { nome: jogador.nome }, token)).json;
    assert.equal(atualizado.total_presencas, 1);
  });

  it('desativar e reativar devolvem o jogador; repetir responde 409 com erro', async () => {
    const des = await amb.req('PUT', `/jogador/desativar/${jogador.id}`, undefined, token);
    assert.equal(des.status, 200);
    assert.equal(des.json.ativo, false);
    assert.deepEqual(Object.keys(des.json).sort(), CAMPOS_JOGADOR);

    const desDeNovo = await amb.req('PUT', `/jogador/desativar/${jogador.id}`, undefined, token);
    assert.equal(desDeNovo.status, 409);
    assert.deepEqual(desDeNovo.json, { erro: 'Jogador já está desativado.' });

    const rea = await amb.req('PUT', `/jogador/reativar/${jogador.id}`, undefined, token);
    assert.equal(rea.status, 200);
    assert.equal(rea.json.ativo, true);
    assert.deepEqual((await amb.req('PUT', `/jogador/reativar/${jogador.id}`, undefined, token)).json, { erro: 'Jogador já está ativo.' });
  });

  it('inexistente responde 404 com erro', async () => {
    for (const [m, url] of [['GET', '/jogador/listar/999999'], ['PUT', '/jogador/atualizar/999999'], ['PUT', '/jogador/desativar/999999']]) {
      const r = await amb.req(m, url, m === 'PUT' ? {} : undefined, token);
      assert.equal(r.status, 404, url);
      assert.ok(r.json.erro);
    }
  });
});

describe('jogador: ultima_presenca', () => {
  let jogador;
  const presenca = (data) => amb.req('POST', `/presenca/registrar/${jogador.id}`, { data }, token);
  const naLista = async () => (await amb.req('GET', '/jogador/listar', undefined, token)).json.find((j) => j.id === jogador.id);
  const noDetalhe = async () => (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;

  before(async () => {
    jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Última ${Date.now()}` }, token)).json;
  });

  it('sem presença: null no cadastro, na lista e no detalhe', async () => {
    assert.equal(jogador.ultima_presenca, null);
    assert.equal((await naLista()).ultima_presenca, null);
    assert.equal((await noDetalhe()).ultima_presenca, null);
  });

  it('é a data mais recente (AAAA-MM-DD), não a última registrada', async () => {
    assert.equal((await presenca('15/03/2026')).status, 201);
    assert.equal((await presenca('02/01/2026')).status, 201);
    assert.equal((await naLista()).ultima_presenca, '2026-03-15');
    const detalhe = await noDetalhe();
    assert.equal(detalhe.ultima_presenca, '2026-03-15');
    assert.equal(detalhe.total_presencas, 2);
  });

  it('presença removida não conta', async () => {
    const lista = (await amb.req('GET', `/presenca/listar?id_jogador=${jogador.id}`, undefined, token)).json;
    const marco = lista.find((p) => p.data_presenca === '2026-03-15');
    assert.equal((await amb.req('DELETE', `/presenca/remover/${marco.id}`, undefined, token)).status, 204);
    assert.equal((await naLista()).ultima_presenca, '2026-01-02');
    assert.equal((await noDetalhe()).ultima_presenca, '2026-01-02');
  });
});

describe('jogador: presenca_hoje', () => {
  let jogador;
  const naLista = async () => (await amb.req('GET', '/jogador/listar', undefined, token)).json.find((j) => j.id === jogador.id);
  const noDetalhe = async () => (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;
  // "Hoje" e "ontem" no fuso do clube, como o servidor calcula.
  const hoje = hojeNoClube();
  const ontem = hojeNoClube(new Date(Date.now() - 24 * 60 * 60 * 1000));

  before(async () => {
    jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Hoje ${Date.now()}` }, token)).json;
  });

  it('null no cadastro e com presença só de ontem', async () => {
    assert.equal(jogador.presenca_hoje, null);
    assert.equal((await amb.req('POST', `/presenca/registrar/${jogador.id}`, { data: ontem }, token)).status, 201);
    assert.equal((await naLista()).presenca_hoje, null);
    assert.equal((await noDetalhe()).presenca_hoje, null);
  });

  it('registrar hoje traz { id } da presença; remover volta a null', async () => {
    const r = await amb.req('POST', `/presenca/registrar/${jogador.id}`, { data: hoje }, token);
    assert.equal(r.status, 201);
    assert.deepEqual((await naLista()).presenca_hoje, { id: r.json.id });
    assert.deepEqual((await noDetalhe()).presenca_hoje, { id: r.json.id });

    assert.equal((await amb.req('DELETE', `/presenca/remover/${r.json.id}`, undefined, token)).status, 204);
    assert.equal((await naLista()).presenca_hoje, null);
    assert.equal((await noDetalhe()).presenca_hoje, null);
  });
});
