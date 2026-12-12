'use strict';

// Dar user ni potani chat setting: mute (notification bandh) ane archive (list mathi chhupavo)
//   chat_type = 'user' athva 'group', chat_id = samne vala user nu id athva group nu id
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('chat_settings', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      chat_type: { type: Sequelize.STRING(10), allowNull: false },
      chat_id: { type: Sequelize.INTEGER, allowNull: false },
      muted: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      archived: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
    });
    await queryInterface.addIndex('chat_settings', ['user_id', 'chat_type', 'chat_id'], { unique: true });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('chat_settings');
  },
};
