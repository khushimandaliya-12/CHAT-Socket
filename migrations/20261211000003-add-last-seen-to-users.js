'use strict';

// users table ma last_seen column umero: user chhelle kyare online hato (offline thay tyare update thay).
// allowNull: true, kem ke je user kyarey online nathi aavyo ena mate NULL rahe.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'last_seen', {
      type: Sequelize.DATE,
      allowNull: true,
      after: 'password_hash',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('users', 'last_seen');
  },
};
