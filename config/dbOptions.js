// DB connection ni settings ek j jagya e: app (config/db.js) ane migrations (sequelize.config.js) banne aa j vapre.
//   Local XAMPP : DB_PORT=3306, DB_SSL=false (.env ma na lakho to pan aa j)
//   TiDB Cloud  : DB_PORT=4000, DB_SSL=true  (TiDB SSL vagar connection nathi leto)
require('dotenv').config();

const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL } = process.env;

module.exports = {
  host: DB_HOST,
  port: Number(DB_PORT) || 3306,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  // Certificate check chalu: koi vachche nakli server banine data na vanchi shake
  ssl: DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
};
