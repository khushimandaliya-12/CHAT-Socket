'use strict';

// nickname: me potana mate rakhelu contact nu naam (private chat). Fakt mane dekhay, samne vala ne nahi.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('chat_settings', 'nickname', { type: Sequelize.STRING(100), allowNull: true });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('chat_settings', 'nickname');
  },
};
