const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararAmbiente } = require('./helpers/ambiente');

// Um ambiente por arquivo: encerrar() fecha a conexão compartilhada do app.
let amb;
let token;
before(async () => {
  amb = await prepararAmbiente();
  token = amb.tokenSuperadmin();
});
after(async () => { await amb?.encerrar(); });

describe('partidas', () => {
  let jogo;

  before(async () => {
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo partidas ${Date.now()}` }, token)).json;
    const nivel = await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    assert.equal(nivel.status, 201);
  });

  const criar = (jogada_em) => amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em }, token);

  it('jogada_em sem fuso responde 400 (seria gravada 3h deslocada no Render)', async () => {
    for (const jogada_em of ['2026-11-22T20:00', '2026-11-22T20:00:00', '22/11/2026']) {
      const r = await criar(jogada_em);
      assert.equal(r.status, 400, jogada_em);
    }
  });

  it('jogada_em com Z ou offset grava o instante correto', async () => {
    for (const jogada_em of ['2026-11-22T23:00:00.000Z', '2026-11-22T20:00:00-03:00']) {
      const r = await criar(jogada_em);
      assert.equal(r.status, 201, jogada_em);
      const p = await amb.req('GET', `/partida/listar/${r.json.id}`, undefined, token);
      assert.equal(new Date(p.json.jogada_em).toISOString(), '2026-11-22T23:00:00.000Z');
    }
  });

  it('atualizar valida jogada_em do mesmo jeito', async () => {
    const p = (await criar('2026-11-20T23:00:00Z')).json;
    const ruim = await amb.req('PUT', `/partida/atualizar/${p.id}`, { jogada_em: '2026-11-21T20:00' }, token);
    assert.equal(ruim.status, 400);
    const ok = await amb.req('PUT', `/partida/atualizar/${p.id}`, { jogada_em: '2026-11-21T20:00:00-03:00' }, token);
    assert.equal(ok.status, 200);
    assert.equal(new Date(ok.json.jogada_em).toISOString(), '2026-11-21T23:00:00.000Z');
  });
});

describe('formato das respostas de partida e participante', () => {
  let jogo;
  let ana;
  let bia;

  before(async () => {
    const sufixo = Date.now();
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo formato ${sufixo}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    ana = (await amb.req('POST', '/jogador/registrar', { nome: `Formato Ana ${sufixo}` }, token)).json;
    bia = (await amb.req('POST', '/jogador/registrar', { nome: `Formato Bia ${sufixo}` }, token)).json;
    for (const j of [ana, bia]) {
      await amb.req('PUT', `/jogador-nivel/jogador/${j.id}/jogo/${jogo.id}`, { nivel: 1 }, token);
    }
  });

  const chaves = (obj) => Object.keys(obj).sort();

  it('criar, obter, listar e atualizar devolvem a partida no mesmo formato, sem sucesso', async () => {
    const criada = await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-09-01T22:00:00Z' }, token);
    assert.equal(criada.status, 201);
    assert.equal(criada.json.sucesso, undefined);
    assert.deepEqual(criada.json.jogo, { id: jogo.id, nome: jogo.nome });
    assert.deepEqual(chaves(criada.json.nivelJogo), ['id', 'modelo', 'nivel']);
    assert.deepEqual(criada.json.vencedores, []);
    assert.equal(criada.json.total_jogadores, 0);

    const id = criada.json.id;
    await amb.req('POST', `/partida/${id}/jogador/${ana.id}`, { posicao_final: 1 }, token);
    await amb.req('POST', `/partida/${id}/jogador/${bia.id}`, { posicao_final: 2 }, token);

    const obtida = (await amb.req('GET', `/partida/listar/${id}`, undefined, token)).json;
    const daLista = (await amb.req('GET', `/partida/listar?id_jogo=${jogo.id}`, undefined, token)).json.find((p) => p.id === id);
    const atualizada = await amb.req('PUT', `/partida/atualizar/${id}`, { jogada_em: '2026-09-01T23:00:00Z' }, token);
    assert.equal(atualizada.status, 200);

    for (const p of [obtida, daLista, atualizada.json]) {
      assert.deepEqual(chaves(p), chaves(criada.json));
      assert.deepEqual(p.vencedores, [{ id: ana.id, nome: ana.nome }]);
      assert.equal(p.total_jogadores, 2);
    }
  });

  it('participante: adicionar 201, atualizar 200 no formato da lista, remover 204', async () => {
    const p = (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-09-02T22:00:00Z' }, token)).json;
    const adicionado = await amb.req('POST', `/partida/${p.id}/jogador/${ana.id}`, { posicao_final: 1 }, token);
    assert.equal(adicionado.status, 201);
    assert.deepEqual(adicionado.json.jogador, { id: ana.id, nome: ana.nome });

    const atualizado = await amb.req('PUT', `/partida/${p.id}/jogador/${ana.id}`, { posicao_final: 2, vencedor: false }, token);
    assert.equal(atualizado.status, 200);
    assert.equal(atualizado.json.sucesso, undefined);
    assert.equal(atualizado.json.posicao_final, 2);

    const lista = (await amb.req('GET', `/partida/${p.id}/jogadores`, undefined, token)).json;
    assert.deepEqual(chaves(lista[0]), chaves(adicionado.json));
    assert.deepEqual(chaves(atualizado.json), chaves(adicionado.json));

    const removido = await amb.req('DELETE', `/partida/${p.id}/jogador/${ana.id}`, undefined, token);
    assert.equal(removido.status, 204);
    assert.equal(removido.json, null);
    assert.deepEqual((await amb.req('GET', `/partida/${p.id}/jogadores`, undefined, token)).json, []);
  });
});

describe('filtro de período de partidas (fuso do clube)', () => {
  let jogo;

  before(async () => {
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo período ${Date.now()}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    // 22h do dia 01 em Brasília = 01h do dia 02 em UTC.
    const r = await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-11-01T22:00:00-03:00' }, token);
    assert.equal(r.status, 201);
  });

  const listar = (q) => amb.req('GET', `/partida/listar?id_jogo=${jogo.id}&${q}`, undefined, token);

  it('partida das 22h (BRT) do dia 01 aparece no filtro do dia 01, e não no do dia 02', async () => {
    const dia01 = await listar('jogada_em_inicio=2026-11-01&jogada_em_fim=2026-11-01');
    assert.equal(dia01.status, 200);
    assert.equal(dia01.json.length, 1);

    const dia02 = await listar('jogada_em_inicio=2026-11-02&jogada_em_fim=2026-11-02');
    assert.equal(dia02.json.length, 0);
  });

  it('cada limite funciona sozinho', async () => {
    assert.equal((await listar('jogada_em_fim=01/11/2026')).json.length, 1);
    assert.equal((await listar('jogada_em_inicio=02/11/2026')).json.length, 0);
  });

  it('limite inválido responde 400', async () => {
    assert.equal((await listar('jogada_em_inicio=2026-02-31')).status, 400);
  });
});

describe('remover partida', () => {
  it('remove partida com participantes junto com os resultados', async () => {
    const sufixo = Date.now();
    const jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo remover ${sufixo}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    const jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Remover ${sufixo}` }, token)).json;
    await amb.req('PUT', `/jogador-nivel/jogador/${jogador.id}/jogo/${jogo.id}`, { nivel: 1 }, token);
    const p = (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-11-21T22:00:00Z' }, token)).json;
    const part = await amb.req('POST', `/partida/${p.id}/jogador/${jogador.id}`, { posicao_final: 1 }, token);
    assert.equal(part.status, 201);

    const del = await amb.req('DELETE', `/partida/remover/${p.id}`, undefined, token);
    assert.equal(del.status, 204);
    assert.equal(del.json, null);

    assert.equal((await amb.req('GET', `/partida/listar/${p.id}`, undefined, token)).status, 404);
    const [linhas] = await amb.sequelize.query(
      'SELECT count(*)::int AS n FROM partida_resultado WHERE id_partida = :id',
      { replacements: { id: p.id } },
    );
    assert.equal(linhas[0].n, 0);
  });
});

describe('lista branca nas atualizações', () => {
  let jogo;
  let jogo2;
  let j1;
  let j2;
  let partida;

  before(async () => {
    const sufixo = Date.now();
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo LB ${sufixo}` }, token)).json;
    jogo2 = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo LB2 ${sufixo}` }, token)).json;
    for (const id of [jogo.id, jogo2.id]) {
      await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: id, nivel: 2 }, token);
    }
    j1 = (await amb.req('POST', '/jogador/registrar', { nome: `LB1 ${sufixo}` }, token)).json;
    j2 = (await amb.req('POST', '/jogador/registrar', { nome: `LB2 ${sufixo}` }, token)).json;
    await amb.req('PUT', `/jogador-nivel/jogador/${j1.id}/jogo/${jogo.id}`, { nivel: 2 }, token);
    partida = (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 2, jogada_em: '2026-11-21T22:00:00Z' }, token)).json;
    await amb.req('POST', `/partida/${partida.id}/jogador/${j1.id}`, { posicao_final: 1 }, token);
  });

  const linhaPartida = async () => {
    const [[l]] = await amb.sequelize.query(
      'SELECT criado_em, criado_por, ativo, id_jogo, id_nivel_jogo FROM partida WHERE id = :id',
      { replacements: { id: partida.id } },
    );
    return l;
  };

  it('PUT de partida ignora criado_em, criado_por e ativo', async () => {
    const antes = await linhaPartida();
    const r = await amb.req('PUT', `/partida/atualizar/${partida.id}`, {
      criado_em: '2000-01-01T00:00:00Z', criado_por: null, ativo: false, id: 999999,
    }, token);
    assert.equal(r.status, 200);
    const depois = await linhaPartida();
    assert.equal(depois.criado_em.toISOString(), antes.criado_em.toISOString());
    assert.equal(depois.criado_por, antes.criado_por);
    assert.equal(depois.ativo, antes.ativo);
  });

  it('trocar o jogo de partida com participantes responde 409 e não altera nada', async () => {
    const r = await amb.req('PUT', `/partida/atualizar/${partida.id}`, { id_jogo: jogo2.id }, token);
    assert.equal(r.status, 409);
    assert.equal((await linhaPartida()).id_jogo, jogo.id);
  });

  it('trocar de jogo (sem participantes) sem nível leva o mesmo número de nível para o catálogo do novo jogo', async () => {
    const vazia = (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 2, jogada_em: '2026-11-21T23:00:00Z' }, token)).json;
    const r = await amb.req('PUT', `/partida/atualizar/${vazia.id}`, { id_jogo: jogo2.id }, token);
    assert.equal(r.status, 200);
    const p = await amb.req('GET', `/partida/listar/${vazia.id}`, undefined, token);
    assert.equal(p.json.id_jogo, jogo2.id);
    assert.equal(p.json.nivelJogo.nivel, 2);
    const [[nivel]] = await amb.sequelize.query('SELECT id_jogo FROM nivel_jogo WHERE id = :id', { replacements: { id: p.json.id_nivel_jogo } });
    assert.equal(nivel.id_jogo, jogo2.id);
  });

  it('PUT de participante não troca o jogador nem a partida', async () => {
    const r = await amb.req('PUT', `/partida/${partida.id}/jogador/${j1.id}`, {
      id_jogador: j2.id, id_partida: 999999, posicao_final: 2,
    }, token);
    assert.equal(r.status, 200);
    assert.equal(r.json.id_jogador, j1.id);
    assert.equal(r.json.id_partida, partida.id);
    assert.equal(r.json.posicao_final, 2);
  });

  it('PUT de participante valida posicao_final e vencedor', async () => {
    assert.equal((await amb.req('PUT', `/partida/${partida.id}/jogador/${j1.id}`, { posicao_final: 0 }, token)).status, 400);
    assert.equal((await amb.req('PUT', `/partida/${partida.id}/jogador/${j1.id}`, { vencedor: 'sim' }, token)).status, 400);
  });
});

describe('histórico de partidas por jogador', () => {
  let jogo;
  let ana;
  let bia;
  let caio;
  let comAna;
  let semAna;

  before(async () => {
    const sufixo = Date.now();
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo histórico ${sufixo}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    const jogadores = [];
    for (const nome of ['Ana', 'Bia', 'Caio']) {
      const j = (await amb.req('POST', '/jogador/registrar', { nome: `${nome} ${sufixo}` }, token)).json;
      await amb.req('PUT', `/jogador-nivel/jogador/${j.id}/jogo/${jogo.id}`, { nivel: 1 }, token);
      jogadores.push(j);
    }
    [ana, bia, caio] = jogadores;
    const nova = async () => (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-10-10T22:00:00Z' }, token)).json;
    comAna = await nova();
    semAna = await nova();
    await amb.req('POST', `/partida/${comAna.id}/jogador/${ana.id}`, { posicao_final: 2 }, token);
    await amb.req('POST', `/partida/${comAna.id}/jogador/${bia.id}`, { posicao_final: 1, vencedor: true }, token);
    await amb.req('POST', `/partida/${semAna.id}/jogador/${bia.id}`, { posicao_final: 1, vencedor: true }, token);
  });

  it('lista só as partidas do jogador, com vencedor e total da partida inteira', async () => {
    const r = await amb.req('GET', `/partida/listar?id_jogador=${ana.id}`, undefined, token);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.map((p) => p.id), [comAna.id]);
    assert.equal(r.json[0].total_jogadores, 2);
    assert.deepEqual(r.json[0].vencedores, [{ id: bia.id, nome: bia.nome }]);
  });

  it('combina com os outros filtros e devolve vazio para quem não jogou', async () => {
    const comJogo = await amb.req('GET', `/partida/listar?id_jogador=${bia.id}&id_jogo=${jogo.id}`, undefined, token);
    assert.deepEqual(comJogo.json.map((p) => p.id).sort(), [comAna.id, semAna.id].sort());
    const foraDoPeriodo = await amb.req('GET', `/partida/listar?id_jogador=${bia.id}&jogada_em_inicio=2026-10-11`, undefined, token);
    assert.equal(foraDoPeriodo.json.length, 0);
    const semPartidas = await amb.req('GET', `/partida/listar?id_jogador=${caio.id}`, undefined, token);
    assert.deepEqual(semPartidas.json, []);
  });

  it('id_jogador inválido responde 400', async () => {
    for (const q of ['abc', '0', '1.5']) {
      assert.equal((await amb.req('GET', `/partida/listar?id_jogador=${q}`, undefined, token)).status, 400, q);
    }
    const repetido = await amb.req('GET', `/partida/listar?id_jogador=${ana.id}&id_jogador=${bia.id}`, undefined, token);
    assert.equal(repetido.status, 400);
  });
});

describe('vencedor do participante', () => {
  let jogo;
  const j = {};

  before(async () => {
    const sufixo = Date.now();
    jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo vencedor ${sufixo}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    for (const nome of ['Ana', 'Bia', 'Caio']) {
      j[nome] = (await amb.req('POST', '/jogador/registrar', { nome: `Vencedor ${nome} ${sufixo}` }, token)).json;
      await amb.req('PUT', `/jogador-nivel/jogador/${j[nome].id}/jogo/${jogo.id}`, { nivel: 1 }, token);
    }
  });

  const novaPartida = async (jogada_em) => (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em }, token)).json;
  const adicionar = (idPartida, jogador, posicao_final) => amb.req('POST', `/partida/${idPartida}/jogador/${jogador.id}`, { posicao_final }, token);

  it('posicao_final "1" em texto marca vencedor e grava a posição como número (#27)', async () => {
    const p = await novaPartida('2026-08-01T22:00:00Z');
    const r = await adicionar(p.id, j.Ana, '1');
    assert.equal(r.status, 201);
    assert.equal(r.json.vencedor, true);
    assert.equal(r.json.posicao_final, 1);
    const segundo = await adicionar(p.id, j.Bia, '2');
    assert.equal(segundo.json.vencedor, false);

    const ranking = (await amb.req('GET', `/ranking?id_jogo=${jogo.id}&inicio=2026-08-01&fim=2026-08-01`, undefined, token)).json;
    assert.equal(ranking.find((l) => l.id_jogador === j.Ana.id).vitorias, 1);
  });

  it('a mesma partida aceita mais de um vencedor, e todos contam no ranking', async () => {
    const p = await novaPartida('2026-08-02T22:00:00Z');
    await adicionar(p.id, j.Ana, 1);
    await adicionar(p.id, j.Bia, 1);
    await adicionar(p.id, j.Caio, 3);
    const lista = (await amb.req('GET', `/partida/${p.id}/jogadores`, undefined, token)).json;
    assert.deepEqual(lista.filter((r) => r.vencedor).map((r) => r.id_jogador).sort(), [j.Ana.id, j.Bia.id].sort());

    // Vencedor explícito também vale fora do 1º lugar (ex.: cooperativo).
    const caio = await amb.req('PUT', `/partida/${p.id}/jogador/${j.Caio.id}`, { vencedor: true }, token);
    assert.equal(caio.json.vencedor, true);

    // A partida lista todos os vencedores, por posição.
    const partida = (await amb.req('GET', `/partida/listar/${p.id}`, undefined, token)).json;
    assert.deepEqual(partida.vencedores.map((v) => v.id).slice(2), [j.Caio.id]);
    assert.deepEqual(partida.vencedores.map((v) => v.id).slice(0, 2).sort(), [j.Ana.id, j.Bia.id].sort());

    const ranking = (await amb.req('GET', `/ranking?id_jogo=${jogo.id}&inicio=2026-08-02&fim=2026-08-02`, undefined, token)).json;
    assert.deepEqual(ranking.map((l) => [l.posicao, l.vitorias]), [[1, 1], [1, 1], [1, 1]]);
  });
});

describe('vencedores da partida seguem só a marca vencedor', () => {
  it('1º lugar desmarcado não aparece em vencedores nem conta no ranking', async () => {
    const sufixo = Date.now();
    const jogo = (await amb.req('POST', '/jogo/registrar', { nome: `Jogo coop ${sufixo}` }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    const jogador = (await amb.req('POST', '/jogador/registrar', { nome: `Coop ${sufixo}` }, token)).json;
    await amb.req('PUT', `/jogador-nivel/jogador/${jogador.id}/jogo/${jogo.id}`, { nivel: 1 }, token);
    const p = (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-08-03T22:00:00Z' }, token)).json;
    await amb.req('POST', `/partida/${p.id}/jogador/${jogador.id}`, { posicao_final: 1 }, token);
    await amb.req('PUT', `/partida/${p.id}/jogador/${jogador.id}`, { vencedor: false }, token);

    const partida = (await amb.req('GET', `/partida/listar/${p.id}`, undefined, token)).json;
    assert.deepEqual(partida.vencedores, []);
    assert.equal(partida.total_jogadores, 1);
    const ranking = (await amb.req('GET', `/ranking?id_jogo=${jogo.id}`, undefined, token)).json;
    assert.equal(ranking[0].vitorias, 0);
  });
});

describe('validação de participante', () => {
  let jogo;
  let comNivel;
  let semNivel;
  let partida;

  before(async () => {
    const sufixo = Date.now();
    jogo = (await amb.req('POST', '/jogo/registrar', {
      nome: `Jogo validação ${sufixo}`,
      config_campos: [{ nome: 'pontos', tipo: 'numero' }, { nome: 'deck', tipo: 'texto' }],
    }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    comNivel = (await amb.req('POST', '/jogador/registrar', { nome: `Com nível ${sufixo}` }, token)).json;
    semNivel = (await amb.req('POST', '/jogador/registrar', { nome: `Sem nível ${sufixo}` }, token)).json;
    await amb.req('PUT', `/jogador-nivel/jogador/${comNivel.id}/jogo/${jogo.id}`, { nivel: 1 }, token);
    partida = (await amb.req('POST', '/partida/registrar', { id_jogo: jogo.id, nivel: 1, jogada_em: '2026-08-04T22:00:00Z' }, token)).json;
  });

  const adicionar = (idJogador, corpo) => amb.req('POST', `/partida/${partida.id}/jogador/${idJogador}`, corpo, token);

  it('POST: posição inválida 400, partida ou jogador inexistente 404, jogador sem nível 400', async () => {
    assert.equal((await adicionar(comNivel.id, { posicao_final: 0 })).status, 400);
    assert.equal((await adicionar(comNivel.id, { posicao_final: 'x' })).status, 400);
    assert.equal((await amb.req('POST', `/partida/999999/jogador/${comNivel.id}`, {}, token)).status, 404);
    assert.equal((await adicionar(999999, {})).status, 404);

    const r = await adicionar(semNivel.id, { posicao_final: 1 });
    assert.equal(r.status, 400);
    assert.match(r.json.erro, /não possui nível cadastrado/);
    const [[{ n }]] = await amb.sequelize.query(
      'SELECT count(*)::int AS n FROM partida_resultado WHERE id_partida = :id',
      { replacements: { id: partida.id } },
    );
    assert.equal(n, 0);
  });

  it('PUT: estatísticas seguem o config_campos do jogo', async () => {
    assert.equal((await adicionar(comNivel.id, { posicao_final: 1 })).status, 201);
    const put = (estatisticas) => amb.req('PUT', `/partida/${partida.id}/jogador/${comNivel.id}`, { estatisticas }, token);

    for (const ruim of [[1, 2], 'texto', { pontos: '10' }, { deck: 5 }]) {
      const r = await put(ruim);
      assert.equal(r.status, 400, JSON.stringify(ruim));
      assert.deepEqual(Object.keys(r.json), ['erro']);
    }
    const ok = await put({ pontos: 10, deck: 'Elfos' });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json.estatisticas, { pontos: 10, deck: 'Elfos' });

    const semPartida = await amb.req('PUT', `/partida/999999/jogador/${comNivel.id}`, { estatisticas: {} }, token);
    assert.equal(semPartida.status, 404);
  });
});

describe('criar partida com participantes (transação única)', () => {
  let jogo;
  const j = {};

  before(async () => {
    const sufixo = Date.now();
    jogo = (await amb.req('POST', '/jogo/registrar', {
      nome: `Jogo atômico ${sufixo}`,
      config_campos: [{ nome: 'pontos', tipo: 'numero' }],
    }, token)).json;
    await amb.req('POST', '/nivel-jogo/registrar', { id_jogo: jogo.id, nivel: 1 }, token);
    for (const nome of ['Ana', 'Bia', 'Caio', 'SemNivel']) {
      j[nome] = (await amb.req('POST', '/jogador/registrar', { nome: `Atômico ${nome} ${sufixo}` }, token)).json;
      if (nome !== 'SemNivel') {
        await amb.req('PUT', `/jogador-nivel/jogador/${j[nome].id}/jogo/${jogo.id}`, { nivel: 1 }, token);
      }
    }
  });

  const criar = (participantes) => amb.req('POST', '/partida/registrar', {
    id_jogo: jogo.id, nivel: 1, jogada_em: '2026-08-10T22:00:00Z', participantes,
  }, token);
  const contar = async () => {
    const [[l]] = await amb.sequelize.query(
      `SELECT (SELECT count(*)::int FROM partida WHERE id_jogo = :id) AS partidas,
              (SELECT count(*)::int FROM partida_resultado pr JOIN partida p ON p.id = pr.id_partida WHERE p.id_jogo = :id) AS resultados`,
      { replacements: { id: jogo.id } },
    );
    return l;
  };

  it('grava a partida e todos os participantes, com vencedor derivado ou explícito', async () => {
    const r = await criar([
      { id_jogador: j.Ana.id, posicao_final: 1, estatisticas: { pontos: 30 } },
      { id_jogador: String(j.Bia.id), posicao_final: '2', vencedor: true },
      { id_jogador: j.Caio.id },
    ]);
    assert.equal(r.status, 201);
    assert.equal(r.json.total_jogadores, 3);
    assert.deepEqual(r.json.vencedores.map((v) => v.id), [j.Ana.id, j.Bia.id]);

    const lista = (await amb.req('GET', `/partida/${r.json.id}/jogadores`, undefined, token)).json;
    const porId = Object.fromEntries(lista.map((p) => [p.id_jogador, p]));
    assert.deepEqual(porId[j.Ana.id].estatisticas, { pontos: 30 });
    assert.equal(porId[j.Bia.id].posicao_final, 2);
    assert.equal(porId[j.Caio.id].posicao_final, null);
    assert.equal(porId[j.Caio.id].vencedor, false);
  });

  it('lista vazia cria a partida sem participantes', async () => {
    const r = await criar([]);
    assert.equal(r.status, 201);
    assert.equal(r.json.total_jogadores, 0);
  });

  it('jogador sem nível no meio da lista: 400 citando o id e nada gravado', async () => {
    const antes = await contar();
    const r = await criar([{ id_jogador: j.Ana.id, posicao_final: 1 }, { id_jogador: j.SemNivel.id }, { id_jogador: j.Bia.id }]);
    assert.equal(r.status, 400);
    assert.match(r.json.erro, new RegExp(`sem nível.*${j.SemNivel.id}`));
    assert.deepEqual(await contar(), antes);
  });

  it('jogador inexistente: 404 citando o id e nada gravado', async () => {
    const antes = await contar();
    const r = await criar([{ id_jogador: j.Ana.id }, { id_jogador: 999999 }]);
    assert.equal(r.status, 404);
    assert.match(r.json.erro, /999999/);
    assert.deepEqual(await contar(), antes);
  });

  it('falha depois da partida gravada (no 2º participante) desfaz a partida também', async () => {
    const { PartidaResultado } = require('../src/api/models');
    const original = PartidaResultado.create;
    let chamadas = 0;
    PartidaResultado.create = function (...args) {
      chamadas += 1;
      if (chamadas === 2) return Promise.reject(new Error('falha simulada no insert'));
      return original.apply(this, args);
    };
    const antes = await contar();
    try {
      const r = await criar([{ id_jogador: j.Ana.id, posicao_final: 1 }, { id_jogador: j.Bia.id }]);
      assert.equal(r.status, 500);
      assert.deepEqual(Object.keys(r.json), ['erro']);
    } finally {
      PartidaResultado.create = original;
    }
    assert.equal(chamadas, 2);
    assert.deepEqual(await contar(), antes);
  });

  it('formato inválido responde 400 e nada é gravado', async () => {
    const antes = await contar();
    const casos = [
      'não é lista',
      { id_jogador: j.Ana.id },
      [null],
      [{ posicao_final: 1 }],
      [{ id_jogador: 'abc' }],
      [{ id_jogador: j.Ana.id }, { id_jogador: String(j.Ana.id) }],
      [{ id_jogador: j.Ana.id, posicao_final: 0 }],
      [{ id_jogador: j.Ana.id, vencedor: 'sim' }],
      [{ id_jogador: j.Ana.id, estatisticas: { pontos: '10' } }],
      Array.from({ length: 101 }, (_, i) => ({ id_jogador: i + 1 })),
    ];
    for (const participantes of casos) {
      const r = await criar(participantes);
      assert.equal(r.status, 400, JSON.stringify(participantes).slice(0, 80));
      assert.deepEqual(Object.keys(r.json), ['erro']);
    }
    const repetido = await criar([{ id_jogador: j.Ana.id }, { id_jogador: j.Ana.id }]);
    assert.match(repetido.json.erro, new RegExp(`repetido.*${j.Ana.id}`));
    assert.deepEqual(await contar(), antes);
  });
});
