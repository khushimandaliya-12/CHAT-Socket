'use strict';

// token_version: password badle (athva "badhe thi logout") tyare 1 vadhe.
// Token ma version hoy che; DB nu version alag hoy to e juno token amaany (bija device logout).
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'token_version', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('users', 'token_version');
  },
};
