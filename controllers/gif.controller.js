// GIPHY mathi GIF lavo. API key fakt server par (.env GIPHY_API_KEY), browser ne kyarey na male.
const GIPHY_BASE = 'https://api.giphy.com/v1/gifs';
const LIMIT = 24;
const TIMEOUT_MS = 8000;

// offset query mathi: 0 ke vadhu aakho ank (GIPHY 4999 thi vadhu offset nathi aapatu)
function cleanOffset(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 4999) : 0;
}

// GIPHY no ek GIF -> aapdo nano aakar { id, title, url, preview, w, h }
function shapeGif(g) {
  const fw = g?.images?.fixed_width || {};
  const small = g?.images?.fixed_width_small || {};
  const url = fw.webp || fw.url;
  if (!url) return null;
  return {
    id: g.id,
    title: g.title || '',
    url,
    preview: small.webp || small.url || url,
    w: Number(fw.width) || null,
    h: Number(fw.height) || null,
  };
}

// GIPHY ne call karo ane javab mokalo. extra = search mate { q }
async function fetchGifs(res, endpoint, offset, extra = {}) {
  const apiKey = (process.env.GIPHY_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'GIF search is not set up yet (add GIPHY_API_KEY to backend .env)' });
  }
  const params = new URLSearchParams({ api_key: apiKey, limit: String(LIMIT), offset: String(offset), rating: 'pg-13', ...extra });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS); // 8 second ma javab nahi to chhodi do
  try {
    const r = await fetch(`${GIPHY_BASE}/${endpoint}?${params}`, { signal: controller.signal });
    if (!r.ok) throw new Error(`GIPHY ${r.status}`);
    const body = await r.json();
    const items = (Array.isArray(body?.data) ? body.data : []).map(shapeGif).filter(Boolean);
    const next = offset + items.length;
    const total = Number(body?.pagination?.total_count) || 0;
    res.json({ items, next_offset: items.length && total > next ? next : null });
  } catch (err) {
    console.error('❌ GIPHY error:', err.message); // key log ma nahi (URL nathi chhapta)
    res.status(502).json({ error: 'Could not load GIFs' });
  } finally {
    clearTimeout(timer);
  }
}

// GET /gifs/trending?offset=N
function trending(req, res) {
  return fetchGifs(res, 'trending', cleanOffset(req.query.offset));
}

// GET /gifs/search?q=TEXT&offset=N
function search(req, res) {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q || q.length > 50) return res.status(400).json({ error: 'Search text must be 1-50 characters' });
  return fetchGifs(res, 'search', cleanOffset(req.query.offset), { q });
}

module.exports = { trending, search };
