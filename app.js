require('dotenv').config(); // .env sauthi pehla load karo
var createError = require('http-errors');
var express = require('express');
var path = require('path');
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
var { allowedOrigins } = require('./config/cors');
require('./config/db');

// JWT_SECRET vagar token banavi ke check kari na shakay, etle server j chalu na karo
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET is missing or too short (min 32 characters) in .env. See .env.example.');
}

var app = express();

// Cloudflare tunnel (athva bijo proxy) aapna j computer par chale che: tyare j "X-Forwarded-For" par bharoso,
// jethi sacha user no IP male (login limit mate). Bahar thi koi khoto IP lakhi na shake.
app.set('trust proxy', 'loopback');

// SURAKSHA headers (helmet): clickjacking, MIME sniffing vagere sathe bachav.
// crossOriginResourcePolicy: React biji URL par che, ane photo/file aapna server thi le che.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

app.use(cors({ origin: allowedOrigins })); // React ne API vaparva allow karo (koi pan URL, config/cors.js)
// Log ma URL batave, pan "?token=..." chhupavi ne (token log ma na javu joie)
logger.token('url', (req) => req.originalUrl.replace(/([?&]token=)[^&]+/, '$1***'));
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
