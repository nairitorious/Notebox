const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const path = require('path');
const config = require('./config');
const pool = require('./db');
const { attachUser } = require('./middleware/auth');
const { HttpError } = require('./util');

const app = express();
app.disable('x-powered-by');
if (config.cookieSecure) app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  hsts: config.cookieSecure,
  crossOriginResourcePolicy: { policy: 'same-origin' },
}));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(attachUser);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/cart', require('./routes/cart'));
app.use('/api/wishlist', require('./routes/wishlist'));
app.use('/api/library', require('./routes/library'));
app.use('/api/playlists', require('./routes/playlists'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/orders'));        // /checkout, /orders
app.use('/api', require('./routes/catalogue'));     // /catalogue, /songs/:id, /albums/:id, ...
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ error: 'Database unavailable.' });
  }
});
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown API address.')));

app.use(express.static(path.join(config.root, 'public'), { extensions: ['html'] }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request body is not valid JSON.' });
  if (err.status) return res.status(err.status).json({ error: err.message, field: err.field, code: err.code });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Try again in a moment.' });
});

module.exports = app;

if (require.main === module) {
  app.listen(config.port, () => console.log(`OMS running at http://localhost:${config.port}`));
}
