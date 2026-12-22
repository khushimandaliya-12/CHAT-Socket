const nodemailer = require('nodemailer');
const mail = require('../config/mail');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 15000;

async function sendWithBrevo({ to, subject, html }) {
  const res = await fetch(BREVO_URL, {
    method: 'POST',
    headers: { 'api-key': mail.brevoApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: mail.from.name, email: mail.from.address },
      to: [{ email: to }],
      subject,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Brevo email failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
}

// Server chalu thay tyare j batavo ke email chalse ke nahi (DB connection ni jem)
function createSmtpSender() {
  const transporter = nodemailer.createTransport(mail.transport);
  transporter
    .verify()
    .then(() => console.log('✅ Email ready'))
    .catch((err) => console.error('❌ Email login failed, check SMTP_* in .env:', err.message));
  return (message) => transporter.sendMail({ from: mail.from, ...message });
}

function createSender() {
  if (mail.provider === 'smtp') return createSmtpSender();
  if (mail.provider === 'brevo') {
    console.log('✅ Email: Brevo');
    return sendWithBrevo;
  }
  console.warn('⚠️  BREVO_API_KEY / SMTP_* not set in .env: email OTP and forgot password are off');
  return null;
}
const sendMail = createSender();

const PURPOSE_TEXT = {
  register: 'finish creating your account',
  reset_password: 'reset your password',
  change_email: 'confirm your email address',
};

// 6 ank no code email karo. username fakt a-z 0-9 . _ hoy che, etle HTML ma safe.
async function sendCodeEmail({ to, code, purpose, username, minutes }) {
  const action = PURPOSE_TEXT[purpose];
  const ignore = "If you didn't ask for this, ignore this email. Never share this code with anyone.";
  await sendMail({
    to,
    subject: `${code} is your Chat App code`,
    text: `Hi @${username},\n\nUse this code to ${action}: ${code}\n\nIt expires in ${minutes} minutes.\n${ignore}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#1f2430">
  <h2 style="margin:0 0 16px">💬 Chat App</h2>
  <p>Hi <b>@${username}</b>,</p>
  <p>Use this code to ${action}:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;text-align:center;padding:16px;background:#edf2ff;border-radius:12px">${code}</p>
  <p>It expires in ${minutes} minutes.</p>
  <p style="color:#7a8296;font-size:13px">${ignore}</p>
</div>`,
  });
}

module.exports = { sendCodeEmail, mailEnabled: Boolean(mail.provider) };
