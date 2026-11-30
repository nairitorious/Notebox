require('dotenv').config();
const path = require('path');

const root = path.resolve(__dirname, '..');

module.exports = {
  root,
  port: Number(process.env.PORT) || 3000,
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'oms',
    password: process.env.DB_PASSWORD || 'oms_pass',
    database: process.env.DB_NAME || 'oms',
    ssl: String(process.env.DB_SSL).toLowerCase() === 'true' ? { rejectUnauthorized: true } : undefined,
    adminUser: process.env.DB_ADMIN_USER || '',
    adminPassword: process.env.DB_ADMIN_PASSWORD || '',
  },
  // Offset used for all dates the app stores or reports (India Standard Time by default).
  timezone: process.env.DB_TIMEZONE || '+05:30',
  jwtSecret: (() => {
    const s = process.env.JWT_SECRET || 'dev-only-secret-change-me';
    if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || s === 'change-this-long-random-string' || s === 'dev-only-secret-change-me')) {
      throw new Error('Set a strong JWT_SECRET environment variable before running in production.');
    }
    return s;
  })(),
  sessionHours: 2,
  cookieSecure: String(process.env.COOKIE_SECURE).toLowerCase() === 'true',
  taxPercent: Number(process.env.TAX_PERCENT ?? 18),
  audioDir: path.join(root, 'storage', 'audio'),
  coverDir: path.join(root, 'public', 'covers'),
  previewSeconds: 30,
  maxUploadBytes: 20 * 1024 * 1024,
  prohibitedWords: ['stupid', 'idiot', 'scam', 'fraud', 'garbage'],
};
