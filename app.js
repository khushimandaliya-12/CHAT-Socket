require('dotenv').config(); // .env sauthi pehla load karo
var createError = require('http-errors');
var express = require('express');
var path = require('path');
var fs = require('fs');
var cookieParser = require('cookie-parser');
var logger = require('morgan');
var cors = require('cors');
var helmet = require('helmet');

var indexRouter = require('./routes/index');
var authRouter = require('./routes/auth.routes');
var userRouter = require('./routes/user.routes');
var fileRouter = require('./routes/file.routes');
var groupRouter = require('./routes/group.routes');
var messageRouter = require('./routes/message.routes');
var chatRouter = require('./routes/chat.routes');
var stickerRouter = require('./routes/sticker.routes');
var gifRouter = require('./routes/gif.routes');
var callRouter = require('./routes/call.routes');
var adminRouter = require('./routes/admin.routes');
var pushRouter = require('./routes/push.routes');
var contactRouter = require('./routes/contact.routes');
var { allowedOrigins } = require('./config/cors');
require('./config/db');

// JWT_SECRET vagar token banavi ke check kari na shakay, etle server j chalu na karo
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET is missing or too short (min 32 characters) in .env. See .env.example.');
}

var app = express();

// Aapni aagal proxy hoy to j "X-Forwarded-For" par bharoso, jethi sacha user no IP male (login limit mate).
//   Local / tunnel: khali = fakt aa j computer no proxy. Live (Render): TRUST_PROXY = vachche ketla proxy che.
// "true" (badha par bharoso) kyarey nahi, nahi to bahar thi koi khoto IP lakhi shake.
app.set('trust proxy', Number(process.env.TRUST_PROXY) || 'loopback');

// SURAKSHA headers (helmet): clickjacking, MIME sniffing vagere sathe bachav.
// crossOriginResourcePolicy: React biji URL par hoy (dev) to pan photo/file aapna server thi le.
// CSP: browser fakt aapna server ni script chalave. Bahar thi fakt jaruri vastu:
//   Google Fonts (emoji font), https photo (GIF, link preview), socket (ws/wss).
//   upgradeInsecureRequests nahi: office network ma http://192.168.x.x:7000 par pan chale.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        'script-src': ["'self'", 'https://www.youtube.com'], // Saathe juo: YouTube player API
        'frame-src': ['https://www.youtube.com'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'media-src': ["'self'", 'data:', 'blob:', 'https:'],
        'connect-src': ["'self'", 'ws:', 'wss:'],
        'worker-src': ["'self'", 'blob:'],
        'upgrade-insecure-requests': null,
      },
    },
  })
);

app.use(cors({ origin: allowedOrigins })); // React ne API vaparva allow karo (koi pan URL, config/cors.js)
// Log ma URL batave, pan "?token=..." ane "?q=..." chhupavi ne (token, ke search ma lakhelo chat lock PIN log ma na javo joie)
logger.token('url', (req) => req.originalUrl.replace(/([?&](?:token|q)=)[^&]+/g, '$1***'));
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
// Express 5 ma body na hoy to req.body = undefined (pehla {} hatu). Juno code { } mane che, etle {} rakhiye.
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- LIVE: React no build aa j server thi ----------
// "npm run web:build" pachhi frontend/k-learning/build bane. Hoy to:
//   /static/... (js, css) ane bija file sidha aapo, ane browser page mange (Accept: text/html) to index.html.
// API na raste (/auth, /users ...) par kai na badlay. Ek j port (PORT) = ek j Cloudflare tunnel.
var WEB_DIR = path.resolve(__dirname, process.env.WEB_BUILD_DIR || '../frontend/k-learning/build');
var API_PREFIXES = ['/auth', '/users', '/uploads', '/groups', '/messages', '/chats', '/stickers', '/gifs', '/calls', '/admin', '/push', '/contacts', '/socket.io'];
var WEB_INDEX = path.join(WEB_DIR, 'index.html');
// Build na hoy to aa badhu chupchap aagal (next) jaay. Pachhi thi build banavo to restart vagar chale.
// /static ni file na naam ma hash hoy (badlay to naam badlay), etle lambo cache
app.use('/static', express.static(path.join(WEB_DIR, 'static'), { maxAge: '30d', immutable: true }));
app.use(express.static(WEB_DIR, { index: false }));
app.use((req, res, next) => {
  const isApi = API_PREFIXES.some((p) => req.path === p || req.path.startsWith(p + '/'));
  const wantsPage = req.method === 'GET' && (req.headers.accept || '').includes('text/html');
  if (isApi || !wantsPage || !fs.existsSync(WEB_INDEX)) return next();
  res.set('Cache-Control', 'no-cache'); // navo build aave to turant male
  res.sendFile(WEB_INDEX);
});

app.use('/', indexRouter);
app.use('/auth', authRouter);   // register + login (token vagar)
app.use('/users', userRouter); // aa badha routes ne token joie
app.use('/uploads', fileRouter); // chat ni file: token + permission check pachhi j male
app.use('/groups', groupRouter); // group chat (login jaruri)
app.use('/messages', messageRouter); // star, message info
app.use('/chats', chatRouter); // mute / archive
app.use('/stickers', stickerRouter); // mara saved sticker (login jaruri)
app.use('/gifs', gifRouter); // GIPHY search proxy (login jaruri)
app.use('/calls', callRouter); // mari call history (login jaruri)
app.use('/admin', adminRouter); // admin panel (login + admin role)
app.use('/push', pushRouter); // page bandh hoy tyare ni notification (login jaruri)
app.use('/contacts', contactRouter); // nava loko shodho, chat request (login jaruri)

// catch 404 and forward to error handler
app.use(function(req, res, next) {
  next(createError(404));
});

// Error handler: aa API server che, etle HTML page nahi, JSON javab.
//   4xx (jem ke khoto JSON, 404) -> sandesh batavo; 5xx -> andar ni vigat chhupavo (fakt server log ma)
// eslint-disable-next-line no-unused-vars
app.use(function (err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('❌ Server error:', err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message || 'Request failed' });
});

module.exports = app;
