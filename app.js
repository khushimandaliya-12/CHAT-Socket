require('dotenv').config(); // .env sauthi pehla load karo
var createError = require('http-errors');
var express = require('express');
var path = require('path');
var cookieParser = require('cookie-parser');
var logger = require('morgan');
var cors = require('cors');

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
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is missing in .env. Add it (see .env.example).');
}

var app = express();

// view engine setup
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'jade');

app.use(cors({ origin: allowedOrigins })); // React ne API vaparva allow karo (koi pan URL, config/cors.js)
// Log ma URL batave, pan "?token=..." chhupavi ne (token log ma na javu joie)
logger.token('url', (req) => req.originalUrl.replace(/([?&]token=)[^&]+/, '$1***'));
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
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

// error handler
app.use(function(err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};

  // render the error page
  res.status(err.status || 500);
  res.render('error');
});

module.exports = app;
