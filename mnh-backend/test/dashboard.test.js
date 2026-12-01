const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararAmbiente } = require('./helpers/ambiente');
const { hojeNoClube } = require('../src/helpers/data.helpers');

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
    assert.deepEqual(Object.keys(tudo).sort(), [
      'anterior', 'jogadores_ativos', 'jogos_ativos', 'mais_jogados', 'novos_jogadores', 'novos_jogos', 'partidas',
      'periodo', 'por_dia', 'presencas', 'ultimas_partidas',
    ]);
    assert.deepEqual(tudo.periodo, { inicio: null, fim: null });
    assert.ok(Array.isArray(tudo.mais_jogados));
    assert.equal(tudo.anterior, null);
    assert.equal(tudo.por_dia, null);
    assert.ok(tudo.partidas >= depois.partidas + 1);
    assert.ok(tudo.presencas >= depois.presencas + 1);
  });

  it('comparar=mes_anterior: março inteiro compara com fevereiro inteiro (dia 31 vira 28)', async () => {
    const marco = await dashboard('inicio=01/03/2025&fim=31/03/2025&comparar=mes_anterior');
    const fevereiro = await dashboard(FEVEREIRO);
    assert.deepEqual(marco.anterior, {
      partidas: fevereiro.partidas,
      presencas: fevereiro.presencas,
      novos_jogadores: fevereiro.novos_jogadores,
      novos_jogos: fevereiro.novos_jogos,
    });
    // O período atual não muda por causa da comparação.
    const semComparar = await dashboard('inicio=01/03/2025&fim=31/03/2025');
    assert.equal(marco.partidas, semComparar.partidas);
    assert.equal(marco.presencas, semComparar.presencas);
    assert.equal(semComparar.anterior, null);
  });

  it('comparar=mes_anterior: o mesmo trecho, não o mês inteiro', async () => {
    // 01–05/03 compara com 01–05/02: as 5 partidas das 20h de 01 a 05/02, sem a do dia 28.
    const r = await dashboard('inicio=2025-03-01&fim=2025-03-05&comparar=mes_anterior');
    const trecho = await dashboard('inicio=2025-02-01&fim=2025-02-05');
    assert.equal(r.anterior.partidas, trecho.partidas);
    assert.equal(r.anterior.presencas, trecho.presencas);
    assert.ok(r.anterior.partidas < depois.partidas);
  });

  it('novos_jogadores e novos_jogos contam cadastros do período (criado_em)', async () => {
    const hoje = `inicio=${hojeNoClube()}&fim=${hojeNoClube()}`;
    const antesHoje = await dashboard(hoje);
    const novo = (await amb.req('POST', '/jogador/registrar', { nome: `Dash novo ${sufixo}` }, token)).json;
    await amb.req('POST', '/jogo/registrar', { nome: `Jogo novo dashboard ${sufixo}` }, token);
    await amb.req('PUT', `/jogador/desativar/${novo.id}`, undefined, token); // desativado conta igual
    const depoisHoje = await dashboard(hoje);
    assert.equal(depoisHoje.novos_jogadores - antesHoje.novos_jogadores, 1);
    assert.equal(depoisHoje.novos_jogos - antesHoje.novos_jogos, 1);
    // Fevereiro de 2025 não tem cadastro: tudo foi criado agora.
    assert.equal((await dashboard(FEVEREIRO)).novos_jogadores, 0);
  });

  it('por_dia: um item por dia do período, zeros incluídos, somando os totais', () => {
    assert.equal(depois.por_dia.length, 28);
    assert.equal(depois.por_dia[0].dia, '2025-02-01');
    assert.equal(depois.por_dia[27].dia, '2025-02-28');
    assert.deepEqual(Object.keys(depois.por_dia[0]).sort(), ['dia', 'partidas', 'presencas']);
    const soma = (campo) => depois.por_dia.reduce((t, d) => t + d[campo], 0);
    assert.equal(soma('partidas'), depois.partidas);
    assert.equal(soma('presencas'), depois.presencas);
    const diferenca = (dia, campo) => depois.por_dia.find((d) => d.dia === dia)[campo]
      - antes.por_dia.find((d) => d.dia === dia)[campo];
    // 23h30 de 28/02 em Brasília (02h30 de 01/03 em UTC) conta no dia 28.
    assert.equal(diferenca('2025-02-28', 'partidas'), 1);
    assert.equal(diferenca('2025-02-03', 'partidas'), 1);
    assert.equal(diferenca('2025-02-10', 'presencas'), 1);
    assert.equal(diferenca('2025-02-28', 'presencas'), 1);
    assert.equal(diferenca('2025-02-11', 'presencas'), 0); // removida
    assert.equal(diferenca('2025-02-15', 'partidas'), 0);
  });

  it('por_dia: null sem início ou fim e acima de 366 dias', async () => {
    assert.equal((await dashboard('inicio=2025-02-01')).por_dia, null);
    assert.equal((await dashboard('fim=2025-02-01')).por_dia, null);
    const ano = await dashboard('inicio=2024-01-01&fim=2024-12-31'); // bissexto: 366 dias
    assert.equal(ano.por_dia.length, 366);
    const longo = await dashboard('inicio=2024-01-01&fim=2025-01-01');
    assert.equal(longo.por_dia, null);
    assert.equal(typeof longo.partidas, 'number');
  });

  it('periodo=mes_atual: igual a pedir do dia 01 até hoje do clube, e devolve os dias', async () => {
    const hoje = hojeNoClube();
    const inicioMes = `${hoje.slice(0, 8)}01`;
    const nomeado = await dashboard('periodo=mes_atual&comparar=mes_anterior');
    const explicito = await dashboard(`inicio=${inicioMes}&fim=${hoje}&comparar=mes_anterior`);
    assert.deepEqual(nomeado.periodo, { inicio: inicioMes, fim: hoje });
    assert.deepEqual(nomeado, explicito);
    assert.deepEqual(depois.periodo, { inicio: '2025-02-01', fim: '2025-02-28' });
  });

  it('periodo inválido ou junto com inicio/fim responde 400', async () => {
    for (const q of ['periodo=mes_anterior', 'periodo=', 'periodo=mes_atual&inicio=2025-02-01']) {
      const r = await amb.req('GET', `/dashboard?${q}`, undefined, token);
      assert.equal(r.status, 400, q);
      assert.deepEqual(r.json, { erro: 'periodo aceita só "mes_atual", e sem inicio nem fim.' });
    }
  });

  it('comparar inválido responde 400', async () => {
    for (const q of [
      'comparar=mes_anterior',
      'inicio=2025-03-01&comparar=mes_anterior',
      'inicio=2025-02-15&fim=2025-03-14&comparar=mes_anterior',
      'inicio=2025-03-01&fim=2025-03-31&comparar=ano_anterior',
      'inicio=2025-03-01&fim=2025-03-31&comparar=',
    ]) {
      const r = await amb.req('GET', `/dashboard?${q}`, undefined, token);
      assert.equal(r.status, 400, q);
      assert.deepEqual(r.json, { erro: 'comparar aceita só "mes_anterior", com inicio e fim no mesmo mês.' });
    }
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

describe('dashboard: mais_jogados', () => {
  // Julho de 2018 só é usado aqui: o banco é compartilhado entre os arquivos de teste.
  const JULHO = 'inicio=2018-07-01&fim=2018-07-31';
  const sufixo = Date.now();
  const jogos = {};

  before(async () => {
    // Partidas por jogo em julho: A 4, B 3 (desativado depois, continua contando), C 2,
    // D 2, E 1 e F 1 + a das 23h30 de 31/07 = 2. C, D e F empatam em 2 e saem pelo nome; E
    // fica fora do top 5. G joga só às 00h30 de 01/08, fora do período.
    const plano = { A: 4, B: 3, C: 2, D: 2, E: 1, F: 1, G: 0 };
    for (const [letra, total] of Object.entries(plano)) {
      const jogo = (await amb.req('POST', '/jogo/registrar', { nome: `${letra} mais jogado ${sufixo}` }, token)).json;
      await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
      jogos[letra] = jogo;
      for (let i = 0; i < total; i += 1) {
        const r = await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: `2018-07-1${i}T20:00:00-03:00` }, token);
        assert.equal(r.status, 201);
      }
    }
    // 23h30 de 31/07 em Brasília ainda é julho; 00h30 de 01/08 já é agosto.
    await amb.req('POST', '/partida/registrar', { id_jogo: jogos.G.id, nivel: 1, jogada_em: '2018-08-01T00:30:00-03:00' }, token);
    await amb.req('POST', '/partida/registrar', { id_jogo: jogos.F.id, nivel: 1, jogada_em: '2018-07-31T23:30:00-03:00' }, token);
    await amb.req('PUT', `/jogo/desativar/${jogos.B.id}`, undefined, token);
  });

  it('top 5 do período por partidas, com desempate por nome', async () => {
    const r = await dashboard(JULHO);
    assert.deepEqual(r.mais_jogados, [
      { id: jogos.A.id, nome: jogos.A.nome, partidas: 4 },
      { id: jogos.B.id, nome: jogos.B.nome, partidas: 3 },
      { id: jogos.C.id, nome: jogos.C.nome, partidas: 2 },
      { id: jogos.D.id, nome: jogos.D.nome, partidas: 2 },
      { id: jogos.F.id, nome: jogos.F.nome, partidas: 2 },
    ]);
  });

  it('período sem partidas devolve lista vazia', async () => {
    assert.deepEqual((await dashboard('inicio=2018-06-01&fim=2018-06-30')).mais_jogados, []);
  });
});
