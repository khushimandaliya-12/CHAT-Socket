/**
 * npm run make-admin -- <naam>
 * Aa user ne admin banavo (pehlo admin banavva; pachhi admin panel thi bija ne banavi shakay).
 * Admin role server na DB ma j badlay, browser thi koi pote admin na bani shake.
 */
require('dotenv').config({ quiet: true });
const db = require('../config/db').promise();

const name = process.argv.slice(2).join(' ').trim();
if (!name) {
  console.error('❌ Naam aapo: npm run make-admin -- khushi');
  process.exit(1);
}

(async () => {
  const [result] = await db.query("UPDATE users SET role = 'admin' WHERE name = ?", [name]);
  if (!result.affectedRows) {
    console.error(`❌ "${name}" naam no user malyo nahi`);
    process.exit(1);
  }
  console.log(`✅ "${name}" have admin che. App ma page refresh karo: ⋮ menu ma "🛡️ Admin panel" dekhase.`);
  process.exit(0);
})().catch((err) => {
  console.error('❌', err.message);
  process.exit(1);
});
