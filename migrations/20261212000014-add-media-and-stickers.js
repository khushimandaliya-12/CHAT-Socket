'use strict';

// GIF / sticker message: messages ma media_kind ('gif' | 'sticker'), media_url, media_w, media_h
// user_stickers = user e potana mate save karela sticker (uploads ma file)
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('messages', 'media_kind', { type: Sequelize.STRING(16), allowNull: true });
    await queryInterface.addColumn('messages', 'media_url', { type: Sequelize.STRING(600), allowNull: true });
    await queryInterface.addColumn('messages', 'media_w', { type: Sequelize.SMALLINT, allowNull: true });
    await queryInterface.addColumn('messages', 'media_h', { type: Sequelize.SMALLINT, allowNull: true });

    await queryInterface.createTable('user_stickers', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: { type: Sequelize.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
      file_url: { type: Sequelize.STRING(255), allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    });
    await queryInterface.addIndex('user_stickers', ['user_id']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('user_stickers');
    await queryInterface.removeColumn('messages', 'media_h');
    await queryInterface.removeColumn('messages', 'media_w');
    await queryInterface.removeColumn('messages', 'media_url');
    await queryInterface.removeColumn('messages', 'media_kind');
  },
};
