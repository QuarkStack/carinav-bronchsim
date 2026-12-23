// Small page helpers shared by main.js and the pages it opens.

export const $ = (id) => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
/** A name as it reads inside a sentence ("Right main bronchus" > "right main bronchus", "RB4" stays). */
export const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
