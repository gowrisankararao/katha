export async function api(path, body) {
  const opt = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined;
  let r;
  try { r = await fetch(path, opt); } catch { throw new Error("Cannot reach the Katha server. Is `python app.py` running?"); }
  const j = await r.json().catch(() => ({ error: "Bad response from the server" }));
  if (!r.ok) throw new Error(j.error || "Error " + r.status);
  return j;
}
export const $ = (id) => document.getElementById(id);
export function toast(msg, err = false) {
  const t = document.createElement("div");
  t.className = "toast" + (err ? " err" : "");
  t.textContent = msg;
  $("toasts").appendChild(t);
  setTimeout(() => { t.style.transition = ".4s"; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, err ? 6000 : 3200);
}
