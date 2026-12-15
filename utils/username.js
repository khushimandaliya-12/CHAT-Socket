// ---------- Username (login ID) ane email na niyam ----------
const USERNAME_MIN = 3;
const USERNAME_MAX = 30;
// Nana akshar thi sharu; pachhi a-z, 0-9, ane vacche . ke _ (chhelle ke be sathe nahi)
const USERNAME_RE = /^[a-z](?:[a-z0-9]|[._](?=[a-z0-9]))*$/;
// Koi "admin" bani ne bija ne chhetri na shake
const RESERVED = new Set(['admin', 'administrator', 'moderator', 'root', 'security', 'support', 'system']);

const EMAIL_MAX = 254;
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');
const normalizeUsername = (value) => cleanText(value).toLowerCase();
const normalizeEmail = (value) => cleanText(value).toLowerCase();

// Barabar hoy to null, nahi to bhool nu lakhan
function usernameError(username) {
  if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
    return `Username must be ${USERNAME_MIN} to ${USERNAME_MAX} characters`;
  }
  if (!USERNAME_RE.test(username)) {
    return 'Username must start with a letter and use only letters, numbers, dots and underscores';
  }
  if (RESERVED.has(username)) return 'This username is not allowed, try another';
  return null;
}

function emailError(email) {
  return email.length <= EMAIL_MAX && EMAIL_RE.test(email) ? null : 'Enter a valid email address';
}

// "Khushi Patel" -> "khushi.patel". Na bane (jem ke Gujarati lipi) to null.
function usernameFromName(name) {
  const username = normalizeUsername(name)
    .replace(/[^a-z0-9]+/g, '.')
    .slice(0, USERNAME_MAX)
    .replace(/^[^a-z]+|\.+$/g, '');
  return usernameError(username) ? null : username;
}

module.exports = { cleanText, normalizeUsername, normalizeEmail, usernameError, emailError, usernameFromName };
