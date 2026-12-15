// Email (OTP) mokalva ni settings, .env mathi. Gmail mate SMTP_PASS = "App Password" (Gmail no asal password nahi).
const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, IMAP_HOST } = process.env;
const port = Number(SMTP_PORT) || 465;
const enabled = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
const auth = { user: SMTP_USER, pass: (SMTP_PASS || '').replace(/\s/g, '') }; // Google "abcd efgh ..." space sathe batave che

module.exports = {
  // Khali hoy to email bandh: register OTP vagar chale, forgot password na chale
  enabled,
  from: { name: 'Chat App', address: SMTP_USER },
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
  // Sender nu inbox: fakt "Address not found" mail shodhva (utils/bounces.js). IMAP_HOST khali = bandh
  imap: {
    enabled: enabled && Boolean(IMAP_HOST),
    connection: { host: IMAP_HOST, port: 993, secure: true, auth },
  },
};
