'use strict';

// Admin panel:
//   users.role ('user' | 'admin'), users.banned_at (ban hoy to login / socket nahi)
//   message_reports  = user e karelo "Report" (admin ni yaadi)
//   announcements    = badha ni screen par upar patti (active = 1 hoy e j dekhay)
//   activity_logs    = login, khota login, admin na kaam (kone, kyare, shu)
//   app_settings     = registration chalu/bandh, max file size jeva niyam (key -> value)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const userRef = (allowNull, onDelete) => ({
      type: Sequelize.INTEGER,
      allowNull,
      references: { model: 'users', key: 'id' },
      onDelete,
    });
    const createdAt = { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };

    await queryInterface.addColumn('users', 'role', { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'user' });
    await queryInterface.addColumn('users', 'banned_at', { type: Sequelize.DATE, allowNull: true });

    await queryInterface.createTable('message_reports', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      message_id: { type: Sequelize.INTEGER, allowNull: false, references: { model: 'messages', key: 'id' }, onDelete: 'CASCADE' },
      reporter_id: userRef(false, 'CASCADE'),
      reason: { type: Sequelize.STRING(300), allowNull: true },
      status: { type: Sequelize.STRING(12), allowNull: false, defaultValue: 'open' }, // open | resolved | dismissed
      resolved_by: userRef(true, 'SET NULL'),
      resolved_at: { type: Sequelize.DATE, allowNull: true },
      created_at: createdAt,
    });
    await queryInterface.addIndex('message_reports', ['message_id', 'reporter_id'], { unique: true });
    await queryInterface.addIndex('message_reports', ['status']);

    await queryInterface.createTable('announcements', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      text: { type: Sequelize.STRING(300), allowNull: false },
      level: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'info' }, // info | warning
      active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_by: userRef(true, 'SET NULL'),
      created_at: createdAt,
    });

    await queryInterface.createTable('activity_logs', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: userRef(true, 'SET NULL'), // kone karyu (khota login ma null hoy shake)
      action: { type: Sequelize.STRING(40), allowNull: false },
      detail: { type: Sequelize.STRING(255), allowNull: true },
      ip: { type: Sequelize.STRING(64), allowNull: true },
      created_at: createdAt,
    });
    await queryInterface.addIndex('activity_logs', ['created_at']);

    await queryInterface.createTable('app_settings', {
      key: { type: Sequelize.STRING(50), primaryKey: true },
      value: { type: Sequelize.STRING(200), allowNull: false },
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('app_settings');
    await queryInterface.dropTable('activity_logs');
    await queryInterface.dropTable('announcements');
    await queryInterface.dropTable('message_reports');
    await queryInterface.removeColumn('users', 'banned_at');
    await queryInterface.removeColumn('users', 'role');
  },
};
