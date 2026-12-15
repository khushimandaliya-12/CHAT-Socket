'use strict';

// undeliverable: code mokalya pachhi Gmail e kahyu ke aa address par email nathi pahochyo (utils/bounces.js)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('email_codes', 'undeliverable', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('email_codes', 'undeliverable');
  },
};
