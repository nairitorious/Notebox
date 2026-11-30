class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

// Lets route handlers be async functions without try/catch in each one.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function cleanText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function requireType(value) {
  if (value !== 'song' && value !== 'album') throw new HttpError(400, 'Item type must be "song" or "album".', 'type');
  return value;
}

function parseDate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) throw new HttpError(400, `${label} must be a date in YYYY-MM-DD format.`, label.toLowerCase());
  const d = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new HttpError(400, `${label} is not a real date.`, label.toLowerCase());
  return value;
}

module.exports = { HttpError, wrap, round2, EMAIL_RE, parseId, cleanText, requireType, parseDate };
