'use strict';

// Email OTP:
//   users.email_verified_at = email OTP thi sabit thayo (forgot password FAKT aava email par chale)
//   email_codes = mokalela 6 ank na code. id = andaj na aave evo ticket (browser pase), code_hash = code no hash.
//     purpose: 'register' | 'reset_password' | 'change_email'
//     payload: register ma { name, username, password_hash } (OTP sacho pade pachhi j user bane)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'email_verified_at', { type: Sequelize.DATE, allowNull: true, after: 'email' });
    await queryInterface.createTable('email_codes', {
      id: { type: Sequelize.STRING(32), primaryKey: true },
      purpose: { type: Sequelize.STRING(20), allowNull: false },
      email: { type: Sequelize.STRING(254), allowNull: false },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      payload: { type: Sequelize.TEXT, allowNull: true },
      code_hash: { type: Sequelize.STRING(64), allowNull: false },
      attempts: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      expires_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('email_codes', ['expires_at']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('email_codes');
    await queryInterface.removeColumn('users', 'email_verified_at');
  },
};
