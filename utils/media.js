const fs = require('fs');
const path = require('path');
const db = require('../config/db').promise();
const { UPLOAD_DIR, storedName } = require('../middleware/upload');

// Built-in animated emoji sticker: "noto:1f600" athva "noto:1f44d_1f3fb" (emoji na hex code)
const NOTO_RE = /^noto:[0-9a-f]{2,6}(_[0-9a-f]{2,6}){0,7}$/;

// Width/height: aakha ank 1..2000 ma, nahi to null
function cleanSize(v) {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return null;
  return Math.min(Math.max(Math.round(n), 1), 2000);
}

// GIF fakt GIPHY no https link j chale (koi bijo link muki na shake)
function isGiphyUrl(url) {
  if (typeof url !== 'string' || !url || url.length > 600) return false;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return u.protocol === 'https:' && (host === 'giphy.com' || host.endsWith('.giphy.com'));
  } catch {
    return false;
  }
}

// Browser e mokalelu media { kind, url, w, h } check karo. Barabar hoy to saaf object, nahi to null.
//   gif     -> GIPHY https link
//   sticker -> "noto:..." (built-in) athva "/uploads/<naam>" je MARA user_stickers ma hoy
async function checkMedia(media, me) {
  if (!media || typeof media !== 'object') return null;
  const { kind, url } = media;
  const w = cleanSize(media.w);
  const h = cleanSize(media.h);

  if (kind === 'gif') {
    return isGiphyUrl(url) ? { kind: 'gif', url, w, h } : null;
  }

  if (kind === 'sticker' && typeof url === 'string') {
    if (NOTO_RE.test(url)) return { kind: 'sticker', url, w, h };
    // Sticker: fakt mara j sticker mokli shakay
    const name = storedName(url);
    if (!name || !fs.existsSync(path.join(UPLOAD_DIR, name))) return null;
    const [rows] = await db.query('SELECT 1 FROM user_stickers WHERE user_id = ? AND file_url = ? LIMIT 1', [
      me,
      `/uploads/${name}`,
    ]);
    return rows.length ? { kind: 'sticker', url: `/uploads/${name}`, w, h } : null;
  }

  return null;
}

module.exports = { checkMedia };
