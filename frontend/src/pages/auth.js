import { h } from '../utils/dom.js';
import { login, register, forgotPassword, resetPassword } from '../services/auth.js';
import { emailError, passwordError, nameError } from '../utils/validate.js';
import { navigate } from '../router.js';
import { toast } from '../components/misc.js';

function field({ id, label, type = 'text', autocomplete, hint }) {
  const input = h('input', { id, name: id, type, autocomplete, required: true, 'aria-describedby': `${id}-err` });
  const err = h('div', { class: 'field__err', id: `${id}-err`, role: 'alert' });
  return { input, err, el: h('div', { class: 'field' }, h('label', { for: id, text: label }), input, hint ? h('div', { class: 'field__hint', text: hint }) : null, err) };
}
const setErr = (f, msg) => { f.err.textContent = msg; if (msg) f.input.setAttribute('aria-invalid', 'true'); else f.input.removeAttribute('aria-invalid'); return !msg; };

const CONFIGS = {
  login: {
    title: 'Welcome back', sub: 'Sign in to track your preparedness.', cta: 'Sign in',
    fields: () => ({ email: field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email' }), password: field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' }) }),
    validate: (f) => [setErr(f.email, emailError(f.email.input.value)), setErr(f.password, f.password.input.value ? '' : 'Enter your password.')].every(Boolean),
    submit: async (f) => { await login(f.email.input.value.trim(), f.password.input.value); navigate('/dashboard'); },
    links: [['#/forgot', 'Forgot password?'], ['#/register', 'Create an account']],
  },
  register: {
    title: 'Create your account', sub: 'Free, and your checklist progress is saved.', cta: 'Create account',
    fields: () => ({ name: field({ id: 'name', label: 'Full name', autocomplete: 'name' }), email: field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email' }),
      password: field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters with a letter and a number.' }) }),
    validate: (f) => [setErr(f.name, nameError(f.name.input.value)), setErr(f.email, emailError(f.email.input.value)), setErr(f.password, passwordError(f.password.input.value))].every(Boolean),
    submit: async (f) => { await register({ name: f.name.input.value.trim(), email: f.email.input.value.trim(), password: f.password.input.value }); navigate('/dashboard'); },
    links: [['#/login', 'Already have an account? Sign in']],
  },
  forgot: {
    title: 'Reset your password', sub: 'Enter your email and we’ll start a reset.', cta: 'Send reset link',
    fields: () => ({ email: field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email' }) }),
    validate: (f) => setErr(f.email, emailError(f.email.input.value)),
    submit: async (f, ui) => {
      const d = await forgotPassword(f.email.input.value.trim());
      ui.note(d?.message || 'If that email exists, a reset link has been sent.');
      if (d?.devResetUrl) ui.note(`Development only – reset link: ${d.devResetUrl}`);
    },
    links: [['#/login', 'Back to sign in']],
  },
  reset: {
    title: 'Choose a new password', sub: 'Use the token from your reset link.', cta: 'Update password',
    fields: (q) => { const f = { token: field({ id: 'token', label: 'Reset token', autocomplete: 'off' }), password: field({ id: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters with a letter and a number.' }) }; if (q.token) f.token.input.value = q.token; return f; },
    validate: (f) => [setErr(f.token, /^[a-f\d]{64}$/i.test(f.token.input.value.trim()) ? '' : 'That token doesn’t look right.'), setErr(f.password, passwordError(f.password.input.value))].every(Boolean),
    submit: async (f) => { await resetPassword(f.token.input.value.trim(), f.password.input.value); toast('Password updated. Please sign in.'); navigate('/login'); },
    links: [['#/login', 'Back to sign in']],
  },
};

export const make = (kind) => ({
  render({ query }) {
    const cfg = CONFIGS[kind];
    const f = cfg.fields(query);
    const banner = h('div', { 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn btn--primary', type: 'submit', text: cfg.cta, style: { width: '100%' } });
    const ui = { note: (t) => banner.append(h('div', { class: 'form-note', text: t })) };
    const form = h('form', { novalidate: true, onSubmit: async (e) => {
      e.preventDefault(); banner.replaceChildren();
      if (!cfg.validate(f)) { Object.values(f).find((x) => x.input.getAttribute('aria-invalid'))?.input.focus(); return; }
      btn.disabled = true; btn.textContent = 'Please wait…';
      try { await cfg.submit(f, ui); }
      catch (err) {
        banner.replaceChildren(h('div', { class: 'form-error', role: 'alert', text: err.message }));
        for (const d of err.details || []) { const k = d.path?.split('.').pop(); if (f[k]) setErr(f[k], d.message); }
      } finally { btn.disabled = false; btn.textContent = cfg.cta; }
    } }, banner, ...Object.values(f).map((x) => x.el), btn);
    return h('div', { class: 'page page--narrow' }, h('section', { class: 'glass auth-card' },
      h('h1', { text: cfg.title }), h('p', { class: 'muted', text: cfg.sub, style: { marginBottom: '18px' } }), form,
      h('div', { class: 'auth-links' }, cfg.links.map(([href, t]) => h('a', { href, text: t })))));
  },
});
