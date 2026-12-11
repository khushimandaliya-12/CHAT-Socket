// sequelize-cli aa file vanche che. DB ni details .env mathi aave (code ma password nahi rakhvano)
require('dotenv').config();

const db = {
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  host: process.env.DB_HOST,
  dialect: 'mysql',
};

module.exports = {
  development: db,
  production: db,
};
