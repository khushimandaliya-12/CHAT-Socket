const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { cloudinary, enabled } = require('../config/cloudinary');

// Upload thayeli files nu ek j sarnamu. Baki no code fakt file nu NAAM jaane, file kya che e nahi.
//   save(name)      -> multer e UPLOAD_DIR ma mukeli file kayam jagya e mokalo
//   stat(name)      -> { size } athva null (file nathi)
//   remove(name)    -> bhunso (na hoy to chalse, error nahi)
//   list()          -> [{ name, size, mtime }]
//   send(res, name) -> browser ne aapo. Permission check bolavnare PEHLA karvano.
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const localPath = (name) => path.join(UPLOAD_DIR, name);

const local = {
  save: async () => {},
  stat: async (name) => {
    const stat = await fs.promises.stat(localPath(name)).catch(() => null);
    return stat?.isFile() ? { size: stat.size } : null;
  },
  remove: (name) => fs.promises.unlink(localPath(name)),
  list: async () => {
    const names = await fs.promises.readdir(UPLOAD_DIR);
    const files = await Promise.all(
      names.map(async (name) => ({ name, stat: await fs.promises.stat(localPath(name)).catch(() => null) }))
    );
    return files.filter((f) => f.stat?.isFile()).map(({ name, stat }) => ({ name, size: stat.size, mtime: stat.mtime }));
  },
  send: (res, name) =>
    new Promise((resolve, reject) => res.sendFile(localPath(name), (err) => (err ? reject(err) : resolve()))),
};

// "authenticated" = private: Cloudinary ni link sahi (signature) vagar na khule, ane e link browser ne kyarey nathi aapta.
// "raw" = photo pan jem che tem j rahe (Cloudinary kai badle nahi).
const FOLDER = 'chat-app/';
const ASSET = { resource_type: 'raw', type: 'authenticated' };
const LINK_SECONDS = 60;
const TIMEOUT_MS = 30000;

function fetchAsset(name, options) {
  const expires_at = Math.floor(Date.now() / 1000) + LINK_SECONDS;
  return fetch(cloudinary.utils.private_download_url(FOLDER + name, '', { ...ASSET, expires_at }), options);
}

const cloud = {
  save: async (name) => {
    try {
      await cloudinary.uploader.upload(localPath(name), { ...ASSET, public_id: FOLDER + name, timeout: TIMEOUT_MS });
    } finally {
      await local.remove(name).catch(() => {}); // disk par fakt thodi vaar mate hati
    }
  },
  stat: async (name) => {
    const found = await fetchAsset(name, { method: 'HEAD', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (found.status === 404) return null;
    if (!found.ok) throw new Error(`Cloudinary stat failed (${found.status})`);
    return { size: Number(found.headers.get('content-length')) };
  },
  remove: (name) => cloudinary.uploader.destroy(FOLDER + name, { ...ASSET, invalidate: true }),
  list: async () => {
    const files = [];
    let next_cursor;
    do {
      const page = await cloudinary.api.resources({ ...ASSET, prefix: FOLDER, max_results: 500, next_cursor });
      files.push(
        ...page.resources.map((r) => ({ name: r.public_id.slice(FOLDER.length), size: r.bytes, mtime: new Date(r.created_at) }))
      );
      next_cursor = page.next_cursor;
    } while (next_cursor);
    return files;
  },
  send: async (res, name) => {
    const { range } = res.req.headers; // video / audio aagal-pachal karva browser fakt ek bhag mange
    const abort = new AbortController();
    res.once('close', () => abort.abort()); // user e page bandh karyu to download pan bandh
    const file = await fetchAsset(name, { headers: range ? { Range: range } : {}, signal: abort.signal });
    if (!file.ok) throw Object.assign(new Error(`Cloudinary download failed (${file.status})`), { status: file.status });
    res.status(file.status);
    for (const header of ['content-length', 'content-range']) {
      if (file.headers.has(header)) res.set(header, file.headers.get(header));
    }
    res.set('Accept-Ranges', 'bytes');
    if (!res.get('Content-Type')) res.type(path.extname(name));
    await pipeline(Readable.fromWeb(file.body), res);
  },
};

const driver = enabled ? cloud : local;

async function remove(name) {
  if (!name) return;
  await driver.remove(name).catch((err) => {
    if (err.code !== 'ENOENT') console.error('❌ File delete error:', err.message);
  });
}

// Kyarey throw nathi karto: file na male to JSON error aape
async function send(res, name) {
  try {
    await driver.send(res, name);
  } catch (err) {
    if (res.headersSent || res.destroyed) return; // adhvachche browser e bandh karyu
    const missing = err.status === 404 || err.code === 'ENOENT';
    if (!missing) console.error('❌ File send error:', err.message);
    for (const header of ['Content-Disposition', 'Content-Type', 'Cache-Control']) res.removeHeader(header);
    res.status(missing ? 404 : 502).json({ error: missing ? 'File not found' : 'Could not load the file. Please try again.' });
  }
}

module.exports = { UPLOAD_DIR, save: driver.save, stat: driver.stat, list: driver.list, remove, send };
