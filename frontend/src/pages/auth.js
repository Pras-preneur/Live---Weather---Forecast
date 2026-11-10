import { h } from '../utils/dom.js';
import { login, register, forgotPassword, resetPassword } from '../services/auth.js';
import { emailError, passwordError, nameError } from '../utils/validate.js';
import { navigate } from '../router.js';
import { toast } from '../components/misc.js';
import { icon } from '../icons.js';
import { startWarp } from '../three/warp.js';
import { paintDay } from '../three/earthTexture.js';
import { markEntered, safeNext } from '../utils/session.js';

/* ------------------------------------------------------------------ fields */

function field({ id, label, type = 'text', autocomplete, hint }) {
  const input = h('input', { id, name: id, type, autocomplete, required: true, 'aria-describedby': `${id}-err` });
  const err = h('div', { class: 'field__err', id: `${id}-err`, role: 'alert' });
  let control = input;
  if (type === 'password') {
    const eye = h('button', { class: 'pw-toggle', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Show password', title: 'Show password' }, icon('eye', 18));
    eye.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.setAttribute('aria-pressed', String(show));
      eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      eye.title = show ? 'Hide password' : 'Show password';
      eye.replaceChildren(icon(show ? 'eyeoff' : 'eye', 18));
    });
    control = h('div', { class: 'pw-wrap' }, input, eye);
  }
  return { input, err, el: h('div', { class: 'field' }, h('label', { for: id, text: label }), control, hint ? h('div', { class: 'field__hint', text: hint }) : null, err) };
}
function setErr(f, msg) {
  f.err.textContent = msg;
  if (msg) {
    f.input.setAttribute('aria-invalid', 'true');
    f.input.classList.remove('shake'); void f.input.offsetWidth; f.input.classList.add('shake'); // restart the shake
  } else f.input.removeAttribute('aria-invalid');
  return !msg;
}

/* ------------------------------------------------------------------ forms */

const next = (q) => safeNext(q?.next);

const CONFIGS = {
  login: {
    title: 'Welcome back', sub: 'Sign in to track your preparedness.', cta: 'Sign in', remember: true,
    fields: () => ({ email: field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email' }), password: field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' }) }),
    validate: (f) => [setErr(f.email, emailError(f.email.input.value)), setErr(f.password, f.password.input.value ? '' : 'Enter your password.')].every(Boolean),
    submit: (f, ui) => login(f.email.input.value.trim(), f.password.input.value, ui.remember()),
    links: [['#/forgot', 'Forgot password?']],
  },
  register: {
    title: 'Create your account', sub: 'Free, and your checklist progress is saved.', cta: 'Create account',
    fields: () => ({ name: field({ id: 'name', label: 'Full name', autocomplete: 'name' }), email: field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email' }),
      password: field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters with a letter and a number.' }) }),
    validate: (f) => [setErr(f.name, nameError(f.name.input.value)), setErr(f.email, emailError(f.email.input.value)), setErr(f.password, passwordError(f.password.input.value))].every(Boolean),
    submit: (f) => register({ name: f.name.input.value.trim(), email: f.email.input.value.trim(), password: f.password.input.value }),
    links: [],
  },
  forgot: {
    title: 'Reset your password', sub: 'Enter your email and we’ll start a reset.', cta: 'Send reset link', stay: true,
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
    title: 'Choose a new password', sub: 'Use the token from your reset link.', cta: 'Update password', stay: true,
    fields: (q) => { const f = { token: field({ id: 'token', label: 'Reset token', autocomplete: 'off' }), password: field({ id: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters with a letter and a number.' }) }; if (q.token) f.token.input.value = q.token; return f; },
    validate: (f) => [setErr(f.token, /^[a-f\d]{64}$/i.test(f.token.input.value.trim()) ? '' : 'That token doesn’t look right.'), setErr(f.password, passwordError(f.password.input.value))].every(Boolean),
    submit: async (f) => { await resetPassword(f.token.input.value.trim(), f.password.input.value); toast('Password updated. Please sign in.'); navigate('/login'); },
    links: [['#/login', 'Back to sign in']],
  },
};

/* ------------------------------------------------------------------ scene */

function planet() {
  const globe = h('div', { class: 'auth-planet__globe' });
  // Paint the procedural Earth after first paint so the page appears instantly.
  setTimeout(() => {
    try { const c = document.createElement('canvas'); c.width = 1024; c.height = 512; paintDay(c); globe.style.setProperty('--tex', `url(${c.toDataURL('image/jpeg', 0.82)})`); globe.dataset.ready = 'true'; } catch { /* plain gradient stays */ }
  }, 60);
  return h('div', { class: 'auth-planet', 'data-parallax': '2', 'aria-hidden': 'true' }, globe, h('div', { class: 'auth-planet__shade' }), h('div', { class: 'auth-planet__glow' }));
}

export const make = (kind) => ({
  render({ query = {} } = {}) {
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const warpCanvas = h('canvas', { class: 'auth-warp', 'aria-hidden': 'true' });
    const toggleable = kind === 'login' || kind === 'register';
    let mode = kind;
    let warp = null;

    const card = h('section', { class: 'glass auth-card', 'aria-labelledby': 'auth-title' });
    const tilt = h('div', { class: 'auth-tilt' }, card);
    const floaty = h('div', { class: 'auth-float', 'data-float': 'soft' }, tilt);
    const scene = h('div', { class: 'auth-scene' }, warpCanvas, planet(), h('div', { class: 'auth-center' }, floaty));

    let remember = true;

    async function leave(to, ms) {
      card.classList.add('auth-card--leaving');
      markEntered();
      await warp?.boost(ms);
      navigate(to);
    }

    function paintCard() {
      const cfg = CONFIGS[mode];
      const f = cfg.fields(query);
      const banner = h('div', { 'aria-live': 'polite' });
      const btn = h('button', { class: 'btn btn--primary auth-cta', type: 'submit', style: { width: '100%' } }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', { class: 'auth-cta__text', text: cfg.cta }));
      const ui = { note: (t) => banner.append(h('div', { class: 'form-note', text: t })), remember: () => remember };

      const form = h('form', { novalidate: true, onSubmit: async (e) => {
        e.preventDefault(); banner.replaceChildren();
        if (!cfg.validate(f)) { Object.values(f).find((x) => x.input.getAttribute('aria-invalid'))?.input.focus(); return; }
        btn.disabled = true; btn.classList.add('is-loading'); btn.setAttribute('aria-busy', 'true'); btn.querySelector('.auth-cta__text').textContent = 'Please wait…';
        let ok = false;
        try { await cfg.submit(f, ui); ok = true; }
        catch (err) {
          banner.replaceChildren(h('div', { class: 'form-error', role: 'alert', text: err.message }));
          for (const d of err.details || []) { const k = d.path?.split('.').pop(); if (f[k]) setErr(f[k], d.message); }
        } finally {
          if (!ok || cfg.stay) { btn.disabled = false; btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy'); btn.querySelector('.auth-cta__text').textContent = cfg.cta; }
        }
        if (ok && !cfg.stay) { btn.querySelector('.auth-cta__text').textContent = 'Entering…'; await leave(next(query), 950); }
      } }, banner, ...Object.values(f).map((x) => x.el),
      cfg.remember ? h('div', { class: 'auth-row' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onChange: (e) => { remember = e.target.checked; } }), h('span', { text: 'Remember me' })),
        h('a', { href: '#/forgot', text: 'Forgot password?' })) : null,
      btn);

      const tabs = toggleable ? h('div', { class: 'auth-tabs', role: 'tablist', 'aria-label': 'Sign in or create account' },
        ['login', 'register'].map((m) => h('button', { type: 'button', role: 'tab', id: `tab-${m}`, class: 'auth-tab', 'aria-selected': String(mode === m), tabindex: mode === m ? '0' : '-1', 'aria-controls': 'auth-panel',
          onClick: () => { if (mode !== m) { mode = m; history.replaceState(null, '', `#/${m}${location.hash.includes('?') ? `?${location.hash.split('?')[1]}` : ''}`); document.title = `${m === 'login' ? 'Sign in' : 'Create account'} · Weather Preparedness`; paintCard(); document.getElementById(`tab-${m}`)?.focus(); } },
          onKeydown: (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') document.getElementById(`tab-${m === 'login' ? 'register' : 'login'}`)?.click(); },
          text: m === 'login' ? 'Sign in' : 'Create account' }))) : null;

      const guest = toggleable ? h('div', { class: 'auth-guest' },
        h('div', { class: 'auth-or', 'aria-hidden': 'true' }, h('span', { text: 'or' })),
        h('button', { class: 'btn auth-guest__btn', type: 'button', onClick: () => leave('/', 700) }, 'Continue as guest'),
        h('p', { class: 'card__sub', text: 'Browse the map, checklists and resources without an account. Sign in later to save your progress.' })) : null;

      card.replaceChildren(
        h('div', { class: 'auth-brand' }, h('span', { class: 'auth-brand__logo' }, icon('globe', 26)), h('span', { class: 'auth-brand__name', text: 'Prepared India' })),
        tabs,
        h('div', { id: 'auth-panel', role: toggleable ? 'tabpanel' : null, 'aria-labelledby': toggleable ? `tab-${mode}` : null },
          h('h1', { id: 'auth-title', class: 'auth-title', text: cfg.title }), h('p', { class: 'card__sub auth-sub', text: cfg.sub }),
          form,
          cfg.links.length && !cfg.remember ? h('div', { class: 'auth-links' }, cfg.links.map(([href, t]) => h('a', { href, text: t }))) : null,
          guest),
        h('p', { class: 'auth-disclaimer', text: 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.' }));
      card.classList.remove('auth-card--swap'); void card.offsetWidth; card.classList.add('auth-card--swap');
    }

    paintCard();
    warp = startWarp(warpCanvas, { reduced, low: document.documentElement.dataset.fx === 'low' });
    return { el: scene, destroy() { warp?.destroy(); } };
  },
});
