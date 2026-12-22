const mysql = require('mysql2');
const dbOptions = require('./dbOptions');

const pool = mysql.createPool({
  ...dbOptions,
  charset: 'utf8mb4',
  connectionLimit: 10,
});

// server chalu thay tyare ek vaar check karo ke DB jodaay che ke nahi
pool.getConnection((err, connection) => {
  if (err) {
    console.error('❌ MySQL connection failed:', err.message);
    return;
  }
  console.log('✅ MySQL connected:', dbOptions.database);
  connection.release();
});

module.exports = pool;