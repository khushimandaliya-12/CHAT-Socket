const db = require('../config/db').promise();
const { MAX_MB } = require('../middleware/upload');

// ---------- App settings (admin panel thi badlay) ----------
// DB ma na hoy to aa default. max_file_size_mb .env na MAX_FILE_SIZE_MB thi vadhu na thay (upload ni hadd).
const DEFAULTS = { registration_open: true, max_file_size_mb: MAX_MB };

let cache = null; // vaar-vaar DB na puchhvu pade; badlay tyare taju

async function getSettings() {
  if (cache) return cache;
  const [rows] = await db.query('SELECT `key`, value FROM app_settings');
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  cache = {
    registration_open: saved.registration_open === undefined ? DEFAULTS.registration_open : saved.registration_open === 'true',
    max_file_size_mb: saved.max_file_size_mb === undefined ? DEFAULTS.max_file_size_mb : Number(saved.max_file_size_mb),
  };
  return cache;
}

// changes = { registration_open?: boolean, max_file_size_mb?: number }. Khotu hoy to { error }.
async function updateSettings(changes) {
  const rows = [];
  if ('registration_open' in changes) {
    if (typeof changes.registration_open !== 'boolean') return { error: 'Invalid registration setting' };
    rows.push(['registration_open', String(changes.registration_open)]);
  }
  if ('max_file_size_mb' in changes) {
    const mb = Number(changes.max_file_size_mb);
    if (!Number.isInteger(mb) || mb < 1 || mb > MAX_MB) return { error: `Max file size must be 1 to ${MAX_MB} MB` };
    rows.push(['max_file_size_mb', String(mb)]);
  }
  if (!rows.length) return { error: 'Nothing to change' };
  await db.query('INSERT INTO app_settings (`key`, value) VALUES ? ON DUPLICATE KEY UPDATE value = VALUES(value)', [rows]);
  cache = null;
  return { settings: await getSettings() };
}

module.exports = { getSettings, updateSettings, MAX_UPLOAD_MB: MAX_MB };
