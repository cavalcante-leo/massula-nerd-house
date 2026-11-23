const dashboardService = require('../services/dashboard.service');
const { paraDataBanco, intervaloDoPeriodo } = require('../../helpers/data.helpers');
const { responderErro } = require('../../helpers/erros');

const ERRO_PERIODO = 'inicio/fim inválidos. Use dd/mm/aaaa ou AAAA-MM-DD.';

exports.obter = async (req, res) => {
  try {
    const { inicio, fim } = req.query;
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
    const periodo = intervaloDoPeriodo(diaInicio ?? undefined, diaFim ?? undefined);
    const dashboard = await dashboardService.obterDashboard(periodo, { inicio: diaInicio, fim: diaFim });
    return res.json(dashboard);
  } catch (err) {
    return responderErro(res, err, 'Erro ao obter o dashboard.');
  }
};
