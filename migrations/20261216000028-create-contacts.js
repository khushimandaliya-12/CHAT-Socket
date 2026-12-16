'use strict';

// Contact + chat request. Be jan vachche EK j line (user_low = nano id, jethi 5-9 ane 9-5 ek j).
//   accepted_at NULL = request baki che (requested_by e mokli), bharelu = banne contact che
//   requested_by NULL = aa feature pehla thi vaat karta hata
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const userRef = (allowNull) => ({
      type: Sequelize.INTEGER,
      allowNull,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    });
    await queryInterface.createTable('contacts', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_low: userRef(false),
      user_high: userRef(false),
      requested_by: userRef(true),
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      accepted_at: { type: Sequelize.DATE, allowNull: true },
    });
    await queryInterface.addIndex('contacts', ['user_low', 'user_high'], { unique: true });

    // Pehla message ke call thayelo hoy e badha contact j che: juni chat evi ne evi rahe
    await queryInterface.sequelize.query(
      `INSERT IGNORE INTO contacts (user_low, user_high, accepted_at)
       SELECT LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id), NOW() FROM messages
         WHERE receiver_id IS NOT NULL AND sender_id <> receiver_id
       UNION
       SELECT LEAST(user_id, peer_id), GREATEST(user_id, peer_id), NOW() FROM call_logs
         WHERE peer_id IS NOT NULL AND user_id <> peer_id`
    );
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('contacts');
  },
};
