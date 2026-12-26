import { api, $, toast } from "./api.js";
import { Player } from "./audio.js";
import * as lib from "./library.js";
import { storyCard } from "./card.js";

const player = new Player($("cv"));
let cfg, style = "Narration", lastTopic = "", lastText = "";

const IDEAS = [
  "A lighthouse keeper who befriends a lost monsoon cloud",
  "A tiny robot learning to cook her grandmother's recipes",
  "The last bookseller in a town where everyone stopped reading",
  "Two rival kite makers who must save the festival together",
  "A train that only appears at midnight and only for the lonely",
  "A boy who can hear what mountains whisper",
  "The night the village well started singing",
  "A tea seller who finds a letter meant for the moon",
];
const SAMPLE = `Narrator: The attic smelled of cedar and old rain. Elara found a lantern beneath a moth-eaten shawl.
<happy>Its glass heart glowed soft gold.
Lantern: <whisper>Who is there?
Elara: <fear>Did... did the lantern just speak?
Lantern: <happy>Don't be afraid, little one! [LAUGH] I have waited a hundred years for someone to ask.
Narrator: <sad>Elara hugged its warm iron frame, and the dark attic felt like home.`;
const TAGS = ["<happy>", "<sad>", "<fear>", "<whisper>", "<shout>", "<angry>", "<confused>", "[LAUGH]", "[SIGH]", "[CRY]", "[COUGH]"];

const status = (t, err) => { const s = $("status"); s.textContent = t || ""; s.className = "status" + (err ? " err" : ""); };
const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle("busy", on); };

/* ---------- setup ---------- */
async function init() {
  let saved = null; try { saved = localStorage.getItem("katha.theme"); } catch {} if (saved) setTheme(saved);
  try { cfg = await api("/api/config"); } catch (e) { $("banner").hidden = false; $("bannerText").textContent = e.message; return; }
  for (const [c, n] of Object.entries(cfg.languages)) { $("lang").add(new Option(n, c)); $("xlang").add(new Option(n, c)); $("dlang").add(new Option(n, c)); }
  for (const [k, n] of Object.entries(cfg.writers || {})) $("writer").add(new Option(n, k));
  $("lang").value = "hi-IN"; $("xlang").value = "en-IN"; $("dlang").value = "en-IN";
  TAGS.forEach((t) => { const b = document.createElement("button"); b.className = "tag"; b.textContent = t; b.onclick = () => insertTag(t); $("tags").appendChild(b); });
  $("track").innerHTML = [...Object.values(cfg.native), ...Object.values(cfg.native)].map((n) => `<span>${n}</span>`).join("");
  const g = $("glyphs"), chars = "कथाகதைకథবাংলাગુજરાતીಕಥೆകഥਕਹਾਣੀଗଳ୍ପ";
  for (let i = 0; i < 16; i++) { const s = document.createElement("span"); s.textContent = chars[i % chars.length]; s.style.cssText = `left:${(i * 6.4) % 100}%;top:${30 + (i * 17) % 60}%;font-size:${60 + (i * 13) % 90}px;animation-duration:${14 + (i * 3) % 12}s;animation-delay:-${i * 2}s`; g.appendChild(s); }
  renderVoices(); renderLibrary();
  $("agentbox").hidden = !cfg.agentSet;
  const miss = []; if (!cfg.keySet) miss.push("SARVAM_API_KEY"); if (!cfg.ttsSet) miss.push("TTS_MODEL");
  if (miss.length) { $("banner").hidden = false; $("bannerText").textContent = "Setup needed: add " + miss.join(" and ") + " to the .env file, then restart the server."; }
}
function renderVoices() {
  const lp = $("lang").value.split("-")[0];
  let list = cfg.voices.filter((v) => v.lang === lp);
  if (!list.length) list = cfg.voices.filter((v) => v.lang === "hi");
  const styles = [...new Set(list.map((v) => v.style))];
  if (!styles.includes(style)) style = styles[0];
  $("styles").innerHTML = "";
  styles.forEach((s) => { const b = document.createElement("button"); b.className = "chip" + (s === style ? " on" : ""); b.textContent = s; b.onclick = () => { style = s; renderVoices(); }; $("styles").appendChild(b); });
  $("voice").innerHTML = "";
  list.filter((v) => v.style === style).forEach((v) => $("voice").add(new Option(v.name + " · " + v.style, v.id)));
  const mine = myVoice(); $("delvoice").hidden = !mine;
  if (mine) $("voice").add(new Option("My voice · cloned", mine));
}
function myVoice() { try { return localStorage.getItem("katha.myvoice") || ""; } catch { return ""; } }
function toWav(buf) {
  const ch = buf.getChannelData(0), n = ch.length, out = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, t) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); out.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, 1, true); out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * 2, true);
  out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ch[i])) * 32767, true);
  return out.buffer;
}
$("recvoice").onclick = async () => {
  if (!$("consent").checked) { status("Please tick the box to confirm this is your own voice.", 1); return; }
  if (!navigator.mediaDevices) { toast("Microphone is not available in this browser.", true); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const r = new MediaRecorder(stream), parts = [];
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); $("recvoice").disabled = false; $("recvoice").textContent = "Record 12 seconds";
      status("Cloning your voice with Sarvam…");
      try {
        const ac = new AudioContext(), buf = await ac.decodeAudioData(await new Blob(parts).arrayBuffer()); ac.close();
        const bytes = new Uint8Array(toWav(buf)); let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
        const res = await api("/api/clone", { audio: btoa(bin), consent: true, language: $("lang").value });
        try { localStorage.setItem("katha.myvoice", res.voice); } catch {}
        renderVoices(); $("voice").value = res.voice; status("Your voice is ready. Press Perform.");
      } catch (e) { status(e.message, 1); }
    };
    r.start(); $("recvoice").disabled = true; let left = 12; $("recvoice").textContent = "Recording… " + left + "s";
    const t = setInterval(() => { left--; $("recvoice").textContent = "Recording… " + left + "s"; if (left <= 0) { clearInterval(t); r.stop(); } }, 1000);
    status("Speak naturally for 12 seconds, for example read a few lines of a story.");
  } catch { toast("Microphone permission was denied.", true); }
};
$("delvoice").onclick = () => { try { localStorage.removeItem("katha.myvoice"); } catch {} renderVoices(); toast("Your voice was removed from this browser."); };
function insertTag(t) { const el = $("script"), a = el.selectionStart, b = el.selectionEnd; el.setRangeText(t.startsWith("<") ? t : " " + t + " ", a, b, "end"); el.focus(); }
$("lang").onchange = renderVoices;
$("pace").oninput = (e) => ($("paceV").textContent = (+e.target.value).toFixed(2) + "×");
const setTheme = (t) => { document.documentElement.dataset.theme = t; $("theme").textContent = t === "dark" ? "Light" : "Dark"; try { localStorage.setItem("katha.theme", t); } catch {} };
$("theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
addEventListener("scroll", () => $("nav").classList.toggle("scrolled", scrollY > 10), { passive: true });

/* ---------- idea, compose, translate, save ---------- */
$("surprise").onclick = () => { $("topic").value = IDEAS[Math.floor(Math.random() * IDEAS.length)]; $("topic").focus(); };
$("compose").onclick = async () => {
  const topic = $("topic").value.trim();
  if (!topic) { status("Tell me what the story is about, or tap Surprise me.", 1); $("topic").focus(); return; }
  busy($("compose"), true); status("Writing your story…");
  try {
    const r = await api("/api/story", { topic, language: $("lang").value, tone: $("tone").value, cast: $("cast").checked, writer: $("writer").value });
    $("script").value = r.text; lastTopic = topic; status("Story ready. Edit it, then press Perform.");
  } catch (e) { status(e.message, 1); }
  busy($("compose"), false);
};
$("translate").onclick = async () => {
  const text = $("script").value.trim(); if (!text) { status("Write or compose a story first.", 1); return; }
  busy($("translate"), true); status("Translating…");
  try {
    const r = await api("/api/translate", { text, language: $("xlang").value });
    $("script").value = r.text; $("lang").value = $("xlang").value; renderVoices(); status("Translated. Choose a voice and press Perform.");
  } catch (e) { status(e.message, 1); }
  busy($("translate"), false);
};
$("docfile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = "";
  if (f.size > 6e6) { status("Please choose a file under 6 MB.", 1); return; }
  const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(f); });
  busy($("compose"), true); status("Document AI is reading your file… this can take up to a minute.");
  try {
    const r = await api("/api/document", { file: b64, name: f.name, mime: f.type, language: $("lang").value, docLanguage: $("dlang").value, cast: $("cast").checked, writer: $("writer").value });
    $("script").value = r.text; lastTopic = f.name.replace(/\.[^.]+$/, ""); status("Document ready. Edit it, then press Perform.");
  } catch (err) { status(err.message, 1); }
  busy($("compose"), false);
};
$("check").onclick = async () => {
  const text = $("script").value.trim(); if (!text) { status("Write or compose a story first.", 1); return; }
  busy($("check"), true); status("Sarvam Prism is checking the story…");
  try {
    const r = await api("/api/analyze", { text, language: $("lang").value });
    const kid = Math.round(r.kidSafe * 100), lvl = ["very gentle", "mild", "moderate", "strong", "very intense"][Math.max(0, Math.min(4, Math.round(r.intensity)))];
    const v = $("verdict"); v.hidden = false;
    v.textContent = `Prism says: ${kid}% sure it is fine for children · mood: ${r.mood} (${Math.round(r.moodProb * 100)}%) · intensity: ${lvl}`;
    status("Story checked.");
  } catch (e) { status(e.message, 1); }
  busy($("check"), false);
};
$("agentgo").onclick = async () => {
  const q = $("agentq").value.trim(); if (!q) return;
  busy($("agentgo"), true); $("agentans").textContent = "The storyteller is thinking…";
  try { const r = await api("/api/agent", { message: q, language: $("lang").value }); $("agentans").textContent = r.reply; }
  catch (e) { $("agentans").textContent = e.message; }
  busy($("agentgo"), false);
};
$("save").onclick = () => {
  const text = $("script").value.trim(); if (!text) { toast("Nothing to save yet.", true); return; }
  lib.save({ title: lastTopic || text.replace(/<[^>]*>|\[[^\]]*\]/g, "").slice(0, 40), lang: $("lang").value, voice: $("voice").value, text });
  renderLibrary(); toast("Saved to your library.");
};
function renderLibrary() {
  const g = $("libgrid"), list = lib.all();
  if (!list.length) { g.innerHTML = '<div class="empty" style="grid-column:1/-1">No stories yet. Compose one and press Save.</div>'; return; }
  g.innerHTML = "";
  for (const s of list) {
    const d = document.createElement("div"); d.className = "card story";
    const meta = document.createElement("div"); meta.className = "meta"; meta.textContent = (cfg.languages[s.lang] || "") + " · " + new Date(s.ts).toLocaleDateString();
    const h = document.createElement("h4"); h.textContent = s.title;
    const p = document.createElement("p"); p.textContent = s.text.replace(/<[^>]*>|\[[^\]]*\]/g, "").replace(/^\s*[A-Za-z ]{1,20}:\s*/gm, "");
    const a = document.createElement("div"); a.className = "acts";
    const open = document.createElement("button"); open.className = "btn gold sm"; open.textContent = "Open";
    open.onclick = () => { $("script").value = s.text; $("lang").value = s.lang; lastTopic = s.title; renderVoices(); if ([...$("voice").options].some((o) => o.value === s.voice)) $("voice").value = s.voice; location.hash = "studio"; toast("Loaded. Press Perform."); };
    const del = document.createElement("button"); del.className = "btn ghost sm"; del.textContent = "Delete";
    del.onclick = () => { lib.remove(s.id); renderLibrary(); };
    a.append(open, del); d.append(meta, h, p, a); g.appendChild(d);
  }
}

/* ---------- microphone (Sarvam speech to text) ---------- */
let rec, chunks = [];
$("mic").onclick = async () => {
  if (rec && rec.state === "recording") { rec.stop(); return; }
  if (!navigator.mediaDevices) { toast("Microphone is not available in this browser.", true); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    rec = new MediaRecorder(stream); chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); $("mic").classList.remove("rec");
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" }); status("Listening to your idea…");
      const b64 = await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result.split(",")[1]); f.readAsDataURL(blob); });
      try { const r = await api("/api/transcribe", { audio: b64, mime: blob.type, language: $("lang").value }); if (r.text) { $("topic").value = r.text; status("Got it. Press Compose story."); } else status("I could not hear anything. Try again.", 1); }
      catch (e) { status(e.message, 1); }
    };
    rec.start(); setTimeout(() => { if (rec.state === "recording") rec.stop(); }, 28000); $("mic").classList.add("rec"); status("Recording… tap the mic again to stop (30 s max).");
  } catch { toast("Microphone permission was denied.", true); }
};

/* ---------- performance ---------- */
$("narrate").onclick = async () => {
  const text = $("script").value.trim(); if (!text) { status("Write or compose a story first.", 1); return; }
  busy($("narrate"), true); $("dl").disabled = $("cardbtn").disabled = $("pause").disabled = true; $("pause").textContent = "Pause";
  status("Preparing the cast…"); $("bar").style.width = "0";
  try {
    await player.ensure();
    const lang = $("lang").value, pace = +$("pace").value;
    const { parts, cast } = await api("/api/split", { text, language: lang, voice: $("voice").value });
    $("tcard").hidden = false;
    $("castlist").innerHTML = cast.length > 1 ? cast.map((c) => `<span><b>${esc(c.name)}</b> · ${esc(c.voiceName)}</span>`).join("") : "";
    const tr = $("tr"); tr.innerHTML = "";
    const lines = parts.map((p) => {
      const d = document.createElement("div"); d.className = "line";
      if (cast.length > 1) { const w = document.createElement("span"); w.className = "who"; w.textContent = p.speaker; d.appendChild(w); }
      if (p.emotion) { const e = document.createElement("span"); e.className = "em"; e.textContent = p.emotion; d.appendChild(e); }
      d.append(p.display); tr.appendChild(d); return d;
    });
    const gen = player.start(parts.length,
      (i) => { lines.forEach((l, k) => l.classList.toggle("now", k === i)); if (i >= 0) { const l = lines[i]; tr.scrollTo({ top: l.offsetTop - tr.clientHeight / 2, behavior: "smooth" }); } },
      () => { status("The end. Save it, download the audio, or make a story card."); $("dl").disabled = $("cardbtn").disabled = false; $("pause").disabled = true; });
    $("idle").style.opacity = 0; status("Warming up the voice… the first line takes a few seconds");
    let next = 0, started = false, failed = false;
    const worker = async () => {
      while (!failed) {
        const i = next++; if (i >= parts.length || gen !== player.gen) return;
        try {
          const r = await api("/api/tts", { text: parts[i].text, language: lang, voice: parts[i].voice, pace });
          if (gen !== player.gen) return;
          await player.add(gen, i, r.audio); lines[i].classList.add("ready");
          $("bar").style.width = (player.ready / parts.length * 100) + "%";
          if (!started) { started = true; $("pause").disabled = false; }
          status(player.ready < parts.length ? `Voicing your story… ${player.ready}/${parts.length}` : "Performing…");
        } catch (e) { failed = true; if (gen === player.gen) { status(e.message, 1); toast(e.message, true); } return; }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    lastText = text;
  } catch (e) { status(e.message, 1); }
  busy($("narrate"), false);
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

$("pause").onclick = () => { const s = player.toggle(); if (s) $("pause").textContent = s === "paused" ? "Resume" : "Pause"; };
$("dl").onclick = () => { const b = player.wav(); if (!b) return; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "katha-story.wav"; a.click(); };
$("cardbtn").onclick = async () => {
  const b = await storyCard({ title: lastTopic || "A story, performed", text: $("script").value, langName: cfg.languages[$("lang").value] });
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "katha-story-card.png"; a.click(); toast("Story card downloaded.");
};
$("sample").onclick = () => {
  $("script").value = SAMPLE; $("lang").value = "en-IN"; lastTopic = "The Lantern in the Attic"; renderVoices();
  location.hash = "studio"; setTimeout(() => $("narrate").click(), 500);
};
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); ($("script").value.trim() ? $("narrate") : $("compose")).click(); }
  if (e.key === "Escape") { player.stop(); status("Stopped."); busy($("narrate"), false); $("idle").style.opacity = 1; }
});
init();
