'use strict';

const { addForeignKeyColumn } = require('../utils/migrationHelpers');

// Message par thata kaam (reply, edit, delete, forward, react) mate:
//   messages.reply_to_id = kaya message no jawab che
//   messages.edited_at   = chhelle kyare sudharyo
//   messages.deleted_at  = "badha mate delete" kyare thayo (text/file kadhi nakhay)
//   messages.forwarded   = biji chat mathi forward karelo che?
//   message_reactions    = kone kayu emoji aapyu (ek user -> ek message par ek j reaction)
//   message_hidden       = "mara mate delete" (fakt e user ne na dekhay)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await addForeignKeyColumn(queryInterface, 'messages', 'reply_to_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      after: 'group_id',
      references: { model: 'messages', key: 'id' },
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('messages', 'forwarded', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      after: 'reply_to_id',
    });
    await queryInterface.addColumn('messages', 'edited_at', {
      type: Sequelize.DATE,
      allowNull: true,
      after: 'seen_at',
    });
    await queryInterface.addColumn('messages', 'deleted_at', {
      type: Sequelize.DATE,
      allowNull: true,
      after: 'edited_at',
    });

    await queryInterface.createTable('message_reactions', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'messages', key: 'id' },
        onDelete: 'CASCADE',
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
      },
      emoji: { type: Sequelize.STRING(32), allowNull: false },
      created_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });
    await queryInterface.addIndex('message_reactions', ['message_id', 'user_id'], { unique: true });

    await queryInterface.createTable('message_hidden', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'messages', key: 'id' },
        onDelete: 'CASCADE',
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
      },
    });
    await queryInterface.addIndex('message_hidden', ['user_id', 'message_id'], { unique: true });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('message_hidden');
    await queryInterface.dropTable('message_reactions');
    await queryInterface.removeColumn('messages', 'deleted_at');
    await queryInterface.removeColumn('messages', 'edited_at');
    await queryInterface.removeColumn('messages', 'forwarded');
    await queryInterface.removeColumn('messages', 'reply_to_id');
  },
};
