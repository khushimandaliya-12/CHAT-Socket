'use strict';

// message_reads = group ma kone kayo message kyare vanchyo (Message info mate)
// message_stars = user e save (star) karela message
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const ref = (model) => ({ type: Sequelize.INTEGER, allowNull: false, references: { model, key: 'id' }, onDelete: 'CASCADE' });

    await queryInterface.createTable('message_reads', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: ref('messages'),
      user_id: ref('users'),
      read_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('message_reads', ['message_id', 'user_id'], { unique: true });

    await queryInterface.createTable('message_stars', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: ref('users'),
      message_id: ref('messages'),
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('message_stars', ['user_id', 'message_id'], { unique: true });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('message_stars');
    await queryInterface.dropTable('message_reads');
  },
};
