'use strict';

// Capa do jogo no catálogo do frontend: URL externa (https), opcional.
// Coluna nova em tabela existente: o RLS de `jogo` já está ligado (20261122000000-enable-rls).
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('jogo', 'imagem_url', {
      type: Sequelize.STRING(500),
      allowNull: true,
    });
  },

  // Destrutivo: apaga as URLs de imagem cadastradas. Só roda com opt-in explícito.
  async down(queryInterface) {
    if (process.env.PERMITIR_DOWN_DESTRUTIVO !== 'true') {
      throw new Error(
        'Reverter esta migration apaga a coluna jogo.imagem_url e as URLs cadastradas. '
        + 'Para confirmar, rode com PERMITIR_DOWN_DESTRUTIVO=true.',
      );
    }
    await queryInterface.removeColumn('jogo', 'imagem_url');
  },
};
