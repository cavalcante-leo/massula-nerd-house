const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Jogo = sequelize.define('Jogo', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    allowNull: false,
  },
  nome: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  config_campos: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: [],
  },
  descricao: {
    type: DataTypes.TEXT,
  },
  imagem_url: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  ativo: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  criado_por: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'usuario', 
      key: 'id',
    },
  },
  atualizado_por: {
    type: DataTypes.INTEGER,
    references: {
      model: 'usuario',
      key: 'id',
    },
  }
}, {
  tableName: 'jogo',
  freezeTableName: true,
  updatedAt: 'atualizado_em',
  createdAt: 'criado_em',
});

module.exports = Jogo;
