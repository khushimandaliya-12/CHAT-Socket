'use strict';

// users table ma password_hash column umero.
// allowNull: true, kem ke juna users pase password nathi. Ee loko "Register" thi potanu password set kari shake.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'password_hash', {
      type: Sequelize.STRING(255),
      allowNull: true,
      after: 'name',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('users', 'password_hash');
  },
};
