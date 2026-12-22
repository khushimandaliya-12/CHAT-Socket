// Email (OTP) mokalva ni settings, .env mathi. Be rasta, BREVO_API_KEY hoy to e pehla:
//   Brevo : HTTPS thi jaay. Live (Render free) par aa j chale, karan ke tya SMTP na port bandh che.
//   SMTP  : Gmail. SMTP_PASS = "App Password" (Gmail no asal password nahi).
const { BREVO_API_KEY, MAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, IMAP_HOST } = process.env;
const port = Number(SMTP_PORT) || 465;
const sender = MAIL_FROM || SMTP_USER;
const auth = { user: SMTP_USER, pass: (SMTP_PASS || '').replace(/\s/g, '') }; // Google "abcd efgh ..." space sathe batave che

function pickProvider() {
  if (BREVO_API_KEY && sender) return 'brevo';
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) return 'smtp';
  return null;
}
const provider = pickProvider();

module.exports = {
  // null = email bandh: register OTP vagar chale, forgot password na chale
  provider,
  from: { name: 'Chat App', address: sender },
  brevoApiKey: BREVO_API_KEY,
  transport: {
    host: SMTP_HOST,
    port,
    secure: port === 465, // 465 = pehlethi j TLS
    requireTLS: port !== 465, // 587 = STARTTLS farajiyat (password khulla ma na jaay)
    auth,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  },
  // Sender nu inbox: fakt "Address not found" mail shodhva (utils/bounces.js). IMAP_HOST khali = bandh.
  // Brevo ma e mail Gmail na inbox ma nathi aavto, etle fakt SMTP sathe.
  imap: {
    enabled: provider === 'smtp' && Boolean(IMAP_HOST),
    connection: { host: IMAP_HOST, port: 993, secure: true, auth },
  },
};
