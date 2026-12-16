const { pushEnabled, publicKey } = require('../config/push');
const { saveSubscription, removeSubscription } = require('../utils/push');
const path = require('path');
const { UPLOAD_DIR, storedName } = require('../middleware/upload');
const { isValidLink } = require('../utils/pushPhoto');
const { serverError } = require('../utils/http');

// GET /push/key -> { key } (null = server par push bandh che)
function getKey(req, res) {
  res.json({ key: pushEnabled ? publicKey : null });
}

// POST /push/subscribe { endpoint, keys: { p256dh, auth } } -> aa browser ne mara naam par notification
async function subscribe(req, res) {
  try {
    if (!(await saveSubscription(req.user, req.body))) return res.status(400).json({ error: 'Invalid push subscription' });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// POST /push/unsubscribe { endpoint } -> logout vakhte
async function unsubscribe(req, res) {
  try {
    await removeSubscription(req.user.id, req.body.endpoint);
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
}

// GET /push/photo/:name?until=&sign= -> notification ma mokalnar no photo (token vagar, server ni sahi thi)
function photo(req, res) {
  const name = storedName(`/uploads/${req.params.name}`);
  if (!name || !isValidLink(name, req.query.until, req.query.sign)) return res.status(403).json({ error: 'Link expired' });
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, max-age=86400');
  res.sendFile(path.join(UPLOAD_DIR, name), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'File not found' });
  });
}

module.exports = { getKey, subscribe, unsubscribe, photo };
