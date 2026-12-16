const crypto = require('crypto');

// ======================================================================
//  Notification ni chitthi (page bandh hoy tyare phone pase login token nathi hotu).
//  Server pote sahi (signature) kare che, thoda divas j chale, ane EK J kaam thay:
//    photo -> mokalnar no photo jovo,  reply -> e j chat ma javab mokalvo / vanchelu karvu
//  Aa chitthi thi login thatu nathi ane biju kai vanchatu nathi.
// ======================================================================
const VALID_MS = 2 * 24 * 60 * 60 * 1000;

const sign = (text) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(text).digest('base64url');
function isSigned(text, given) {
  const expected = Buffer.from(sign(text));
  const actual = Buffer.from(String(given));
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// ---------- Photo ----------
function photoLink(avatarUrl) {
  if (!avatarUrl) return null;
  const name = avatarUrl.split('/').pop();
  const until = Date.now() + VALID_MS;
  return `/push/photo/${encodeURIComponent(name)}?until=${until}&sign=${sign(`photo:${name}:${until}`)}`;
}
const isPhotoLink = (name, until, given) => Number(until) > Date.now() && isSigned(`photo:${name}:${until}`, given);

// ---------- Reply ----------
// version = users.token_version: password badle / badhe thi logout -> juni notification thi javab na jay
function replyTicket({ userId, version, chat }) {
  const data = Buffer.from(JSON.stringify({ userId, version, chat, until: Date.now() + VALID_MS })).toString('base64url');
  return `${data}.${sign(`reply:${data}`)}`;
}
// Barabar hoy to { userId, version, chat }, nahi to null
function readReplyTicket(ticket) {
  const [data, given] = String(ticket).split('.');
  if (!data || !given || !isSigned(`reply:${data}`, given)) return null;
  const ticketData = JSON.parse(Buffer.from(data, 'base64url').toString());
  return ticketData.until > Date.now() ? ticketData : null;
}

module.exports = { photoLink, isPhotoLink, replyTicket, readReplyTicket };
