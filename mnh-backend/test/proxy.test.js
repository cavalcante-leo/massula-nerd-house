const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { lerTrustProxy } = require('../src/api/config/proxy');
const { prepararAmbiente } = require('./helpers/ambiente');

describe('lerTrustProxy (unitário)', () => {
  it('vazio ou ausente = 0; inteiro >= 0 é aceito', () => {
    for (const v of [undefined, null, '', '  ']) assert.equal(lerTrustProxy(v), 0);
    assert.equal(lerTrustProxy('0'), 0);
    assert.equal(lerTrustProxy('1'), 1);
    assert.equal(lerTrustProxy(' 2 '), 2);
  });

  it('valor inválido = null (o boot falha em vez de adivinhar)', () => {
    for (const v of ['true', '-1', '1.5', 'abc', 'loopback']) assert.equal(lerTrustProxy(v), null, v);
  });
});

// Este arquivo sobe o app com um proxy confiável, como no Render.
let amb;
before(async () => {
  process.env.TRUST_PROXY = '1';
  amb = await prepararAmbiente();
});
after(async () => { await amb?.encerrar(); });

describe('rate limit do login atrás de proxy', () => {
  const login = (ip) => fetch(`${amb.base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({ nome: 'ninguem', senha: 'errada' }),
  });

  it('conta as tentativas por IP do cliente, não pelo IP do proxy', async () => {
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await login('203.0.113.10')).status, 401);
    }
    assert.equal((await login('203.0.113.10')).status, 429);
    // Outro cliente atrás do mesmo proxy não é bloqueado.
    assert.equal((await login('203.0.113.20')).status, 401);
  });
});
