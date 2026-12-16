'use strict';

// Page bandh hoy tyare pan notification (Web Push). Dar browser / phone ni ek line.
//   endpoint = browser company no address (Google / Mozilla / Apple), p256dh + auth = sandesh no lock kholvani chavi
//   token_version = login vakhte nu users.token_version; password badle / badhe thi logout -> aa line amaany
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('push_subscriptions', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      token_version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      endpoint_hash: { type: Sequelize.CHAR(64), allowNull: false, unique: true }, // endpoint lambo hoy, etle index hash par
      endpoint: { type: Sequelize.TEXT, allowNull: false },
      p256dh: { type: Sequelize.STRING(150), allowNull: false },
      auth: { type: Sequelize.STRING(50), allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('push_subscriptions', ['user_id']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('push_subscriptions');
  },
};
