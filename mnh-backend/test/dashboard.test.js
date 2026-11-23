const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararAmbiente } = require('./helpers/ambiente');

// Um ambiente por arquivo (ver helpers/ambiente.js). O banco é compartilhado com os outros
// arquivos (que rodam em série): os números são conferidos pela diferença antes/depois.
let amb;
let token;
before(async () => {
  amb = await prepararAmbiente();
  token = amb.tokenSuperadmin();
});
after(async () => { await amb?.encerrar(); });

const dashboard = async (q = '') => {
  const r = await amb.req('GET', `/dashboard${q ? `?${q}` : ''}`, undefined, token);
  assert.equal(r.status, 200, q);
  return r.json;
};
const FEVEREIRO = 'inicio=2025-02-01&fim=28/02/2025';

describe('dashboard', () => {
  const sufixo = Date.now();
  let antes;
  let depois;
  let jogo;
  let ana;
  let bia;
  const partidas = [];

  before(async () => {
    antes = await dashboard(FEVEREIRO);

    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo dashboard ${sufixo}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    ana = (await amb.req('POST', '/jogador/registrar', { nome: `Dash Ana ${sufixo}` }, token)).json;
    bia = (await amb.req('POST', '/jogador/registrar', { nome: `Dash Bia ${sufixo}` }, token)).json;

    const presenca = (id, data) => amb.req('POST', `/presenca/registrar/${id}`, { data }, token);
    assert.equal((await presenca(ana.id, '10/02/2025')).status, 201);
    assert.equal((await presenca(bia.id, '28/02/2025')).status, 201); // último dia: entra
    assert.equal((await presenca(ana.id, '01/03/2025')).status, 201); // fora do período
    const removida = (await presenca(bia.id, '11/02/2025')).json; // removida: não conta
    assert.equal((await amb.req('DELETE', `/presenca/remover/${removida.id}`, undefined, token)).status, 204);

    const partida = async (jogada_em) => {
      const r = await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em }, token);
      assert.equal(r.status, 201);
      partidas.push(r.json);
    };
    for (let dia = 1; dia <= 5; dia += 1) await partida(`2025-02-0${dia}T20:00:00-03:00`);
    // 23h30 do dia 28 em Brasília = dia 01/03 em UTC: ainda é fevereiro no clube.
    await partida('2025-02-28T23:30:00-03:00');
    await partida('2025-03-01T00:30:00-03:00'); // fora do período

    depois = await dashboard(FEVEREIRO);
  });

  it('cadastro ativo: jogadores e jogos de agora, sem período', () => {
    assert.equal(depois.jogadores_ativos - antes.jogadores_ativos, 2);
    assert.equal(depois.jogos_ativos - antes.jogos_ativos, 1);
  });

  it('partidas e presenças só do período (dias no fuso do clube, fim inclusivo), só ativas', () => {
    assert.equal(depois.partidas - antes.partidas, 6);
    assert.equal(depois.presencas - antes.presencas, 2);
  });

  it('últimas partidas: as 5 mais recentes do período, no formato padrão da partida', async () => {
    assert.equal(depois.ultimas_partidas.length, 5);
    const esperadas = partidas.slice(0, 6).reverse().slice(0, 5).map((p) => p.id);
    assert.deepEqual(depois.ultimas_partidas.map((p) => p.id), esperadas);

    const daLista = (await amb.req('GET', `/partida/listar/${partidas[0].id}`, undefined, token)).json;
    assert.deepEqual(Object.keys(depois.ultimas_partidas[0]).sort(), Object.keys(daLista).sort());
  });

  it('desativar um jogador tira ele de jogadores_ativos', async () => {
    assert.equal((await amb.req('PUT', `/jogador/desativar/${bia.id}`, undefined, token)).status, 200);
    const agora = await dashboard(FEVEREIRO);
    assert.equal(depois.jogadores_ativos - agora.jogadores_ativos, 1);
  });

  it('sem período soma tudo; dados do período cabem no total', async () => {
    const tudo = await dashboard();
    assert.deepEqual(Object.keys(tudo).sort(), ['jogadores_ativos', 'jogos_ativos', 'partidas', 'presencas', 'ultimas_partidas']);
    assert.ok(tudo.partidas >= depois.partidas + 1);
    assert.ok(tudo.presencas >= depois.presencas + 1);
  });

  it('período inválido 400, invertido 400, sem token 401', async () => {
    for (const q of ['inicio=2025-02-31', 'fim=31/02/2025', 'inicio=2025-02-01T00:00:00Z', 'inicio=2025-03-01&fim=2025-02-01']) {
      const r = await amb.req('GET', `/dashboard?${q}`, undefined, token);
      assert.equal(r.status, 400, q);
      assert.deepEqual(Object.keys(r.json), ['erro']);
    }
    assert.equal((await amb.req('GET', '/dashboard')).status, 401);
  });
});
