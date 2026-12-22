'use strict';

const { addForeignKeyColumn } = require('../utils/migrationHelpers');

// messages table ma group_id: group no message hoy to group_id bharay ane receiver_id NULL rahe.
// Private message ma pehla jem j receiver_id bharay ane group_id NULL.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.changeColumn('messages', 'receiver_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await addForeignKeyColumn(queryInterface, 'messages', 'group_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      after: 'receiver_id',
      references: { model: 'chat_groups', key: 'id' },
      onDelete: 'CASCADE', // group delete thay to ena message pan jaay
    });
    await queryInterface.addIndex('messages', ['group_id', 'id']);
  },

  down: async (queryInterface, Sequelize) => {
    // group na message receiver_id vagar na che, e rakhi shakay nahi
    await queryInterface.sequelize.query('DELETE FROM messages WHERE group_id IS NOT NULL');
    await queryInterface.removeIndex('messages', ['group_id', 'id']);
    await queryInterface.removeColumn('messages', 'group_id');
    await queryInterface.changeColumn('messages', 'receiver_id', {
      type: Sequelize.INTEGER,
      allowNull: false,
    });
  },
};
