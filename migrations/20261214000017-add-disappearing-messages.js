'use strict';

// Disappearing messages (aapo aap bhunsata message):
//   disappearing_timers = chat no timer. Aakhi chat mate EK j (banne user / badha members sarkhu jue).
//     Group: group_id.  Private: user_low + user_high (nano id pehla, etle 5-9 ane 9-5 ek j row).
//     Timer bandh = row j nahi.
//   messages.expires_at = aa samay pachhi message bhunsay. Timer chalu hoy tyare mokalela message ma j bharay.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const userRef = (allowNull, onDelete) => ({
      type: Sequelize.INTEGER,
      allowNull,
      references: { model: 'users', key: 'id' },
      onDelete,
    });

    await queryInterface.createTable('disappearing_timers', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      group_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'chat_groups', key: 'id' },
        onDelete: 'CASCADE',
      },
      user_low: userRef(true, 'CASCADE'),
      user_high: userRef(true, 'CASCADE'),
      seconds: { type: Sequelize.INTEGER, allowNull: false },
      set_by: userRef(true, 'SET NULL'),
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    // MySQL ma unique index NULL ne gantu nathi, etle group row ane private row bhega rahi shake
    await queryInterface.addIndex('disappearing_timers', ['group_id'], { unique: true });
    await queryInterface.addIndex('disappearing_timers', ['user_low', 'user_high'], { unique: true });

    await queryInterface.addColumn('messages', 'expires_at', { type: Sequelize.DATE, allowNull: true });
    await queryInterface.addIndex('messages', ['expires_at']); // sweeper jaldi shodhe
  },

  down: async (queryInterface) => {
    await queryInterface.removeIndex('messages', ['expires_at']);
    await queryInterface.removeColumn('messages', 'expires_at');
    await queryInterface.dropTable('disappearing_timers');
  },
};
