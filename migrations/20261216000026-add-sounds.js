'use strict';

// Sound: aakhi app mate (users) ane dar chat mate alag (chat_settings).
// NULL = default (chat ma NULL = app no, app ma NULL = mool sound), 'none' = awaaj nahi. Naam: utils/sounds.js
const TABLES = ['users', 'chat_settings'];
const COLUMNS = ['message_sound', 'voice_sound', 'video_sound'];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    for (const table of TABLES) {
      for (const column of COLUMNS) {
        await queryInterface.addColumn(table, column, { type: Sequelize.STRING(20), allowNull: true });
      }
    }
  },

  down: async (queryInterface) => {
    for (const table of TABLES) {
      for (const column of COLUMNS) await queryInterface.removeColumn(table, column);
    }
  },
};
