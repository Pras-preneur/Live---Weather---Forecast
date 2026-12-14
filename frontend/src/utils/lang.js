/** English / Hindi choice, shared with the checklists page. */
export const getLang = () => { try { return localStorage.getItem('wip.lang') === 'hi' ? 'hi' : 'en'; } catch { return 'en'; } };
export const setLang = (l) => { try { localStorage.setItem('wip.lang', l === 'hi' ? 'hi' : 'en'); } catch { /* not remembered */ } };
export const tr = (en, hi) => (getLang() === 'hi' ? hi : en);
