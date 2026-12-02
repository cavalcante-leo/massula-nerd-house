const { Jogador } = require('../models');

const encontrarJogador = async (id, transaction = null) => {
    return await Jogador.findByPk(id, { transaction });
}

const calcularPatente = (totalPresencas) => {
  if (totalPresencas >= 300) return 6;
  if (totalPresencas >= 200) return 5;
  if (totalPresencas >= 100) return 4;
  if (totalPresencas >= 50) return 3;
  if (totalPresencas >= 10) return 2;
  return 1;
};

// Campos de presença do jogador em toda resposta (formato do jogador e o `jogador` do
// registro de presença), a partir do resumo de presenca.service#resumoDePresencasDoJogador:
// total, patente calculada dele, a data da última (ou null) e a presença de hoje no fuso
// do clube (`{ id }` para o "Veio hoje" desfazer, ou null). Um lugar só, para os dois
// formatos não divergirem.
const camposDePresenca = ({ total, ultima, idHoje }) => ({
  total_presencas: total,
  patente: calcularPatente(total),
  ultima_presenca: ultima,
  presenca_hoje: idHoje ? { id: Number(idHoje) } : null,
});

module.exports = {
    encontrarJogador,
    calcularPatente,
    camposDePresenca,
}