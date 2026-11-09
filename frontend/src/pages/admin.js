import { h, mount, debounce } from '../utils/dom.js';
import { getState } from '../state/store.js';
import * as A from '../services/admin.js';
import { skeleton, toast, emptyState } from '../components/misc.js';
import { hazardLabel, titleCase } from '../utils/format.js';

const TABS = [['overview', 'Overview'], ['checklists', 'Checklists'], ['resources', 'Resources'], ['users', 'Users'], ['audit', 'Audit log']];
const PRIORITIES = ['critical', 'high', 'medium', 'low'];
const STATUSES = ['verified', 'pending', 'unverified', 'broken'];
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const loading = () => h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading' }, skeleton(), skeleton('80%'), skeleton('60%'));
const fail = (e, retry) => h('div', { class: 'glass', role: 'alert' }, emptyState('Couldn’t load', e.message, h('button', { class: 'btn', type: 'button', onClick: retry, text: 'Retry' })));
const table = (head, rows, label) => h('div', { class: 'table-wrap' }, h('table', { class: 'tbl', 'aria-label': label },
  h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col', text: x })))), h('tbody', {}, rows)));

// ------------------------------------------------------------ overview
async function overview(host) {
  const s = await A.stats();
  const tile = (label, value, sub) => h('div', { class: 'glass card admin-tile' }, h('div', { class: 'card__sub', text: label }), h('strong', { class: 'admin-num', text: String(value) }), sub ? h('div', { class: 'card__sub', text: sub }) : null);
  mount(host, h('div', { class: 'grid grid--auto' },
    tile('Users', s.users.total, `${s.users.admins} admin · ${s.users.activeLast7Days} active in 7 days`),
    tile('Active checklists', s.checklists.active, `${s.checklists.items} items`),
    tile('Resources', s.resources.active, `${s.resources.needingVerification} need verification`),
    tile('Progress records', s.progressRecords),
    tile('Audit entries (7 days)', s.auditEntriesLast7Days),
    tile('Active ML models', s.activeModels)));
}

// ------------------------------------------------------------ checklists
async function checklists(host) {
  const { rows } = await A.listChecklists();
  let open = null;
  const detail = h('div', { class: 'stack' });

  async function refresh(updated) {
    const i = rows.findIndex((r) => r._id === updated._id); if (i >= 0) rows[i] = { ...rows[i], ...updated };
    showList(); show(rows[i >= 0 ? i : 0]);
  }
  const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'error'); } };

  function itemForm(c, item) {
    const text = h('input', { id: `t-${item?.key || 'new'}`, value: item?.text || '', maxlength: 400, required: true, 'aria-label': 'Item text' });
    const hi = h('input', { value: item?.textHi || '', maxlength: 400, placeholder: 'हिन्दी (optional)', 'aria-label': 'Hindi text', lang: 'hi' });
    const pri = h('select', { 'aria-label': 'Priority' }, PRIORITIES.map((p) => h('option', { value: p, text: titleCase(p), selected: (item?.priority || 'medium') === p })));
    const save = h('button', { class: 'btn btn--primary', type: 'submit', text: item ? 'Save' : 'Add item' });
    const form = h('form', { class: 'admin-item', novalidate: true }, text, hi, pri, save,
      item ? h('button', { class: 'btn btn--ghost btn--danger', type: 'button', text: 'Remove', 'aria-label': `Remove item ${item.key}`, onClick: guard(async () => { await refresh(await A.removeItem(c._id, item.key)); toast('Item removed', 'success'); }) }) : null);
    form.addEventListener('submit', guard(async (e) => {
      e.preventDefault();
      if (text.value.trim().length < 3) { text.setAttribute('aria-invalid', 'true'); toast('Item text needs at least 3 characters', 'error'); return; }
      const body = { text: text.value.trim(), priority: pri.value, ...(hi.value.trim() ? { textHi: hi.value.trim() } : {}) };
      refresh(item ? await A.updateItem(c._id, item.key, body) : await A.addItem(c._id, body));
      toast(item ? 'Item saved' : 'Item added', 'success');
    }));
    return form;
  }

  function show(c) {
    open = c; if (!c) return mount(detail);
    mount(detail, h('section', { class: 'glass card', 'aria-labelledby': 'adm-cl-h' },
      h('div', { class: 'row' }, h('h2', { id: 'adm-cl-h', text: `${hazardLabel(c.hazard)} · ${titleCase(c.phase)}` }),
        h('span', { class: 'chip', text: `Version ${c.version}` }), h('span', { class: c.isActive ? 'chip chip--ok' : 'chip chip--warn', text: c.isActive ? 'Active' : 'Hidden' }),
        h('button', { class: 'btn', type: 'button', onClick: guard(async () => refresh(await A.updateChecklist(c._id, { isActive: !c.isActive }))), text: c.isActive ? 'Hide from users' : 'Publish' })),
      h('p', { class: 'card__sub', text: `Every save creates a new version and an audit entry. Last updated ${when(c.updatedAt)}${c.updatedBy?.name ? ` by ${c.updatedBy.name}` : ''}. Item keys stay the same, so users keep their progress.` }),
      h('div', { class: 'stack' }, [...c.items].sort((a, b) => a.order - b.order).map((i) => itemForm(c, i))),
      h('h3', { text: 'Add an item' }), itemForm(c, null)));
  }

  const list = h('ul', { class: 'admin-list', 'aria-label': 'Checklists' });
  function showList() {
    mount(list, ...rows.map((c) => h('li', {}, h('button', { class: `btn btn--ghost${open?._id === c._id ? ' is-on' : ''}`, type: 'button', 'aria-pressed': open?._id === c._id ? 'true' : 'false', onClick: () => { show(c); showList(); },
      text: `${hazardLabel(c.hazard)} · ${titleCase(c.phase)} (v${c.version})${c.isActive ? '' : ' · hidden'}` }))));
  }
  showList();
  mount(host, h('div', { class: 'admin-split' }, list, detail));
  if (rows[0]) { show(rows[0]); showList(); }
}

// ------------------------------------------------------------ resources
async function resources(host) {
  const { rows } = await A.listResources();
  const body = rows.map((r) => {
    const status = h('span', { class: `chip ${r.verificationStatus === 'verified' ? 'chip--ok' : r.verificationStatus === 'broken' ? 'chip--bad' : 'chip--warn'}`, text: titleCase(r.verificationStatus) });
    const sel = h('select', { 'aria-label': `Verification status for ${r.title}` }, STATUSES.map((s) => h('option', { value: s, text: titleCase(s), selected: s === r.verificationStatus })));
    const note = h('input', { placeholder: 'Note (e.g. “phone confirmed”)', maxlength: 300, 'aria-label': `Note for ${r.title}` });
    const btn = h('button', { class: 'btn', type: 'button', text: 'Save', onClick: async () => {
      btn.disabled = true;
      try { const u = await A.verifyResource(r._id, sel.value, note.value.trim() || undefined); status.textContent = titleCase(u.verificationStatus); status.className = `chip ${u.verified ? 'chip--ok' : 'chip--warn'}`; toast(`${r.title}: ${titleCase(u.verificationStatus)}`, 'success'); }
      catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
    } });
    return h('tr', {}, h('td', {}, h('strong', { text: r.title }), h('div', { class: 'card__sub', text: r.organization || '' })), h('td', { text: titleCase(r.category) }), h('td', {}, status), h('td', { text: when(r.lastVerifiedAt) }), h('td', {}, h('div', { class: 'row' }, sel, note, btn)));
  });
  mount(host, h('p', { class: 'card__sub', text: 'Only mark an entry Verified after you have checked the number or website against the official source. The public page shows this status.' }),
    table(['Resource', 'Category', 'Status', 'Last checked', 'Update'], body, 'Emergency resources'));
}

// ------------------------------------------------------------ users
async function users(host) {
  const me = getState().user;
  const out = h('div', { 'aria-live': 'polite' });
  async function load(q = '') {
    mount(out, loading());
    try {
      const { rows } = await A.listUsers({ q: q || undefined });
      mount(out, table(['User', 'Role', 'Status', 'Last login', 'Actions'], rows.map((u) => {
        const self = String(u.id || u._id) === String(me?.id || me?._id);
        const id = u.id || u._id;
        const role = h('select', { 'aria-label': `Role for ${u.email}`, disabled: self, onChange: async (e) => { try { await A.changeRole(id, e.target.value); toast(`${u.email} is now ${e.target.value}`, 'success'); } catch (er) { toast(er.message, 'error'); e.target.value = u.role; } } },
          ['user', 'admin'].map((r) => h('option', { value: r, text: titleCase(r), selected: r === u.role })));
        const act = h('button', { class: 'btn btn--ghost', type: 'button', disabled: self, text: u.isActive ? 'Deactivate' : 'Activate', onClick: async () => {
          try { const n = await A.changeStatus(id, !u.isActive); u.isActive = n.isActive; act.textContent = u.isActive ? 'Deactivate' : 'Activate'; st.textContent = u.isActive ? 'Active' : 'Deactivated'; st.className = `chip ${u.isActive ? 'chip--ok' : 'chip--warn'}`; toast('Status updated', 'success'); } catch (er) { toast(er.message, 'error'); }
        } });
        const st = h('span', { class: `chip ${u.isActive ? 'chip--ok' : 'chip--warn'}`, text: u.isActive ? 'Active' : 'Deactivated' });
        return h('tr', {}, h('td', {}, h('strong', { text: u.name }), h('div', { class: 'card__sub', text: u.email })), h('td', {}, role), h('td', {}, st), h('td', { text: when(u.lastLoginAt) }), h('td', {}, self ? h('span', { class: 'card__sub', text: 'This is you' }) : act));
      }), 'Users'));
    } catch (e) { mount(out, fail(e, () => load(q))); }
  }
  mount(host, h('div', { class: 'filters' }, h('div', { class: 'field' }, h('label', { for: 'uq', text: 'Search users' }), h('input', { id: 'uq', type: 'search', placeholder: 'Name or email', onInput: debounce((e) => load(e.target.value.trim()), 300) }))),
    h('p', { class: 'card__sub', text: 'Changing a role or deactivating an account signs that person out everywhere. You cannot change your own role, and the last active admin cannot be demoted.' }), out);
  await load();
}

// ------------------------------------------------------------ audit
async function audit(host) {
  const state = { entityType: '', action: '' };
  const out = h('div', { 'aria-live': 'polite' });
  const sel = (id, label, key, opts) => h('div', { class: 'field' }, h('label', { for: id, text: label }),
    h('select', { id, onChange: (e) => { state[key] = e.target.value; load(); } }, h('option', { value: '', text: 'All' }), opts.map((o) => h('option', { value: o, text: titleCase(o) }))));
  async function load() {
    mount(out, loading());
    try {
      const { rows, meta } = await A.auditLogs({ entityType: state.entityType || undefined, action: state.action || undefined });
      mount(out, rows.length ? table(['When', 'Who', 'Action', 'What'], rows.map((r) => h('tr', {}, h('td', { text: when(r.createdAt) }), h('td', { text: r.actor?.name || r.actorEmail || 'system' }), h('td', {}, h('span', { class: 'chip', text: `${titleCase(r.action)} · ${r.entityType}` })), h('td', { text: r.summary }))), 'Audit log')
        : h('div', { class: 'glass' }, emptyState('No entries', 'Nothing matches these filters.')), meta.total > rows.length ? h('p', { class: 'card__sub', text: `Showing the latest ${rows.length} of ${meta.total}.` }) : null);
    } catch (e) { mount(out, fail(e, load)); }
  }
  mount(host, h('div', { class: 'filters' }, sel('ae', 'Type', 'entityType', ['Checklist', 'Resource', 'User', 'Location', 'ModelMetadata']), sel('aa', 'Action', 'action', ['create', 'update', 'delete', 'verify', 'role_change', 'seed'])), out);
  await load();
}

const VIEWS = { overview, checklists, resources, users, audit };

export async function render({ query = {} } = {}) {
  let tab = VIEWS[query.tab] ? query.tab : 'overview';
  const body = h('div', { class: 'stack', 'aria-live': 'polite' });
  const bar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Admin sections' });
  let seq = 0;
  async function go(next) {
    tab = next; const my = ++seq;
    for (const b of bar.children) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    mount(body, loading());
    try { const box = h('div'); await VIEWS[tab](box); if (my === seq) mount(body, box); }
    catch (e) { if (my === seq) mount(body, fail(e, () => go(tab))); }
  }
  for (const [k, label] of TABS) bar.append(h('button', { class: 'tab', role: 'tab', type: 'button', id: `tab-${k}`, 'data-tab': k, 'aria-selected': 'false', 'aria-controls': 'admin-body', onClick: () => go(k), text: label }));
  bar.addEventListener('keydown', (e) => {
    const keys = TABS.map((t) => t[0]); const i = keys.indexOf(tab);
    if (e.key === 'ArrowRight') { go(keys[(i + 1) % keys.length]); bar.children[(i + 1) % keys.length].focus(); }
    if (e.key === 'ArrowLeft') { go(keys[(i + keys.length - 1) % keys.length]); bar.children[(i + keys.length - 1) % keys.length].focus(); }
  });
  body.id = 'admin-body'; body.setAttribute('role', 'tabpanel');
  const root = h('div', { class: 'page' }, h('div', { class: 'page-head' }, h('h1', { text: 'Admin panel' }), h('p', { text: 'Every change here is recorded in the audit log.' })), bar, body);
  go(tab);
  return root;
}
