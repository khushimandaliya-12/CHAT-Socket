const { Resolver } = require('dns').promises;

// ---------- Code mokalta PEHLA: aa address par email pahochi shake? ----------
// Chokkas mailbox che ke nahi e koi server sachu kahetu nathi (e to code aavva thi j sabit thay).
// Pan khoti spelling, email vagar nu domain ane ashakya Gmail naam ahi j pakdai jaay.
const resolver = new Resolver({ timeout: 3000, tries: 1 });

const TYPO_DOMAINS = {
  'gmail.com': ['gmail.con', 'gmail.co', 'gmail.cm', 'gmail.om', 'gmai.com', 'gmal.com', 'gmial.com', 'gamil.com', 'gmali.com', 'gnail.com', 'gmaill.com', 'gmil.com', 'gail.com'],
  'yahoo.com': ['yahoo.con', 'yaho.com', 'yahooo.com', 'yhaoo.com', 'yahho.com'],
  'hotmail.com': ['hotmail.con', 'hotmial.com', 'hotmal.com', 'hotmai.com'],
  'outlook.com': ['outlook.con', 'outlok.com', 'outllok.com', 'outloook.com'],
};
const CORRECT_DOMAIN = new Map(Object.entries(TYPO_DOMAINS).flatMap(([right, typos]) => typos.map((t) => [t, right])));

// Gmail naam: 6-30 akshar, fakt a-z 0-9 ane . (".": ganatri ma nahi, "+kai" pachhal chale)
const isPossibleGmail = (local) => /^[a-z0-9]{6,30}$/.test(local.split('+')[0].replace(/\./g, ''));

// Domain email le che? (MX record). DNS pote na chale to user ne rokvo nahi -> true
async function acceptsMail(domain) {
  try {
    const records = await resolver.resolveMx(domain);
    return records.some((r) => r.exchange); // khali exchange = "ame email leta nathi"
  } catch (err) {
    return !['ENOTFOUND', 'ENODATA'].includes(err.code);
  }
}

// Barabar hoy to null, nahi to bhool nu lakhan. email normalizeEmail + emailError thi pasar thayelo hovo joie.
async function undeliverableError(email) {
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);

  const right = CORRECT_DOMAIN.get(domain);
  if (right) return `Did you mean ${local}@${right}?`;
  if (domain === 'gmail.com' && !isPossibleGmail(local)) return 'This Gmail address does not exist. Please check the spelling.';
  if (!(await acceptsMail(domain))) return `"${domain}" can't receive email. Please check the spelling.`;
  return null;
}

module.exports = { undeliverableError };
