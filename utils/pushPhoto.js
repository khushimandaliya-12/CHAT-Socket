const crypto = require('crypto');

// Notification ma mokalnar no photo. Page bandh hoy tyare login token nathi hotu,
// etle server pote sahi (signature) kareli, thoda divas j chale evi link aape che. Biji koi file aanathi na khule.
const VALID_MS = 2 * 24 * 60 * 60 * 1000;

const sign = (name, until) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`push-photo:${name}:${until}`).digest('hex');

function photoLink(avatarUrl) {
  if (!avatarUrl) return null;
  const name = avatarUrl.split('/').pop();
  const until = Date.now() + VALID_MS;
  return `/push/photo/${encodeURIComponent(name)}?until=${until}&sign=${sign(name, until)}`;
}

function isValidLink(name, until, given) {
  const expected = Buffer.from(sign(name, until));
  const actual = Buffer.from(String(given));
  return Number(until) > Date.now() && actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = { photoLink, isValidLink };
