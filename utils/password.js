const bcrypt = require('bcrypt');

// ---------- Password na niyam (register + password badlo banne mate) ----------
// Dhyan: frontend/k-learning/src/utils/password.js ma aa j niyam screen par batavva mate che. Banne sathe badalvu.
const SALT_ROUNDS = 10; // bcrypt ketlu mahenat kare. Vadhu = vadhu safe pan dhimu.
const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72; // bcrypt fakt pehla 72 byte j vanche che

// Sauthi pehla try thata password. Pachhal aank / chihn lagadvathi ("password123!") majboot na bane.
const COMMON_WORDS = new Set([
  'abc', 'abcd', 'abcde', 'abcdef', 'admin', 'asdf', 'asdfgh', 'dragon', 'football', 'hello', 'iloveyou', 'india',
  'krishna', 'letmein', 'love', 'monkey', 'pass', 'password', 'qwer', 'qwert', 'qwerty', 'qwertyuiop', 'test', 'user', 'welcome',
]);

// Barabar hoy to null, nahi to bhool nu lakhan.
function passwordError(password) {
  if (password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters`;
  if (Buffer.byteLength(password) > PASSWORD_MAX_BYTES) return 'Password is too long';
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Password must have at least one letter and one number';
  if (COMMON_WORDS.has(password.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, ''))) return 'This password is too common, choose another';
  return null;
}

const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

// User na hoy to pan etlo j samay lage (samay mapi ne "aa username che ke nahi" khabar na pade)
const dummyHash = hashPassword('no-such-user');
async function checkPassword(password, hash) {
  const ok = await bcrypt.compare(password, hash || (await dummyHash));
  return Boolean(hash) && ok;
}

module.exports = { passwordError, hashPassword, checkPassword };
