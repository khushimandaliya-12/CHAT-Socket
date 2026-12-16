const webpush = require('web-push');

// Web Push ni chavi (.env). Na hoy to page bandh hoy tyare ni notification bandh, baki app chale.
// Navi chavi: npm run push:keys   (chavi badlo to badha phone e app ek vaar fari kholvi pade)
const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
const pushEnabled = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);

if (pushEnabled) webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:push@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

module.exports = { webpush, pushEnabled, publicKey: VAPID_PUBLIC_KEY };
