// sequelize-cli aa file vanche che. DB ni details .env mathi aave (code ma password nahi rakhvano)
const { host, port, user, password, database, ssl } = require('./dbOptions');

const db = {
  username: user,
  password,
  database,
  host,
  port,
  dialect: 'mysql',
  dialectOptions: ssl ? { ssl } : {},
};

module.exports = {
  development: db,
  production: db,
};
