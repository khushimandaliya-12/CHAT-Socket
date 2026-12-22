'use strict';

const { addForeignKeyColumn } = require('../utils/migrationHelpers');

// Pin: messages.pinned_at / pinned_by (chat na upar dekhay)
// Link preview: messages.link_preview (JSON lakhan: { url, title, description, image, site })
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('messages', 'pinned_at', { type: Sequelize.DATE, allowNull: true, after: 'deleted_at' });
    await addForeignKeyColumn(queryInterface, 'messages', 'pinned_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      after: 'pinned_at',
      references: { model: 'users', key: 'id' },
    });
    await queryInterface.addColumn('messages', 'link_preview', { type: Sequelize.TEXT, allowNull: true, after: 'file_size' });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('messages', 'link_preview');
    await queryInterface.removeColumn('messages', 'pinned_by');
    await queryInterface.removeColumn('messages', 'pinned_at');
  },
};
