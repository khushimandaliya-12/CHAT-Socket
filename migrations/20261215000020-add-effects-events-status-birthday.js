'use strict';

// 1) Message effect: messages.effect ('confetti' | 'hearts' | 'fireworks' | 'snow'), aakhi screen animation
// 2) Group plan / event: events + event_rsvps (Going / Maybe / No), reminded_at = 1 kalak pehla yaad apavyu
// 3) Status + auto-reply: users.status_* ane auto_reply; messages.is_auto_reply (jate gayelo javab)
// 4) Birthday: users.birthday (bija ne fakt divas-mahino dekhay, varsh nahi)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const ref = (model) => ({ type: Sequelize.INTEGER, allowNull: false, references: { model, key: 'id' }, onDelete: 'CASCADE' });

    await queryInterface.addColumn('messages', 'effect', { type: Sequelize.STRING(20), allowNull: true });
    await queryInterface.addColumn('messages', 'is_auto_reply', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false });

    await queryInterface.createTable('events', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: ref('messages'),
      title: { type: Sequelize.STRING(150), allowNull: false },
      location: { type: Sequelize.STRING(200), allowNull: true },
      starts_at: { type: Sequelize.DATE, allowNull: false },
      reminded_at: { type: Sequelize.DATE, allowNull: true },
    });
    await queryInterface.addIndex('events', ['message_id'], { unique: true });
    await queryInterface.addIndex('events', ['starts_at']);

    await queryInterface.createTable('event_rsvps', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      event_id: ref('events'),
      user_id: ref('users'),
      status: { type: Sequelize.STRING(10), allowNull: false }, // going | maybe | no
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('event_rsvps', ['event_id', 'user_id'], { unique: true });

    await queryInterface.addColumn('users', 'status_emoji', { type: Sequelize.STRING(16), allowNull: true });
    await queryInterface.addColumn('users', 'status_text', { type: Sequelize.STRING(80), allowNull: true });
    await queryInterface.addColumn('users', 'status_until', { type: Sequelize.DATE, allowNull: true });
    await queryInterface.addColumn('users', 'auto_reply', { type: Sequelize.STRING(200), allowNull: true });
    await queryInterface.addColumn('users', 'birthday', { type: Sequelize.DATEONLY, allowNull: true });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('users', 'birthday');
    await queryInterface.removeColumn('users', 'auto_reply');
    await queryInterface.removeColumn('users', 'status_until');
    await queryInterface.removeColumn('users', 'status_text');
    await queryInterface.removeColumn('users', 'status_emoji');
    await queryInterface.dropTable('event_rsvps');
    await queryInterface.dropTable('events');
    await queryInterface.removeColumn('messages', 'is_auto_reply');
    await queryInterface.removeColumn('messages', 'effect');
  },
};
