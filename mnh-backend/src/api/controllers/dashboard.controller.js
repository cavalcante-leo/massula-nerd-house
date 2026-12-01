const dashboardService = require('../services/dashboard.service');
const { paraDataBanco, intervaloDoPeriodo, mesmoTrechoDoMesAnterior } = require('../../helpers/data.helpers');
const { responderErro } = require('../../helpers/erros');

const ERRO_PERIODO = 'inicio/fim inválidos. Use dd/mm/aaaa ou AAAA-MM-DD.';
const ERRO_COMPARAR = 'comparar aceita só "mes_anterior", com inicio e fim no mesmo mês.';

// Teto da série `por_dia`: um ano (com bissexto). Acima disso a série sai null, e os
// totais continuam valendo para qualquer período.
const MAX_DIAS_SERIE = 366;
const DIA_MS = 24 * 60 * 60 * 1000;
const diasNoPeriodo = (inicio, fim) => (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / DIA_MS + 1;

exports.obter = async (req, res) => {
  try {
    const { inicio, fim, comparar } = req.query;
    // Só dias (não instantes): a presença é por dia, e partida e presença precisam do mesmo
    // recorte. Os dias são no fuso do clube, com o dia final inteiro (como em /ranking).
    const diaInicio = inicio ? paraDataBanco(inicio) : null;
    const diaFim = fim ? paraDataBanco(fim) : null;
    if ((inicio && !diaInicio) || (fim && !diaFim)) {
      return res.status(400).json({ erro: ERRO_PERIODO });
    }
    if (diaInicio && diaFim && diaInicio > diaFim) {
      return res.status(400).json({ erro: 'inicio deve ser anterior ou igual a fim.' });
    }

    // "Mesmo trecho do mês anterior" (design.md, 5.2): só faz sentido para um período dentro
    // de um mês; com mais de um mês, o trecho anterior se sobreporia ao atual.
    let anterior = null;
    if (comparar !== undefined) {
      if (comparar !== 'mes_anterior' || !diaInicio || !diaFim || diaInicio.slice(0, 7) !== diaFim.slice(0, 7)) {
        return res.status(400).json({ erro: ERRO_COMPARAR });
      }
      const trecho = mesmoTrechoDoMesAnterior(diaInicio, diaFim);
      anterior = { periodo: intervaloDoPeriodo(trecho.inicio, trecho.fim), dias: trecho };
    }

    const periodo = intervaloDoPeriodo(diaInicio ?? undefined, diaFim ?? undefined);
    const porDia = Boolean(diaInicio && diaFim) && diasNoPeriodo(diaInicio, diaFim) <= MAX_DIAS_SERIE;
    const dashboard = await dashboardService.obterDashboard(
      periodo,
      { inicio: diaInicio, fim: diaFim },
      anterior,
      { porDia },
    );
    return res.json(dashboard);
  } catch (err) {
    return responderErro(res, err, 'Erro ao obter o dashboard.');
  }
};
