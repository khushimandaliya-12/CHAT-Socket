/**
 * npm run tunnel
 * App ne internet par mukko: ngrok no kayam no link https://<NGROK_DOMAIN> -> http://localhost:<PORT>
 *
 * Joie:  backend chalu ("npm start"), ane .env ma NGROK_DOMAIN + NGROK_AUTHTOKEN
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 7000;
const DOMAIN = (process.env.NGROK_DOMAIN || '').trim();
const AUTHTOKEN = (process.env.NGROK_AUTHTOKEN || '').trim();

// ngrok.exe: .env (NGROK_PATH) -> winget no install folder -> PATH
function findNgrok() {
  if (process.env.NGROK_PATH) return process.env.NGROK_PATH;
  const packages = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  const dir = fs.existsSync(packages) && fs.readdirSync(packages).find((d) => /^ngrok\.ngrok/i.test(d));
  const exe = dir && path.join(packages, dir, 'ngrok.exe');
  return exe && fs.existsSync(exe) ? exe : 'ngrok';
}

if (!DOMAIN || !AUTHTOKEN) {
  console.error('❌ backend/.env ma NGROK_DOMAIN ane NGROK_AUTHTOKEN banne joie (ngrok dashboard mathi).');
  process.exit(1);
}

console.log(`🌐 Live link: https://${DOMAIN}  (bandh karva: Ctrl + C)\n`);
// Token env variable thi aapiye (command line ma nahi, jethi process list ma na dekhay)
const ngrok = spawn(findNgrok(), ['http', `--domain=${DOMAIN}`, String(PORT)], {
  stdio: 'inherit',
  env: { ...process.env, NGROK_AUTHTOKEN: AUTHTOKEN },
});

ngrok.on('error', (err) => {
  console.error(`❌ ngrok chalu na thayu: ${err.message}`);
  process.exit(1);
});
ngrok.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => ngrok.kill('SIGINT'));
