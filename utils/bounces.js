const { ImapFlow } = require('imapflow');
const db = require('../config/db').promise();
const { imap } = require('../config/mail');

// ---------- "Address not found" pakdo ----------
// Gmail khota address no mail pehla lai le che, pachhi sender na inbox ma nishfalta no mail mokle che.
// Code mokalya pachhi thodi vaar e mail shodhiye; male to email_codes.undeliverable = 1 (browser e puchhya kare).
// Inbox READ-ONLY khule, ane fakt mailer-daemon na nishfalta vala mail ni tarikh j vanchay (lakhan nahi).
const CHECK_EVERY_MS = 4000;
const WATCH_MS = 2 * 60 * 1000;
const CLOCK_SLACK_MS = 5 * 60 * 1000; // aa computer ane Gmail ni ghadiyal ma farak

const watching = new Map(); // ticket -> { email, sentAt }
let running = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function hasBounced(client, { email, sentAt }) {
  const after = new Date(sentAt - CLOCK_SLACK_MS);
  const found = await client.search(
    { from: 'mailer-daemon', subject: 'Failure', since: after, header: { 'X-Failed-Recipients': email } },
    { uid: true }
  );
  if (!found?.length) return false;
  // IMAP "since" fakt tarikh jue che, etle samay ahi tapaso
  const mails = await client.fetchAll(found, { internalDate: true }, { uid: true });
  return mails.some((m) => new Date(m.internalDate) >= after);
}

// Badha chalu ticket mate EK j connection. Yaadi khali thay etle bandh.
async function run() {
  const client = new ImapFlow({ ...imap.connection, logger: false });
  client.on('error', (err) => console.error('❌ Bounce check connection:', err.message));
  try {
    await client.connect();
    await client.mailboxOpen('INBOX', { readOnly: true });
    while (watching.size) {
      await sleep(CHECK_EVERY_MS);
      await client.noop(); // nava aavela mail ni khabar lo
      for (const [ticket, watch] of [...watching]) {
        if (await hasBounced(client, watch)) {
          await db.query('UPDATE email_codes SET undeliverable = 1 WHERE id = ?', [ticket]);
          watching.delete(ticket);
        } else if (Date.now() - watch.sentAt > WATCH_MS) {
          watching.delete(ticket);
        }
      }
    }
    await client.logout();
  } catch (err) {
    // Aa fakt vadhara ni madad che: na chale to pan code vali rit chalu j rahe
    console.error('❌ Bounce check error:', err.responseText || err.message);
    watching.clear();
    client.close();
  }
}

function watchBounce(ticket, email) {
  if (!imap.enabled) return;
  watching.set(ticket, { email, sentAt: Date.now() });
  if (running) return;
  running = true;
  run().finally(() => {
    running = false;
  });
}

module.exports = { watchBounce };
