require('dotenv').config();

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const connect = require('./db/dbConnect');

async function main() {
  const db = await connect();
  const app = express();

  app.locals.viewer = null;

  const production =
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true';

  if (production) {
    app.set('trust proxy', 1);
  }

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.use(express.static(path.join(__dirname, 'public')));

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use(session({
    name: 'webboard.sid',
    secret: process.env.SESSION_SECRET ||
      crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: production,
      sameSite: 'lax'
    }
  }));

  app.use(function(req, res, next) {
    res.locals.viewer = req.session.user;
    res.locals.csrf = req.session.csrf;

    res.locals.date = function(value) {
      let timestamp;

      if (value instanceof Date) {
        timestamp = value;
      } else {
        timestamp = new Date(
          value.replace(' ', 'T') + 'Z'
        );
      }

      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(timestamp);
    };

    if (req.method === 'POST') {
      if (!req.session.csrf ||
          !req.body ||
          req.body.csrf !== req.session.csrf) {
        return res.status(403).render('error', {
          title: '요청을 확인해 주세요',
          message: '이전 화면을 새로고침한 뒤 다시 시도해 주세요.'
        });
      }
    }

    next();
  });

  app.use('/users', require('./routes/users')(db));
  app.use('/board', require('./routes/board')(db));

  app.get('/', function(req, res) {
    if (req.session.user) {
      res.redirect('/board');
    } else {
      res.redirect('/users/login');
    }
  });

  app.get('/health', function(req, res) {
  res.status(200).send('OK');
});

app.use(function(req, res) {
  res.status(404).render('error', {
    title: '페이지를 찾을 수 없습니다',
    message: '주소를 확인해 주세요.'
  });
});

const port = process.env.PORT || 3000;
  const port = process.env.PORT || 3000;

  app.listen(port, '0.0.0.0', function() {
    console.log('Web board listening on port', port);
  });
}

main().catch(function(error) {
  console.error(error);
  process.exitCode = 1;
});