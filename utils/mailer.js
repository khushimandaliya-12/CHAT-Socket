const nodemailer = require('nodemailer');
const mail = require('../config/mail');

const transporter = mail.enabled ? nodemailer.createTransport(mail.transport) : null;

// Server chalu thay tyare j batavo ke email chalse ke nahi (DB connection ni jem)
if (transporter) {
  transporter
    .verify()
    .then(() => console.log('✅ Email ready'))
    .catch((err) => console.error('❌ Email login failed, check SMTP_* in .env:', err.message));
} else {
  console.warn('⚠️  SMTP_* not set in .env: email OTP and forgot password are off');
}

const PURPOSE_TEXT = {
  register: 'finish creating your account',
  reset_password: 'reset your password',
  change_email: 'confirm your email address',
};

// 6 ank no code email karo. username fakt a-z 0-9 . _ hoy che, etle HTML ma safe.
async function sendCodeEmail({ to, code, purpose, username, minutes }) {
  const action = PURPOSE_TEXT[purpose];
  const ignore = "If you didn't ask for this, ignore this email. Never share this code with anyone.";
  await transporter.sendMail({
    from: mail.from,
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

module.exports = { sendCodeEmail, mailEnabled: mail.enabled };
