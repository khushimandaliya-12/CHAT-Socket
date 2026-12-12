'use strict';

// Block: blocker_id e blocked_id ne block karyo (banne vachche private message bandh)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const ref = { type: Sequelize.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' };
    await queryInterface.createTable('user_blocks', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      blocker_id: ref,
      blocked_id: { ...ref },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('user_blocks', ['blocker_id', 'blocked_id'], { unique: true });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('user_blocks');
  },
};
