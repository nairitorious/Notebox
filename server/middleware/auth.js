const jwt = require('jsonwebtoken');
const config = require('../config');
const { HttpError } = require('../util');

const COOKIE = 'oms_token';

function issueCookie(res, user) {
  const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, config.jwtSecret, {
    expiresIn: `${config.sessionHours}h`,
  });
  res.cookie(COOKIE, token, {
    httpOnly: true,                 // not readable from page scripts
    sameSite: 'lax',                // not sent on cross-site POSTs
    secure: config.cookieSecure,
    maxAge: config.sessionHours * 3600 * 1000,
  });
}

function clearCookie(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure });
}

// Reads the login cookie if there is one. Never fails: guests simply get req.user = null.
function attachUser(req, _res, next) {
  req.user = null;
  req.sessionExpired = false;
  const token = req.cookies && req.cookies[COOKIE];
  if (token) {
    try {
      const p = jwt.verify(token, config.jwtSecret);
      req.user = { id: p.id, name: p.name, email: p.email, role: p.role };
    } catch (e) {
      req.sessionExpired = e.name === 'TokenExpiredError';
    }
  }
  next();
}

function requireLogin(req, _res, next) {
  if (req.user) return next();
  const err = new HttpError(401, req.sessionExpired ? 'Your session has expired. Log in again.' : 'Log in to continue.');
  err.code = req.sessionExpired ? 'SESSION_EXPIRED' : 'LOGIN_REQUIRED';
  next(err);
}

function requireCustomer(req, res, next) {
  requireLogin(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'customer') return next(new HttpError(403, 'This feature is for customer accounts.'));
    next();
  });
}

function requireAdmin(req, res, next) {
  requireLogin(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'admin') return next(new HttpError(403, 'Administrator access only.'));
    next();
  });
}

module.exports = { attachUser, requireLogin, requireCustomer, requireAdmin, issueCookie, clearCookie };
