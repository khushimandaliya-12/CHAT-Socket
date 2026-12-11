'use strict';

// messages table ma status mate 2 columns:
//   delivered_at = samne vala na browser sudhi pahonchyo (✓✓ grey)
//   seen_at      = samne vala e chat kholi ne joyo     (✓✓ blue)
// Banne NULL hoy etle fakt server par save thayo (✓)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('messages', 'delivered_at', {
      type: Sequelize.DATE,
      allowNull: true,
      after: 'file_size',
    });
    await queryInterface.addColumn('messages', 'seen_at', {
      type: Sequelize.DATE,
      allowNull: true,
      after: 'delivered_at',
    });
    // "mara na vanchela message" jaldi shodhva mate
    await queryInterface.addIndex('messages', ['receiver_id', 'seen_at']);
  },

  down: async (queryInterface) => {
    await queryInterface.removeIndex('messages', ['receiver_id', 'seen_at']);
    await queryInterface.removeColumn('messages', 'seen_at');
    await queryInterface.removeColumn('messages', 'delivered_at');
  },
};
