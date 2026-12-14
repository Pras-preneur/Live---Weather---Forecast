import { pageHead, revealOnScroll } from '../animations/pageMotion.js';
import { h, mount } from '../utils/dom.js';
import { getState, setState } from '../state/store.js';
import { getItem, setItem } from '../utils/storage.js';
import { profile, setHome, removeLocation, updateProfile, changePassword, logoutAll } from '../services/me.js';
import { logout, isAdmin } from '../services/auth.js';
import { progressSummary, activity } from '../services/checklists.js';
import { loadAllLocations } from '../services/locations.js';
import { skeleton, toast, emptyState } from '../components/misc.js';
import { initials } from '../utils/format.js';
import { passwordError, nameError } from '../utils/validate.js';
import { timeAgo } from '../utils/weather.js';
import { badgesFrom } from '../utils/badges.js';
import { getAvatar, setAvatar, fileToAvatar } from '../utils/avatar.js';

const locId = (l) => String(l?.id || l?._id || '');
const NOTIF_KEY = 'wip.notifs';
const NOTIFS = [['heat', 'Heatwave alerts'], ['rain', 'Heavy rain and flood alerts'], ['cyclone', 'Cyclone alerts'], ['weekly', 'Weekly preparedness reminder']];
const loadNotifs = () => { try { return { heat: true, rain: true, cyclone: true, weekly: false, ...(JSON.parse(getItem(NOTIF_KEY, '{}')) || {}) }; } catch { return { heat: true, rain: true, cyclone: true, weekly: false }; } };

const field = (id, label, input, hint) => h('div', { class: 'field' }, h('label', { for: id, text: label }), input, hint ? h('span', { class: 'field__hint', text: hint }) : null, h('span', { class: 'field__err', id: `${id}-err`, role: 'alert' }));
const setErr = (id, msg) => { const e = document.getElementById(`${id}-err`); if (e) e.textContent = msg || ''; const i = document.getElementById(id); i?.setAttribute('aria-invalid', msg ? 'true' : 'false'); };
const card = (id, title, ...kids) => h('section', { class: 'glass card acct__card', 'aria-labelledby': id }, h('h2', { id, text: title }), ...kids);

export async function render({ navigate }) {
  const root = h('div', { class: 'page' });
  mount(root, h('div', { class: 'page-head' }, h('h1', { text: 'My account' })), h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading account' }, skeleton(), skeleton('80%'), skeleton('60%')));
  const [me, sum, acts, locs] = await Promise.all([profile(), progressSummary().catch(() => null), activity(10).catch(() => []), loadAllLocations().catch(() => ({ states: [], districts: [] }))]);
  const uid = String(me.id || me._id || getState().user?.id || '');
  let saved = me.profile?.savedLocations || [];

  // ---- profile + avatar
  const avatar = h('div', { class: 'acct__avatar', role: 'img', 'aria-label': `Avatar for ${me.name}` });
  const paintAvatar = () => { const a = getAvatar(uid); avatar.style.backgroundImage = a ? `url(${a})` : ''; avatar.textContent = a ? '' : initials(me.name); };
  paintAvatar();
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: 'acct-file', class: 'sr-only', onChange: async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try { setAvatar(uid, await fileToAvatar(f)); paintAvatar(); toast('Photo updated on this device', 'success'); } catch (er) { toast(er.message, 'error'); } e.target.value = '';
  } });
  const nameI = h('input', { id: 'acct-name', value: me.name, maxlength: 80, autocomplete: 'name' });
  const phoneI = h('input', { id: 'acct-phone', value: me.profile?.phone || '', inputmode: 'tel', autocomplete: 'tel', maxlength: 20 });
  const emailI = h('input', { id: 'acct-email', value: me.email, readonly: true, 'aria-readonly': 'true' });
  const saveBtn = h('button', { class: 'btn btn--primary', type: 'submit', text: 'Save profile' });
  const profileForm = h('form', { class: 'stack', novalidate: true, onSubmit: async (e) => {
    e.preventDefault(); const ne = nameError(nameI.value); const pe = phoneI.value && !/^\+?[\d\s-]{6,20}$/.test(phoneI.value.trim()) ? 'Enter a valid phone number.' : '';
    setErr('acct-name', ne); setErr('acct-phone', pe); if (ne || pe) return;
    saveBtn.disabled = true;
    try { const body = { name: nameI.value.trim() }; if (phoneI.value.trim()) body.profile = { phone: phoneI.value.trim() }; await updateProfile(body); toast('Profile saved', 'success'); } catch (er) { toast(er.message, 'error'); } finally { saveBtn.disabled = false; }
  } },
    h('div', { class: 'acct__who' }, avatar, h('div', { class: 'stack' }, h('label', { class: 'btn', for: 'acct-file', text: 'Upload photo' }), file,
      h('button', { class: 'btn btn--ghost', type: 'button', text: 'Remove photo', onClick: () => { setAvatar(uid, null); paintAvatar(); } }), h('span', { class: 'field__hint', text: 'Stored on this device only.' }))),
    field('acct-name', 'Name', nameI), field('acct-email', 'Email', emailI, 'Your sign-in email can’t be changed here.'), field('acct-phone', 'Phone (optional)', phoneI), saveBtn);

  // ---- preferences
  const langSel = h('select', { id: 'acct-lang', onChange: async (e) => {
    try { await updateProfile({ profile: { preferredLanguage: e.target.value } }); setItem('wip.lang', e.target.value); toast('Language saved', 'success'); } catch (er) { toast(er.message, 'error'); }
  } }, h('option', { value: 'en', text: 'English', selected: (me.profile?.preferredLanguage || 'en') === 'en' }), h('option', { value: 'hi', text: 'हिन्दी', selected: me.profile?.preferredLanguage === 'hi' }));
  const themeBtns = ['dark', 'light'].map((t) => h('button', { class: 'btn', type: 'button', 'aria-pressed': String(getState().theme === t), text: t === 'dark' ? 'Dark' : 'Light', onClick: () => { setState({ theme: t }); themeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(['dark', 'light'][i] === t))); } }));
  const notifs = loadNotifs();
  const prefs = card('acct-pref-h', 'Preferences',
    field('acct-lang', 'Language for checklists', langSel), h('div', { class: 'field' }, h('span', { class: 'acct__lbl', id: 'theme-l', text: 'Theme' }), h('div', { class: 'row', role: 'group', 'aria-labelledby': 'theme-l' }, themeBtns)),
    h('fieldset', { class: 'acct__fs' }, h('legend', { text: 'Notifications' }), NOTIFS.map(([k, t]) => h('label', { class: 'acct__chk' }, h('input', { type: 'checkbox', checked: !!notifs[k], onChange: (e) => { notifs[k] = e.target.checked; setItem(NOTIF_KEY, JSON.stringify(notifs)); } }), h('span', { text: t }))),
      h('p', { class: 'field__hint', text: 'Choices are saved on this device. Email and push delivery isn’t switched on yet, so nothing is sent today.' })));

  // ---- places
  const homeId = locId(me.profile?.homeLocation); const all = [...locs.states, ...locs.districts];
  const homeSel = h('select', { id: 'acct-home', onChange: async (e) => { try { await setHome(e.target.value || null); toast('Home location saved', 'success'); } catch (er) { toast(er.message, 'error'); } } },
    h('option', { value: '', text: 'Not set' }), all.map((l) => h('option', { value: locId(l), text: `${l.name}${l.type === 'district' && l.stateName ? `, ${l.stateName}` : ''}`, selected: locId(l) === homeId })));
  const list = h('ul', { class: 'stack' });
  const paintSaved = () => mount(list, ...(saved.length ? saved.map((s) => h('li', { class: 'row' }, h('span', { text: s.label || s.location?.name || 'Place' }), h('span', { class: 'card__sub', text: s.label && s.location?.name ? s.location.name : '' }),
    h('button', { class: 'btn btn--ghost btn--danger', type: 'button', 'aria-label': `Remove ${s.label || s.location?.name}`, text: 'Remove', onClick: async () => { try { await removeLocation(locId(s.location)); saved = saved.filter((x) => x !== s); paintSaved(); toast('Removed', 'success'); } catch (er) { toast(er.message, 'error'); } } })))
    : [h('li', { class: 'card__sub', text: 'No saved places yet.' })]));
  paintSaved();
  const places = card('acct-pl-h', 'Saved locations', field('acct-home', 'Home location', homeSel), list, h('a', { class: 'btn btn--ghost', href: '#/locations', text: 'Find places' }));

  // ---- badges + history
  const badges = badgesFrom(sum, { savedCount: saved.length, hasHome: !!homeId });
  const earnedN = badges.filter((b) => b.earned).length;
  const bcard = card('acct-bd-h', 'Badges', h('p', { class: 'card__sub', text: `${earnedN} of ${badges.length} earned` }),
    h('ul', { class: 'acct__badges' }, badges.map((b) => h('li', { class: `badge${b.earned ? ' is-on' : ''}`, title: b.desc }, h('span', { class: 'badge__ic', 'aria-hidden': 'true', text: b.earned ? '★' : '☆' }), h('b', { text: b.label }), h('small', { text: b.earned ? 'Earned' : b.desc })))));
  const hcard = card('acct-hi-h', 'History', acts.length ? h('ul', { class: 'stack' }, acts.map((a) => h('li', { class: 'row' }, h('span', { text: a.message }), h('span', { class: 'card__sub', text: timeAgo(a.createdAt) })))) : emptyState('Nothing yet', 'Tick off a checklist item and it will show up here.'));

  // ---- security
  const cur = h('input', { id: 'pw-cur', type: 'password', autocomplete: 'current-password' }), nw = h('input', { id: 'pw-new', type: 'password', autocomplete: 'new-password' }), cf = h('input', { id: 'pw-conf', type: 'password', autocomplete: 'new-password' });
  const pwBtn = h('button', { class: 'btn btn--primary', type: 'submit', text: 'Change password' });
  const pwForm = h('form', { class: 'stack', novalidate: true, onSubmit: async (e) => {
    e.preventDefault(); const e1 = cur.value ? '' : 'Enter your current password.', e2 = passwordError(nw.value) || (nw.value === cur.value ? 'Choose a different password.' : ''), e3 = cf.value === nw.value ? '' : 'The passwords don’t match.';
    setErr('pw-cur', e1); setErr('pw-new', e2); setErr('pw-conf', e3); if (e1 || e2 || e3) return;
    pwBtn.disabled = true;
    try { await changePassword(cur.value, nw.value); toast('Password changed. Please sign in again.', 'success'); await logout(); navigate('/login'); }
    catch (er) { if (er.status === 401 || er.status === 403) setErr('pw-cur', 'That isn’t your current password.'); else toast(er.message, 'error'); } finally { pwBtn.disabled = false; }
  } }, field('pw-cur', 'Current password', cur), field('pw-new', 'New password', nw, '8 or more characters with a letter and a number.'), field('pw-conf', 'Confirm new password', cf), pwBtn);
  const sec = card('acct-sec-h', 'Security', pwForm, h('div', { class: 'row acct__out' },
    h('button', { class: 'btn', type: 'button', text: 'Sign out', onClick: async () => { await logout(); navigate('/'); } }),
    h('button', { class: 'btn btn--ghost', type: 'button', text: 'Sign out everywhere', onClick: async () => { try { await logoutAll(); } catch { /* signed out locally anyway */ } await logout(); navigate('/login'); } }),
    isAdmin(me) || isAdmin(getState().user) ? h('a', { class: 'btn btn--ghost', href: '#/admin', text: 'Admin panel' }) : null));

  mount(root, pageHead('ACCOUNT // PROFILE & SECURITY', 'My account', 'Your profile, preferences and security.'),
    h('div', { class: 'acct' }, card('acct-pro-h', 'Profile', profileForm), prefs, places, bcard, hcard, sec));
  revealOnScroll(root, '.acct__card');
  return root;
}
