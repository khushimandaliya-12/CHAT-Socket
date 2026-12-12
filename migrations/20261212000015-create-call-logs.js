'use strict';

// Call history: DAR VYAKTI ni potani yaadi (ek call = dar vyakti mate ek line).
// Etle "mari history mathi delete" kariye to samne vala ni history ma rahe.
//   peer_id  = 1-to-1 call ma samne valo (group call ma NULL)
//   group_id = group call (1-to-1 ma NULL)
//   direction: 'out' = me karyo, 'in' = mane aavyo
//   status: completed | missed | declined | no_answer | busy | cancelled
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('call_logs', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: { type: Sequelize.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
      peer_id: { type: Sequelize.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
      group_id: { type: Sequelize.INTEGER, allowNull: true, references: { model: 'chat_groups', key: 'id' }, onDelete: 'CASCADE' },
      direction: { type: Sequelize.STRING(3), allowNull: false },
      type: { type: Sequelize.STRING(5), allowNull: false },
      status: { type: Sequelize.STRING(12), allowNull: false },
      duration_sec: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('call_logs', ['user_id', 'created_at']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('call_logs');
  },
};
