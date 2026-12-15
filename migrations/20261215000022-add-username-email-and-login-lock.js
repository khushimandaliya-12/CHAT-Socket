'use strict';

const { usernameFromName } = require('../utils/username');

// Professional ID + account lock:
//   username      = login ID (unique, nana akshar). "name" have fakt dekhadva nu naam, etle be sarkha naam chale.
//   email         = unique; juna users pase na hoy etle NULL chale (Profile ma umeri shake)
//   failed_logins = lagataar khota password; locked_until = tya sudhi login bandh
// Juna users: naam mathi username bane ("Maitri" -> "maitri"). Password e no e j rahe.
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('users', 'username', { type: Sequelize.STRING(30), allowNull: true, after: 'id' });
    await queryInterface.addColumn('users', 'email', { type: Sequelize.STRING(254), allowNull: true, after: 'name' });
    await queryInterface.addColumn('users', 'failed_logins', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 });
    await queryInterface.addColumn('users', 'locked_until', { type: Sequelize.DATE, allowNull: true });

    const [users] = await queryInterface.sequelize.query('SELECT id, name FROM users ORDER BY id');
    const taken = new Set();
    for (const { id, name } of users) {
      const base = usernameFromName(name);
      // Naam mathi username na bane, ke e lewai gayu hoy -> pachhal id jodo
      const username = base && !taken.has(base) ? base : `${(base || 'user').slice(0, 18)}_${id}`;
      taken.add(username);
      await queryInterface.sequelize.query('UPDATE users SET username = ? WHERE id = ?', { replacements: [username, id] });
    }

    await queryInterface.changeColumn('users', 'username', { type: Sequelize.STRING(30), allowNull: false });
    await queryInterface.addIndex('users', ['username'], { unique: true, name: 'users_username_unique' });
    await queryInterface.addIndex('users', ['email'], { unique: true, name: 'users_email_unique' });
    await queryInterface.removeIndex('users', 'name');
  },

  // Dhyan: be user nu naam sarkhu hoy to "name" pachhu unique na thai shake, pehla naam badalva pade
  down: async (queryInterface) => {
    await queryInterface.addIndex('users', ['name'], { unique: true, name: 'name' });
    await queryInterface.removeColumn('users', 'locked_until');
    await queryInterface.removeColumn('users', 'failed_logins');
    await queryInterface.removeColumn('users', 'email');
    await queryInterface.removeColumn('users', 'username');
  },
};
