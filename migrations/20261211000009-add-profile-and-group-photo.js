'use strict';

// Profile: users.avatar_url (photo) ane users.about (nanu lakhan)
// Group photo: chat_groups.avatar_url
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'avatar_url', { type: Sequelize.STRING(500), allowNull: true, after: 'name' });
    await queryInterface.addColumn('users', 'about', { type: Sequelize.STRING(200), allowNull: true, after: 'avatar_url' });
    await queryInterface.addColumn('chat_groups', 'avatar_url', { type: Sequelize.STRING(500), allowNull: true, after: 'name' });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('chat_groups', 'avatar_url');
    await queryInterface.removeColumn('users', 'about');
    await queryInterface.removeColumn('users', 'avatar_url');
  },
};
