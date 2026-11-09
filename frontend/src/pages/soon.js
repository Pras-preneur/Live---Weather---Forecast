import { h } from '../utils/dom.js';
import { API_BASE_FOR_LINKS } from '../services/links.js';
import { HAZARDS, hazardLabel } from '../utils/format.js';

const INFO = {
  checklists: { phase: 'Phase 7', title: 'Interactive checklists', text: 'Tick-off checklists with progress tracking arrive in Phase 7. The content is already live in the API – you can export it now:', points: [], exports: true },
  dashboard: { phase: 'Phase 7', title: 'Your dashboard', text: 'Your preparedness score, saved places and activity appear here in Phase 7.', points: ['Overall preparedness score', 'Progress per hazard', 'Saved locations'] },
  admin: { phase: 'Phase 7', title: 'Admin panel', text: 'Checklist and resource management, audit logs and user roles are available through the API; the admin UI arrives in Phase 7.', points: ['Edit checklists with versioning', 'Verify emergency resources', 'Review the audit log'] },
};

export const make = (key) => ({
  render() {
    const i = INFO[key];
    const exp = i.exports && h('div', { class: 'row' }, HAZARDS.map((hz) =>
      h('a', { class: 'btn', href: `${API_BASE_FOR_LINKS}/checklists/${hz}/export?format=md`, target: '_blank', rel: 'noopener', text: `${hazardLabel(hz)} (.md)` })));
    return h('div', { class: 'page' }, h('div', { class: 'page-head' }, h('h1', { text: i.title })),
      h('section', { class: 'glass soon' }, h('div', { class: 'phase-tag', text: `Coming in ${i.phase}` }), h('p', { text: i.text }),
        i.points.length ? h('ul', {}, i.points.map((p) => h('li', { text: p }))) : null, exp || null));
  },
});
