'use strict';

// Pehli migration: users ane messages table.
// createTable "CREATE TABLE IF NOT EXISTS" vapre che, etle juna DB ma table hoy to data safe rahe.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('users', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
        unique: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.createTable('messages', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      sender_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
      },
      receiver_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
      },
      text: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    // chat history jaldi shodhva mate
    await queryInterface.addIndex('messages', ['sender_id', 'receiver_id']);
  },

  down: async (queryInterface) => {
    // messages pehla drop karvu pade, kem ke e users ne refer kare che
    await queryInterface.dropTable('messages');
    await queryInterface.dropTable('users');
  },
};
