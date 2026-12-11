'use strict';

// messages table ma file mate columns umero. File vagar na message ma aa badha NULL rahe.
// file_url = server par file kya che (jem ke /uploads/1734000000-ab12cd.pdf)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('messages', 'file_url', {
      type: Sequelize.STRING(500),
      allowNull: true,
      after: 'text',
    });
    await queryInterface.addColumn('messages', 'file_name', {
      type: Sequelize.STRING(255),
      allowNull: true,
      after: 'file_url',
    });
    await queryInterface.addColumn('messages', 'file_type', {
      type: Sequelize.STRING(100),
      allowNull: true,
      after: 'file_name',
    });
    await queryInterface.addColumn('messages', 'file_size', {
      type: Sequelize.INTEGER,
      allowNull: true,
      after: 'file_type',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('messages', 'file_size');
    await queryInterface.removeColumn('messages', 'file_type');
    await queryInterface.removeColumn('messages', 'file_name');
    await queryInterface.removeColumn('messages', 'file_url');
  },
};
