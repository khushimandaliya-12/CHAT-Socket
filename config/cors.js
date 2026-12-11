// React app kaya kaya URL thi khule che (CORS). .env ma CLIENT_URL, alpviram (,) thi ek karta vadhu:
//   CLIENT_URL=http://localhost:3000,http://192.168.1.163:3000
// Express ane Socket.io banne aa j list vapre che.
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((url) => url.trim().replace(/\/+$/, ''))
  .filter(Boolean);

module.exports = { allowedOrigins };
