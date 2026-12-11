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
require('./config/db');

// JWT_SECRET vagar token banavi ke check kari na shakay, etle server j chalu na karo
if (!process.env.JWT_SECRET) {
  throw new Error('.env ma JWT_SECRET nathi. .env.example joi ne umero.');
}

var app = express();

// view engine setup
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'jade');

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:3000' })); // React ne API vaparva allow karo (.env ma CLIENT_URL)
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/', indexRouter);
app.use('/auth', authRouter);   // register + login (token vagar)
app.use('/users', userRouter); // aa badha routes ne token joie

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
