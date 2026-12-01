// Quantos proxies à frente da API o Express deve considerar ao calcular req.ip.
// No Render há um proxy (TRUST_PROXY=1). Sem isso, req.ip é o IP do proxy e o rate limit
// do login trata todos os usuários como um só. Com um valor alto demais, qualquer cliente
// forja o próprio IP mandando X-Forwarded-For.
//
// Aceita um inteiro >= 0 (0 = não confiar em proxy). Vazio ou ausente = 0.
// Retorna null se o valor for inválido, para o boot falhar em vez de adivinhar.
const lerTrustProxy = (valor) => {
  if (valor === undefined || valor === null || String(valor).trim() === '') return 0;
  const texto = String(valor).trim();
  if (!/^\d+$/.test(texto)) return null;
  return Number(texto);
};

module.exports = { lerTrustProxy };
