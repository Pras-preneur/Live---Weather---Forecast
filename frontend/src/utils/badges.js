/** Achievement badges derived from the progress summary (pure). */
export function badgesFrom(sum, { savedCount = 0, hasHome = false } = {}) {
  const by = sum?.byHazard || [], lists = sum?.checklists || [];
  const defs = [
    ['first-step', 'First step', 'Complete your first checklist item', (sum?.completedItems || 0) >= 1],
    ['halfway', 'Halfway there', 'Reach a preparedness score of 50', (sum?.score || 0) >= 50],
    ['well-prepared', 'Well prepared', 'Reach a preparedness score of 75', (sum?.score || 0) >= 75],
    ['list-finisher', 'List finisher', 'Finish a whole checklist', lists.some((c) => c.percentComplete >= 100)],
    ['hazard-ready', 'Hazard ready', 'Complete every item for every hazard', by.length > 0 && by.every((x) => x.percent >= 100)],
    ['explorer', 'Explorer', 'Save a place', savedCount >= 1],
    ['home-base', 'Home base', 'Set your home location', !!hasHome],
  ];
  return defs.map(([id, label, desc, earned]) => ({ id, label, desc, earned: !!earned }));
}
