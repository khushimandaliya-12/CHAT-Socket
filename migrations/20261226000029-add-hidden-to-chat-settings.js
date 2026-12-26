'use strict';

// hidden: me private chat mari list mathi kadhi (contact ane message rahe). Navo message aave ke moklu to pachhi dekhay.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('chat_settings', 'hidden', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('chat_settings', 'hidden');
  },
};
