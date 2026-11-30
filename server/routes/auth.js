const router = require('express').Router();
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { HttpError, wrap, EMAIL_RE, cleanText } = require('../util');
const { issueCookie, clearCookie } = require('../middleware/auth');

router.post('/register', wrap(async (req, res) => {
  const name = cleanText(req.body.name, 80);
  const email = cleanText(req.body.email, 150).toLowerCase();
  const { password = '', confirm = '' } = req.body;
  if (!name) throw new HttpError(400, 'Enter your name.', 'name');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.', 'email');
  if (String(password).length < 8) throw new HttpError(400, 'The password must be at least 8 characters.', 'password');
  if (password !== confirm) throw new HttpError(400, 'The two passwords do not match.', 'confirm');
  const [dup] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (dup.length) throw new HttpError(409, 'This email is already registered. Log in instead.', 'email');
  const hash = await bcrypt.hash(password, 10);
  await pool.query('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)', [name, email, hash, 'customer']);
  res.status(201).json({ message: 'Account created. You can log in now.' });
}));

router.post('/login', wrap(async (req, res) => {
  const email = cleanText(req.body.email, 150).toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) throw new HttpError(400, 'Enter your email and password.');
  const [[user]] = await pool.query('SELECT id, name, email, password_hash, role FROM users WHERE email = ?', [email]);
  // same message for "no such user" and "wrong password" so the form does not reveal which emails exist
  if (!user || !(await bcrypt.compare(password, user.password_hash))) throw new HttpError(401, 'Wrong email or password.');
  issueCookie(res, user);
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

router.post('/logout', (req, res) => {
  clearCookie(res);
  res.json({ message: 'You have been logged out.' });
});

router.get('/me', (req, res) => {
  res.json({ user: req.user, expired: req.sessionExpired });
});

module.exports = router;
