'use strict';

// 1) scheduled_messages: "pachhi mokalo". send_at aave tyare server messages ma mukine mokle ane aa row kadhe.
//    Private: receiver_id, group: group_id (ek j bharay).
// 2) Group poll: messages ni ek row (text = "📊 prashn", list/search/reply ma dekhay) + polls + options + votes.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const ref = (model, allowNull = false) => ({
      type: Sequelize.INTEGER,
      allowNull,
      references: { model, key: 'id' },
      onDelete: 'CASCADE',
    });
    const createdAt = { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };

    await queryInterface.createTable('scheduled_messages', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      sender_id: ref('users'),
      receiver_id: ref('users', true),
      group_id: ref('chat_groups', true),
      text: { type: Sequelize.TEXT, allowNull: false },
      send_at: { type: Sequelize.DATE, allowNull: false },
      created_at: createdAt,
    });
    await queryInterface.addIndex('scheduled_messages', ['send_at']); // scheduler jaldi shodhe
    await queryInterface.addIndex('scheduled_messages', ['sender_id']);

    await queryInterface.createTable('polls', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: ref('messages'),
      question: { type: Sequelize.STRING(300), allowNull: false },
      multiple: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false }, // ek thi vadhu vote?
    });
    await queryInterface.addIndex('polls', ['message_id'], { unique: true });

    await queryInterface.createTable('poll_options', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      poll_id: ref('polls'),
      text: { type: Sequelize.STRING(100), allowNull: false },
      position: { type: Sequelize.INTEGER, allowNull: false },
    });

    await queryInterface.createTable('poll_votes', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      poll_id: ref('polls'),
      option_id: ref('poll_options'),
      user_id: ref('users'),
      created_at: createdAt,
    });
    await queryInterface.addIndex('poll_votes', ['option_id', 'user_id'], { unique: true });
    await queryInterface.addIndex('poll_votes', ['poll_id', 'user_id']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('poll_votes');
    await queryInterface.dropTable('poll_options');
    await queryInterface.dropTable('polls');
    await queryInterface.dropTable('scheduled_messages');
  },
};
