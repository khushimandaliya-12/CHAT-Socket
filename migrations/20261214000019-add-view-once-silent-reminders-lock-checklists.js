'use strict';

// 1) View once photo: messages.view_once + viewed_at (kholya pachhi file bhunsay, file_url NULL)
// 2) Silent message: messages.silent (samne vala ne notification nahi)
// 3) Message reminder: message_reminders (fakt mara mate, samaye "reminder" event)
// 4) Chat lock: users.chat_lock_pin_hash (bcrypt) + chat_settings.locked
// 5) Group checklist: checklists + checklist_items (koi pan member tick kare)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const ref = (model, allowNull = false, onDelete = 'CASCADE') => ({
      type: Sequelize.INTEGER,
      allowNull,
      references: { model, key: 'id' },
      onDelete,
    });
    const createdAt = { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };

    await queryInterface.addColumn('messages', 'view_once', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false });
    await queryInterface.addColumn('messages', 'viewed_at', { type: Sequelize.DATE, allowNull: true });
    await queryInterface.addColumn('messages', 'silent', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false });

    await queryInterface.createTable('message_reminders', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: ref('users'),
      message_id: ref('messages'),
      remind_at: { type: Sequelize.DATE, allowNull: false },
      created_at: createdAt,
    });
    await queryInterface.addIndex('message_reminders', ['user_id', 'message_id'], { unique: true });
    await queryInterface.addIndex('message_reminders', ['remind_at']);

    await queryInterface.addColumn('users', 'chat_lock_pin_hash', { type: Sequelize.STRING(100), allowNull: true });
    await queryInterface.addColumn('chat_settings', 'locked', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false });

    await queryInterface.createTable('checklists', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: ref('messages'),
      title: { type: Sequelize.STRING(200), allowNull: false },
    });
    await queryInterface.addIndex('checklists', ['message_id'], { unique: true });

    await queryInterface.createTable('checklist_items', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      checklist_id: ref('checklists'),
      text: { type: Sequelize.STRING(200), allowNull: false },
      position: { type: Sequelize.INTEGER, allowNull: false },
      added_by: ref('users', true, 'SET NULL'),
      done_by: ref('users', true, 'SET NULL'),
      done_at: { type: Sequelize.DATE, allowNull: true },
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('checklist_items');
    await queryInterface.dropTable('checklists');
    await queryInterface.removeColumn('chat_settings', 'locked');
    await queryInterface.removeColumn('users', 'chat_lock_pin_hash');
    await queryInterface.dropTable('message_reminders');
    await queryInterface.removeColumn('messages', 'silent');
    await queryInterface.removeColumn('messages', 'viewed_at');
    await queryInterface.removeColumn('messages', 'view_once');
  },
};
