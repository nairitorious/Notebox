// Registration and login (SRS FR-01).
import { h, fieldError, clearFieldOnInput, toast } from '../ui.js';
import { post } from '../api.js';
import { setUser, refreshCart, refreshWishlist } from '../state.js';
import { navigate } from '../router.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function textField(name, label, attrs = {}) {
  return h('label', { class: 'field' }, h('span', null, label), h('input', { name, type: 'text', ...attrs }));
}

function passwordField(id, name, label, attrs = {}) {
  const input = h('input', { id, name, type: 'password', ...attrs });
  const toggle = h('button', {
    type: 'button',
    class: 'pw-toggle',
    'aria-pressed': 'false',
    'aria-label': `Show ${label.toLowerCase()}`,
    onclick: () => {
      const shown = input.type === 'text';
      input.type = shown ? 'password' : 'text';
      toggle.textContent = shown ? 'Show' : 'Hide';
      toggle.setAttribute('aria-pressed', shown ? 'false' : 'true');
      toggle.setAttribute('aria-label', `${shown ? 'Show' : 'Hide'} ${label.toLowerCase()}`);
    },
  }, 'Show');
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('div', { class: 'pw-wrap' }, input, toggle));
}

export async function loginView({ query }) {
  const form = h('form', { class: 'panel narrow', novalidate: true },
    h('h1', null, 'Log in'),
    query.notice && h('p', { class: 'notice' }, query.notice),
    textField('email', 'Email', { type: 'email', autocomplete: 'email', inputmode: 'email' }),
    passwordField('login-password', 'password', 'Password', { autocomplete: 'current-password' }),
    h('button', { class: 'btn block', type: 'submit' }, 'Log in'),
    h('p', { class: 'muted center' }, 'New here? ', h('a', { href: '#/register' }, 'Create an account')),
    h('p', { class: 'hint center' }, 'Demo logins: demo@oms.com / Demo@1234 (customer), admin@oms.com / Admin@123 (admin)'));
  clearFieldOnInput(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldError(form, null, null);
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    if (!email) return fieldError(form, 'email', 'Enter your email address.');
    if (!EMAIL_RE.test(email)) return fieldError(form, 'email', 'Enter a valid email address.');
    if (!password) return fieldError(form, 'password', 'Enter your password.');

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const { user } = await post('/auth/login', { email, password });
      setUser(user);
      await Promise.all([refreshCart(), refreshWishlist()]);
      toast(`Welcome back, ${user.name.split(' ')[0]}.`);
      navigate(query.next && query.next.startsWith('/') ? query.next : user.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      fieldError(form, err.status === 401 ? 'password' : err.field, err.message);
      if (!err.field && err.status !== 401) toast(err.message, 'error');
    } finally { btn.disabled = false; }
  });
  return h('div', { class: 'page center-page' }, form);
}

export async function registerView() {
  const form = h('form', { class: 'panel narrow', novalidate: true },
    h('h1', null, 'Create an account'),
    textField('name', 'Your name', { autocomplete: 'name' }),
    textField('email', 'Email', { type: 'email', autocomplete: 'email', inputmode: 'email' }),
    passwordField('reg-password', 'password', 'Password (at least 8 characters)', { autocomplete: 'new-password' }),
    passwordField('reg-confirm', 'confirm', 'Confirm password', { autocomplete: 'new-password' }),
    h('button', { class: 'btn block', type: 'submit' }, 'Create account'),
    h('p', { class: 'muted center' }, 'Already registered? ', h('a', { href: '#/login' }, 'Log in')));
  clearFieldOnInput(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldError(form, null, null);
    const f = form.elements;
    const name = f.name.value.trim();
    const email = f.email.value.trim();
    const password = f.password.value;
    const confirm = f.confirm.value;
    if (!name) return fieldError(form, 'name', 'Enter your name.');
    if (!EMAIL_RE.test(email)) return fieldError(form, 'email', 'Enter a valid email address.');
    if (password.length < 8) return fieldError(form, 'password', 'The password must be at least 8 characters.');
    if (password !== confirm) return fieldError(form, 'confirm', 'The two passwords do not match.');

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = await post('/auth/register', { name, email, password, confirm });
      toast(r.message);
      navigate('/login', { notice: r.message });
    } catch (err) {
      fieldError(form, err.field, err.message);
      if (!err.field) toast(err.message, 'error');
    } finally { btn.disabled = false; }
  });
  return h('div', { class: 'page center-page' }, form);
}
