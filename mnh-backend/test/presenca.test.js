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

const registrar = (idJogador, data) => amb.req('POST', `/presenca/registrar/${idJogador}`, { data }, token);

describe('registro de presença', () => {
  let jogador;

  before(async () => {
    jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Presença ${Date.now()}` }, token)).json;
  });

  it('erros de validação não prendem conexões do pool', async () => {
    // O pool tem 5 conexões; antes da correção, a 6ª requisição derrubava o processo.
    for (let i = 0; i < 8; i += 1) {
      assert.equal((await registrar(jogador.id, 'data-invalida')).status, 400);
    }
    for (const data of ['01/01/2999', '2999-01-01', '31/02/2026', '2026-02-31', 20261110]) {
      assert.equal((await registrar(jogador.id, data)).status, 400, String(data));
    }
    assert.equal((await amb.req('GET', '/jogador/listar', undefined, token)).status, 200);
  });

  it('sem data registra hoje no fuso do clube; "" continua inválida', async () => {
    const semData = await amb.req('POST', `/presenca/registrar/${jogador.id}`, {}, token);
    assert.equal(semData.status, 201);
    assert.equal(semData.json.data_presenca, hojeNoClube());
    const detalhe = (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;
    assert.deepEqual(detalhe.presenca_hoje, { id: semData.json.id });
    // O resumo da resposta já vem igual ao do jogador: a linha da lista não fica velha.
    assert.deepEqual(semData.json.jogador.presenca_hoje, { id: semData.json.id });
    assert.equal(semData.json.jogador.ultima_presenca, hojeNoClube());
    assert.equal(semData.json.jogador.total_presencas, detalhe.total_presencas);

    const deNovo = await amb.req('POST', `/presenca/registrar/${jogador.id}`, { data: null }, token);
    assert.equal(deNovo.status, 409);
    assert.equal((await registrar(jogador.id, '')).status, 400);

    assert.equal((await amb.req('DELETE', `/presenca/remover/${semData.json.id}`, undefined, token)).status, 204);
  });

  it('jogador inexistente responde 404 sem prender conexão', async () => {
    for (let i = 0; i < 6; i += 1) {
      assert.equal((await registrar(999999, '01/01/2026')).status, 404);
    }
  });

  it('responde 201 com a presença e o resumo do jogador; rejeita duplicada', async () => {
    const r = await registrar(jogador.id, '10/11/2026');
    assert.equal(r.status, 201);
    assert.equal(r.json.sucesso, undefined);
    assert.equal(r.json.id_jogador, jogador.id);
    assert.equal(r.json.data_presenca, '2026-11-10');
    assert.equal(r.json.ativo, true);
    assert.deepEqual(r.json.jogador, {
      id: jogador.id,
      nome: jogador.nome,
      total_presencas: 1,
      patente: 1,
      ultima_presenca: '2026-11-10',
      presenca_hoje: hojeNoClube() === '2026-11-10' ? { id: r.json.id } : null,
    });

    const dup = await registrar(jogador.id, '10/11/2026');
    assert.equal(dup.status, 409);
    assert.deepEqual(Object.keys(dup.json), ['erro']);
  });

  it('aceita AAAA-MM-DD (input date) e grava o mesmo dia', async () => {
    const r = await registrar(jogador.id, '2026-11-11');
    assert.equal(r.status, 201);
    const [linhas] = await amb.sequelize.query(
      "SELECT data_presenca::text AS dia FROM jogador_presenca WHERE id_jogador = :id AND data_presenca = '2026-11-11'",
      { replacements: { id: jogador.id } },
    );
    assert.equal(linhas.length, 1);
    assert.equal((await registrar(jogador.id, '11/11/2026')).status, 409);
  });

  it('a rota duplicada /jogador/registrarPresenca não existe mais', async () => {
    const r = await amb.req('POST', `/jogador/registrarPresenca/${jogador.id}`, { data: '12/11/2026' }, token);
    assert.equal(r.status, 404);
  });

  it('listar filtra pelo dia exato, em dd/mm/aaaa ou AAAA-MM-DD', async () => {
    for (const [inicio, fim] of [['2026-11-11', '2026-11-11'], ['11/11/2026', '11/11/2026']]) {
      const r = await amb.req('GET', `/presenca/listar?inicio=${inicio}&fim=${fim}`, undefined, token);
      assert.equal(r.status, 200);
      const doJogador = r.json.filter((p) => p.id_jogador === jogador.id);
      assert.deepEqual(doJogador.map((p) => p.data_presenca), ['2026-11-11']);
    }
    const invalida = await amb.req('GET', '/presenca/listar?inicio=2026-02-31', undefined, token);
    assert.equal(invalida.status, 400);
  });

  it('registros simultâneos no mesmo dia: um 201 e o resto 409, nunca 500', async () => {
    const respostas = await Promise.all(Array.from({ length: 4 }, () => registrar(jogador.id, '12/11/2026')));
    const status = respostas.map((r) => r.status).sort();
    assert.deepEqual(status, [201, 409, 409, 409]);
  });
});

describe('presenças inativas (removidas) não contam', () => {
  let jogador;

  before(async () => {
    jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Inativas ${Date.now()}` }, token)).json;
    for (const data of ['01/10/2026', '02/10/2026']) {
      assert.equal((await registrar(jogador.id, data)).status, 201);
    }
    await amb.sequelize.query(
      "UPDATE jogador_presenca SET ativo = false WHERE id_jogador = :id AND data_presenca = '2026-10-02'",
      { replacements: { id: jogador.id } },
    );
  });

  it('total e patente consideram só as ativas (lista e detalhe)', async () => {
    const lista = (await amb.req('GET', '/jogador/listar', undefined, token)).json;
    assert.equal(lista.find((j) => j.id === jogador.id).total_presencas, 1);
    const detalhe = (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;
    assert.equal(detalhe.total_presencas, 1);
  });

  it('listar presenças não mostra a removida', async () => {
    const r = (await amb.req('GET', '/presenca/listar?inicio=2026-10-01&fim=2026-10-31', undefined, token)).json;
    assert.deepEqual(r.filter((p) => p.id_jogador === jogador.id).map((p) => p.data_presenca), ['2026-10-01']);
  });

  it('registrar de novo no dia removido reativa a mesma linha', async () => {
    const [[antes]] = await amb.sequelize.query(
      "SELECT id FROM jogador_presenca WHERE id_jogador = :id AND data_presenca = '2026-10-02'",
      { replacements: { id: jogador.id } },
    );
    const r = await registrar(jogador.id, '02/10/2026');
    assert.equal(r.status, 201);
    assert.equal(r.json.id, antes.id);
    assert.equal(r.json.jogador.total_presencas, 2);
    const [linhas] = await amb.sequelize.query(
      "SELECT id, ativo FROM jogador_presenca WHERE id_jogador = :id AND data_presenca = '2026-10-02'",
      { replacements: { id: jogador.id } },
    );
    assert.deepEqual(linhas, [{ id: antes.id, ativo: true }]);

    assert.equal((await registrar(jogador.id, '02/10/2026')).status, 409);
  });
});

describe('remover presença (soft delete)', () => {
  let jogador;
  let presenca;

  before(async () => {
    jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Remover ${Date.now()}` }, token)).json;
    for (const data of ['05/09/2026', '06/09/2026']) {
      const r = await registrar(jogador.id, data);
      assert.equal(r.status, 201);
      if (data === '06/09/2026') presenca = r.json;
    }
  });

  it('responde 204 sem corpo, marca ativo=false e grava atualizado_por', async () => {
    const r = await amb.req('DELETE', `/presenca/remover/${presenca.id}`, undefined, token);
    assert.equal(r.status, 204);
    assert.equal(r.json, null);

    const [[linha]] = await amb.sequelize.query(
      'SELECT ativo, atualizado_por FROM jogador_presenca WHERE id = :id',
      { replacements: { id: presenca.id } },
    );
    assert.equal(linha.ativo, false);
    assert.ok(linha.atualizado_por, 'atualizado_por preenchido');

    const detalhe = (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;
    assert.equal(detalhe.total_presencas, 1);
  });

  it('remover de novo, id inexistente ou inválido não dá 500', async () => {
    assert.equal((await amb.req('DELETE', `/presenca/remover/${presenca.id}`, undefined, token)).status, 404);
    assert.equal((await amb.req('DELETE', '/presenca/remover/999999', undefined, token)).status, 404);
    assert.equal((await amb.req('DELETE', '/presenca/remover/abc', undefined, token)).status, 400);
  });

  it('exige autenticação', async () => {
    assert.equal((await amb.req('DELETE', `/presenca/remover/${presenca.id}`)).status, 401);
  });

  it('registrar o dia removido reativa a mesma linha', async () => {
    const r = await registrar(jogador.id, '06/09/2026');
    assert.equal(r.status, 201);
    assert.equal(r.json.id, presenca.id);
  });
});

describe('histórico de presenças por jogador', () => {
  let um;
  let outro;

  before(async () => {
    const sufixo = Date.now();
    um = (await amb.req('POST', '/jogador/registrar', { nome: `Histórico A ${sufixo}` }, token)).json;
    outro = (await amb.req('POST', '/jogador/registrar', { nome: `Histórico B ${sufixo}` }, token)).json;
    for (const [j, data] of [[um, '03/08/2026'], [um, '04/08/2026'], [outro, '03/08/2026']]) {
      assert.equal((await registrar(j.id, data)).status, 201);
    }
  });

  it('filtra pelo jogador, sozinho ou com período', async () => {
    const todas = (await amb.req('GET', `/presenca/listar?id_jogador=${um.id}`, undefined, token)).json;
    assert.deepEqual(todas.map((p) => [p.id_jogador, p.data_presenca]), [[um.id, '2026-08-03'], [um.id, '2026-08-04']]);
    const noDia = (await amb.req('GET', `/presenca/listar?id_jogador=${um.id}&inicio=04/08/2026`, undefined, token)).json;
    assert.deepEqual(noDia.map((p) => p.data_presenca), ['2026-08-04']);
  });

  it('id_jogador inválido responde 400', async () => {
    assert.equal((await amb.req('GET', '/presenca/listar?id_jogador=abc', undefined, token)).status, 400);
  });
});

describe('registro de presença: resumo do jogador na resposta', () => {
  it('data antiga não muda a última presença; o total sobe', async () => {
    const jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Resumo ${Date.now()}` }, token)).json;
    assert.equal((await registrar(jogador.id, '15/07/2026')).json.jogador.ultima_presenca, '2026-07-15');
    const antiga = (await registrar(jogador.id, '02/03/2026')).json.jogador;
    assert.equal(antiga.ultima_presenca, '2026-07-15');
    assert.equal(antiga.total_presencas, 2);
    assert.equal(antiga.presenca_hoje, null);
  });

  it('o jogador do registro tem os mesmos campos de presença do jogador, com os mesmos valores', async () => {
    const jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Mesmo formato ${Date.now()}` }, token)).json;
    const doRegistro = (await amb.req('POST', `/presenca/registrar/${jogador.id}`, {}, token)).json.jogador;
    const detalhe = (await amb.req('GET', `/jogador/listar/${jogador.id}`, undefined, token)).json;
    for (const campo of ['total_presencas', 'patente', 'ultima_presenca', 'presenca_hoje']) {
      assert.deepEqual(doRegistro[campo], detalhe[campo], campo);
    }
    assert.deepEqual(Object.keys(doRegistro).sort(), ['id', 'nome', 'patente', 'presenca_hoje', 'total_presencas', 'ultima_presenca']);
  });
});
