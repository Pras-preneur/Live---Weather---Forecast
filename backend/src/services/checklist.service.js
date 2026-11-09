/**
 * Pure checklist logic (no DB): risk-based prioritization, progress maths,
 * preparedness score and export formatting. Unit-tested in tests/unit.
 */
import { PHASES } from '../models/constants.js';

export const LEVEL_RANK = { Low: 0, Moderate: 1, High: 2, Severe: 3 };
export const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };
export const PRIORITY_WEIGHT = { critical: 3, high: 2, medium: 1, low: 1 };
const PHASE_RANK = Object.fromEntries(PHASES.map((p, i) => [p, i]));

/** Urgency band shown to users for a hazard's risk level. */
export function urgencyFor(level) {
  if (level === 'Severe' || level === 'High') return 'act_now';
  if (level === 'Moderate') return 'prepare';
  return 'awareness';
}

const sortItems = (items) =>
  [...items]
    .filter((i) => i.isActive !== false)
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.order ?? 0) - (b.order ?? 0));

/**
 * Group checklists by hazard and order them by current risk.
 * Hazards with higher risk come first; within a hazard phases stay
 * Before -> During -> After; items are sorted critical -> low. When a
 * hazard is High/Severe, its critical and high items are flagged
 * `recommended` so the UI can surface them first.
 *
 * @param {Array} checklists  plain checklist objects
 * @param {Array<{hazard:string, level:string}>} risks
 */
export function prioritizeChecklists(checklists, risks = []) {
  const levelByHazard = new Map(risks.map((r) => [r.hazard, r.level]));
  const groups = new Map();

  for (const c of checklists) {
    if (!groups.has(c.hazard)) {
      const level = levelByHazard.get(c.hazard) ?? null;
      groups.set(c.hazard, { hazard: c.hazard, level, urgency: urgencyFor(level), checklists: [] });
    }
    const g = groups.get(c.hazard);
    const flag = g.urgency === 'act_now';
    g.checklists.push({
      ...c,
      items: sortItems(c.items || []).map((i) => ({
        ...i,
        recommended: flag && (i.priority === 'critical' || i.priority === 'high'),
      })),
    });
  }

  const out = [...groups.values()];
  for (const g of out) g.checklists.sort((a, b) => PHASE_RANK[a.phase] - PHASE_RANK[b.phase]);
  out.sort(
    (a, b) =>
      (LEVEL_RANK[b.level] ?? -1) - (LEVEL_RANK[a.level] ?? -1) || a.hazard.localeCompare(b.hazard),
  );
  return out;
}

/**
 * Progress for one checklist given completed item keys. Keys not present in
 * the active items (removed by an admin) are ignored.
 */
export function computeProgress(checklist, completedKeys) {
  const active = (checklist.items || []).filter((i) => i.isActive !== false);
  const done = new Set(completedKeys);
  let weightTotal = 0;
  let weightDone = 0;
  let completedCount = 0;
  for (const i of active) {
    const w = PRIORITY_WEIGHT[i.priority] ?? 1;
    weightTotal += w;
    if (done.has(i.key)) {
      weightDone += w;
      completedCount += 1;
    }
  }
  const totalItems = active.length;
  return {
    totalItems,
    completedCount,
    percentComplete: totalItems ? Math.round((completedCount / totalItems) * 100) : 0,
    weightedPercent: weightTotal ? Math.round((weightDone / weightTotal) * 100) : 0,
    validKeys: active.filter((i) => done.has(i.key)).map((i) => i.key),
  };
}

/**
 * Preparedness score (0-100): priority-weighted completion across all
 * active checklists for the given hazards. Critical items count 3x.
 */
export function preparednessScore(checklists, progressByChecklistId) {
  let wTotal = 0;
  let wDone = 0;
  let total = 0;
  let completed = 0;
  const byHazard = {};

  for (const c of checklists) {
    const keys = progressByChecklistId.get(String(c._id)) || [];
    const done = new Set(keys);
    const h = (byHazard[c.hazard] ||= { hazard: c.hazard, total: 0, completed: 0, wTotal: 0, wDone: 0 });
    for (const i of c.items || []) {
      if (i.isActive === false) continue;
      const w = PRIORITY_WEIGHT[i.priority] ?? 1;
      wTotal += w;
      total += 1;
      h.wTotal += w;
      h.total += 1;
      if (done.has(i.key)) {
        wDone += w;
        completed += 1;
        h.wDone += w;
        h.completed += 1;
      }
    }
  }

  const score = wTotal ? Math.round((wDone / wTotal) * 100) : 0;
  return {
    score,
    band: score >= 75 ? 'Well prepared' : score >= 40 ? 'Getting there' : 'Needs attention',
    completedItems: completed,
    pendingItems: total - completed,
    totalItems: total,
    byHazard: Object.values(byHazard).map((h) => ({
      hazard: h.hazard,
      completed: h.completed,
      total: h.total,
      percent: h.wTotal ? Math.round((h.wDone / h.wTotal) * 100) : 0,
    })),
  };
}

const PHASE_LABEL = { before: 'Before', during: 'During', after: 'After' };
const DISCLAIMER = 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.';

const csvCell = (v) => {
  let s = String(v ?? '');
  // neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Render a hazard's checklists for download/print. */
export function exportChecklists(hazardLabel, checklists, format = 'md', lang = 'en') {
  const sorted = [...checklists].sort((a, b) => PHASE_RANK[a.phase] - PHASE_RANK[b.phase]);
  const text = (i) => (lang === 'hi' && i.textHi) || i.text;

  if (format === 'json') {
    return JSON.stringify(
      {
        hazard: hazardLabel,
        disclaimer: DISCLAIMER,
        phases: sorted.map((c) => ({
          phase: c.phase,
          title: c.title,
          version: c.version,
          items: sortItems(c.items).map((i) => ({ key: i.key, text: text(i), priority: i.priority })),
        })),
      },
      null,
      2,
    );
  }

  if (format === 'csv') {
    const rows = [['phase', 'priority', 'item', 'done']];
    for (const c of sorted) for (const i of sortItems(c.items)) rows.push([PHASE_LABEL[c.phase], i.priority, text(i), '']);
    return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  }

  const box = format === 'txt' ? '[ ]' : '- [ ]';
  const lines = [format === 'md' ? `# ${hazardLabel} preparedness checklist` : `${hazardLabel.toUpperCase()} PREPAREDNESS CHECKLIST`, ''];
  for (const c of sorted) {
    lines.push(format === 'md' ? `## ${PHASE_LABEL[c.phase]}` : `${PHASE_LABEL[c.phase].toUpperCase()}`, '');
    for (const i of sortItems(c.items)) lines.push(`${box} ${text(i)}${i.priority === 'critical' ? '  (CRITICAL)' : ''}`);
    lines.push('');
  }
  lines.push(format === 'md' ? `> ${DISCLAIMER}` : DISCLAIMER, '', 'Emergency: 112 | NDMA helpline: 1078');
  return lines.join('\n');
}
