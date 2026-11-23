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

const chaves = (obj) => Object.keys(obj).sort();

describe('formato das respostas de usuário', () => {
  let criado;

  before(async () => {
    const sufixo = Date.now();
    const r = await amb.req('POST', '/usuario/registrar', {
      nome: `Usuário formato ${sufixo}`, nome_usuario: `formato_${sufixo}`, senha: 'senha-de-teste-123',
    }, token);
    assert.equal(r.status, 201);
    criado = r.json;
  });

  it('criar devolve o usuário sem senha_hash e sem sucesso', () => {
    assert.equal(criado.senha_hash, undefined);
    assert.equal(criado.sucesso, undefined);
    assert.equal(criado.tipo, 'admin');
    assert.equal(criado.ativo, true);
  });

  it('obter, listar, atualizar, desativar e reativar devolvem o mesmo formato', async () => {
    const obtido = (await amb.req('GET', `/usuario/listar/${criado.id}`, undefined, token)).json;
    const daLista = (await amb.req('GET', '/usuario/listar', undefined, token)).json.find((u) => u.id === criado.id);

    const atualizado = await amb.req('PUT', `/usuario/atualizar/${criado.id}`, { nome: 'Nome novo' }, token);
    assert.equal(atualizado.status, 200);
    assert.equal(atualizado.json.nome, 'Nome novo');

    const desativado = await amb.req('PUT', `/usuario/desativar/${criado.id}`, undefined, token);
    assert.equal(desativado.status, 200);
    assert.equal(desativado.json.ativo, false);

    const reativado = await amb.req('PUT', `/usuario/reativar/${criado.id}`, undefined, token);
    assert.equal(reativado.status, 200);
    assert.equal(reativado.json.ativo, true);

    for (const u of [obtido, daLista, atualizado.json, desativado.json, reativado.json]) {
      assert.deepEqual(chaves(u), chaves(criado));
      assert.equal(u.senha_hash, undefined);
    }
  });

  it('PUT recusa ativo (400): o superadmin não se desativa por ele e nada muda', async () => {
    const [[superadmin]] = await amb.sequelize.query(
      "SELECT id FROM usuario WHERE tipo = 'superadmin' AND nome_usuario = :u",
      { replacements: { u: amb.credenciaisSuperadmin.nome } },
    );
    for (const [id, corpo] of [
      [superadmin.id, { ativo: false }],
      [criado.id, { ativo: 'sim' }],
      [criado.id, { nome: 'Não deve gravar', ativo: true }],
    ]) {
      const r = await amb.req('PUT', `/usuario/atualizar/${id}`, corpo, token);
      assert.equal(r.status, 400, JSON.stringify(corpo));
      assert.deepEqual(chaves(r.json), ['erro']);
    }
    const [linhas] = await amb.sequelize.query(
      'SELECT id, ativo, nome FROM usuario WHERE id IN (:ids) ORDER BY id',
      { replacements: { ids: [superadmin.id, criado.id] } },
    );
    assert.ok(linhas.every((l) => l.ativo === true));
    assert.notEqual(linhas.find((l) => l.id === criado.id).nome, 'Não deve gravar');
    assert.equal((await amb.req('GET', '/usuario/listar', undefined, token)).status, 200);
  });

  it('conflitos respondem só { erro }', async () => {
    const jaAtivo = await amb.req('PUT', `/usuario/reativar/${criado.id}`, undefined, token);
    assert.equal(jaAtivo.status, 409);
    assert.deepEqual(chaves(jaAtivo.json), ['erro']);

    const repetido = await amb.req('POST', '/usuario/registrar', {
      nome: 'Repetido', nome_usuario: criado.nome_usuario, senha: 'senha-de-teste-123',
    }, token);
    assert.equal(repetido.status, 409);
    assert.deepEqual(chaves(repetido.json), ['erro']);
  });
});
