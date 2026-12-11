'use strict';

// Group chat mate 2 table:
//   chat_groups   = group pote (naam, kone banavyu). "groups" MySQL ma reserved shabd che, etle chat_groups.
//   group_members = group ma kon kon che. role = admin / member.
//                   last_read_message_id = aa member e group no chhello kayo message joyo (unread + blue tick mate)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('chat_groups', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      created_by: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.createTable('group_members', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      group_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'chat_groups', key: 'id' },
        onDelete: 'CASCADE', // group delete thay to members pan jaay
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
      },
      role: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'member',
      },
      last_read_message_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      joined_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    // ek user ek group ma ek j vaar
    await queryInterface.addIndex('group_members', ['group_id', 'user_id'], { unique: true });
    await queryInterface.addIndex('group_members', ['user_id']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('group_members');
    await queryInterface.dropTable('chat_groups');
  },
};
