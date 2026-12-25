const KEY = "katha.library.v1";
export function all() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } }
function write(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {} }
export function save(entry) { const l = all(); l.unshift({ id: Date.now().toString(36), ts: Date.now(), ...entry }); write(l.slice(0, 60)); }
export function remove(id) { write(all().filter((s) => s.id !== id)); }
