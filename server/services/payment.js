// Simulated payment gateway (SRS FR-06). No money moves and no card data is kept.
//   card ending 0000  -> always declined
//   card ending 9999  -> gateway time-out
//   anything else     -> approved
const { HttpError, EMAIL_RE } = require('../util');
const crypto = require('crypto');

const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank'];
const UPI_RE = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/;

function validate(method, d = {}) {
  if (method === 'card') {
    const number = String(d.number || '').replace(/[\s-]/g, '');
    if (!/^\d{16}$/.test(number)) throw new HttpError(400, 'Enter a 16-digit card number.', 'number');
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(d.expiry || '').trim());
    if (!m || +m[1] < 1 || +m[1] > 12) throw new HttpError(400, 'Enter the expiry date as MM/YY.', 'expiry');
    const now = new Date();
    const expEnd = new Date(2000 + +m[2], +m[1], 1); // first day of the month after expiry
    if (expEnd <= now) throw new HttpError(400, 'This card has expired.', 'expiry');
    if (!/^\d{3,4}$/.test(String(d.cvv || ''))) throw new HttpError(400, 'Enter the 3 or 4 digit security code.', 'cvv');
    if (!String(d.holder || '').trim()) throw new HttpError(400, 'Enter the name on the card.', 'holder');
    return { number };
  }
  if (method === 'upi') {
    if (!UPI_RE.test(String(d.upi_id || '').trim())) throw new HttpError(400, 'Enter a valid UPI ID, for example name@bank.', 'upi_id');
    return {};
  }
  if (method === 'netbanking') {
    if (!BANKS.includes(d.bank)) throw new HttpError(400, 'Choose your bank.', 'bank');
    return {};
  }
  throw new HttpError(400, 'Choose a payment method.', 'method');
}

async function authorise(method, details, amount) {
  const clean = validate(method, details);
  if (method === 'card' && clean.number.endsWith('0000')) {
    throw new HttpError(402, 'The payment was declined. Try a different card or payment method.', 'number');
  }
  if (method === 'card' && clean.number.endsWith('9999')) {
    await new Promise((r) => setTimeout(r, 1200));
    throw new HttpError(504, 'The payment gateway did not respond in time. You have not been charged. Try again.');
  }
  return { ok: true, ref: 'SIM-' + crypto.randomBytes(5).toString('hex').toUpperCase(), amount };
}

module.exports = { authorise, BANKS };
