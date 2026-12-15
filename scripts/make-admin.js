/**
 * npm run make-admin -- <username>
 * Aa user ne admin banavo (pehlo admin banavva; pachhi admin panel thi bija ne banavi shakay).
 * Admin role server na DB ma j badlay, browser thi koi pote admin na bani shake.
 */
require('dotenv').config({ quiet: true });
const db = require('../config/db').promise();
const { normalizeUsername } = require('../utils/username');

const username = normalizeUsername(process.argv[2]);
if (!username) {
  console.error('❌ Username aapo: npm run make-admin -- khushi');
  process.exit(1);
}

(async () => {
  const [result] = await db.query("UPDATE users SET role = 'admin' WHERE username = ?", [username]);
  if (!result.affectedRows) {
    console.error(`❌ "${username}" username no user malyo nahi`);
    process.exit(1);
  }
  console.log(`✅ "${username}" have admin che. App ma page refresh karo: ⋮ menu ma "🛡️ Admin panel" dekhase.`);
  process.exit(0);
})().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
