import { api, $, toast } from "./api.js";
import { Player } from "./audio.js";
import * as lib from "./library.js";
import { storyCard } from "./card.js";

const player = new Player($("cv"));
let cfg, style = "Narration", lastTopic = "", lastText = "";
const METRICS_KEY = "katha.workspace.stats.v1";
const MIC_DENIED = "Microphone access was denied. Allow it in your browser settings and try again.";
const microphoneError = (e) => e && (e.name === "NotAllowedError" || e.name === "PermissionDeniedError") ? MIC_DENIED : "The microphone could not be started. Please check your device and try again.";
function readStats() {
  try {
    const stats = JSON.parse(localStorage.getItem(METRICS_KEY) || "{}");
    return { stories: Number.isFinite(stats.stories) ? stats.stories : 0, languages: Array.isArray(stats.languages) ? stats.languages : [], voices: Array.isArray(stats.voices) ? stats.voices : [], seconds: Number.isFinite(stats.seconds) ? stats.seconds : 0 };
  } catch { return { stories: 0, languages: [], voices: [], seconds: 0 }; }
}
function updateStats(change = {}) {
  const stats = readStats();
  stats.stories += change.story ? 1 : 0;
  if (change.language && !stats.languages.includes(change.language)) stats.languages.push(change.language);
  for (const voice of change.voices || []) if (voice && !stats.voices.includes(voice)) stats.voices.push(voice);
  stats.seconds += change.seconds || 0;
  if (Object.keys(change).length) {
    try { localStorage.setItem(METRICS_KEY, JSON.stringify(stats)); }
    catch { toast("Workspace statistics could not be saved in this browser.", true); }
  }
  $("stat-stories").textContent = stats.stories;
  $("stat-languages").textContent = stats.languages.length;
  $("stat-voices").textContent = stats.voices.length;
  $("stat-minutes").textContent = (stats.seconds / 60).toFixed(stats.seconds ? 1 : 0);
}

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

const status = (t, err) => { const s = $("status"); s.textContent = t || ""; s.className = "status" + (err ? " err" : ""); if (err && t) toast(t, true); };
const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle("busy", on); };

/* ---------- setup ---------- */
async function init() {
  let saved = null; try { saved = localStorage.getItem("katha.theme"); } catch {} if (saved) setTheme(saved);
  updateStats();
  try { cfg = await api("/api/config"); } catch { renderLibrary(); $("banner").hidden = false; $("bannerText").textContent = "Could not load Katha's settings. Please check the server and refresh the page."; return; }
  for (const [c, n] of Object.entries(cfg.languages)) { $("lang").add(new Option(n, c)); $("top-lang").add(new Option(n, c)); $("xlang").add(new Option(n, c)); $("dlang").add(new Option(n, c)); }
  for (const [k, n] of Object.entries(cfg.writers || {})) $("writer").add(new Option(n, k));
  $("lang").value = "hi-IN"; $("top-lang").value = $("lang").value; $("xlang").value = "en-IN"; $("dlang").value = "en-IN";
  TAGS.forEach((t) => { const b = document.createElement("button"); b.className = "tag"; b.textContent = t; b.onclick = () => insertTag(t); $("tags").appendChild(b); });
  $("track").innerHTML = [...Object.values(cfg.native), ...Object.values(cfg.native)].map((n) => `<span>${n}</span>`).join("");
  const g = $("glyphs"), chars = "कथाகதைకథবাংলাગુજરાતીಕಥೆകഥਕਹਾਣੀଗଳ୍ପ";
  for (let i = 0; i < 16; i++) { const s = document.createElement("span"); s.textContent = chars[i % chars.length]; s.style.cssText = `left:${(i * 6.4) % 100}%;top:${30 + (i * 17) % 60}%;font-size:${60 + (i * 13) % 90}px;animation-duration:${14 + (i * 3) % 12}s;animation-delay:-${i * 2}s`; g.appendChild(s); }
  renderVoices(); renderLibrary();
  $("agentbox").hidden = !cfg.agentSet;
  $("agentnav").hidden = !cfg.agentSet;
  if (cfg.agentSet) mountAgent(cfg.agent);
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
      } catch { status("We couldn't create your voice. Please try again.", 1); }
    };
    r.start(); $("recvoice").disabled = true; let left = 12; $("recvoice").textContent = "Recording… " + left + "s";
    const t = setInterval(() => { left--; $("recvoice").textContent = "Recording… " + left + "s"; if (left <= 0) { clearInterval(t); r.stop(); } }, 1000);
    status("Speak naturally for 12 seconds, for example read a few lines of a story.");
  } catch (e) { toast(microphoneError(e), true); }
};
$("delvoice").onclick = () => { try { localStorage.removeItem("katha.myvoice"); } catch {} renderVoices(); toast("Your voice was removed from this browser."); };
function insertTag(t) { const el = $("script"), a = el.selectionStart, b = el.selectionEnd; el.setRangeText(t.startsWith("<") ? t : " " + t + " ", a, b, "end"); el.focus(); }
$("lang").onchange = () => { $("top-lang").value = $("lang").value; renderVoices(); };
$("top-lang").onchange = () => { $("lang").value = $("top-lang").value; renderVoices(); };
$("pace").oninput = (e) => ($("paceV").textContent = (+e.target.value).toFixed(2) + "×");
const setTheme = (t) => { document.documentElement.dataset.theme = t; $("theme").textContent = t === "dark" ? "Light" : "Dark"; try { localStorage.setItem("katha.theme", t); } catch {} };
$("theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
addEventListener("scroll", () => $("nav").classList.toggle("scrolled", scrollY > 10), { passive: true });

/* ---------- idea, compose, translate, save ---------- */
$("surprise").onclick = () => { $("topic").value = IDEAS[Math.floor(Math.random() * IDEAS.length)]; $("topic").focus(); };
$("compose").onclick = async () => {
  const topic = $("topic").value.trim();
  if (!topic) { status("Tell me what the story is about, or tap Surprise me.", 1); $("topic").focus(); return false; }
  const language = $("lang").value;
  busy($("compose"), true); status("Writing your story…");
  try {
    const r = await api("/api/story", { topic, language, tone: $("tone").value, cast: $("cast").checked, writer: $("writer").value });
    $("script").value = r.text; lastTopic = topic; updateStats({ story: true, language }); status("Story ready. Edit it, then press Perform story.");
    return true;
  } catch { status("We couldn't write your story. Please try again.", 1); return false; }
  finally { busy($("compose"), false); }
};
$("compose-perform").onclick = async () => {
  busy($("compose-perform"), true);
  try { if (await $("compose").onclick()) { $("voices").scrollIntoView({ behavior: "smooth" }); await $("narrate").onclick(); } }
  finally { busy($("compose-perform"), false); }
};
$("translate").onclick = async () => {
  const text = $("script").value.trim(); if (!text) { status("Write or compose a story first.", 1); return; }
  busy($("translate"), true); status("Translating…");
  try {
    const r = await api("/api/translate", { text, language: $("xlang").value });
    $("script").value = r.text; $("lang").value = $("xlang").value; $("top-lang").value = $("lang").value; renderVoices(); status("Translated. Choose a voice and press Perform.");
  } catch { status("We couldn't translate your story. Please try again.", 1); }
  busy($("translate"), false);
};
$("docfile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = "";
  if (f.size > 6e6) { status("Please choose a file under 6 MB.", 1); return; }
  busy($("compose"), true); status("Document AI is reading your file… this can take up to a minute.");
  try {
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(f); });
    const r = await api("/api/document", { file: b64, name: f.name, mime: f.type, language: $("lang").value, docLanguage: $("dlang").value, cast: $("cast").checked, writer: $("writer").value });
    $("script").value = r.text; lastTopic = f.name.replace(/\.[^.]+$/, ""); updateStats({ story: true, language: $("lang").value }); status("Document ready. Edit it, then press Perform.");
  } catch { status("We couldn't turn that document into a story. Please check the file and try again.", 1); }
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
  } catch { status("We couldn't check your story. Please try again.", 1); }
  busy($("check"), false);
};
/* Sarvam Voice Agents widget: the server adds the key, so the page never holds it. */
function mountAgent(a) {
  if (!a || $("agentwidget").childElementCount) return;
  // The widget calls Sarvam directly, so send that one call through our server, which adds the key.
  if (!window.__katha_fetch) {
    window.__katha_fetch = window.fetch.bind(window);
    window.fetch = (u, o) => {
      const url = typeof u === "string" ? u : (u && u.url) || "";
      if (url.startsWith("https://apps.sarvam.ai/api/app-runtime/"))
        return window.__katha_fetch("/api/sarvam/" + url.slice("https://apps.sarvam.ai/api/app-runtime/".length), { method: "GET" });
      return window.__katha_fetch(u, o);
    };
  }
  const sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/@sarvam/voice-agents-embed@1.0.0";
  sc.onload = () => {
    const w = document.createElement("sarvam-widget");
    w.setAttribute("api-key", "via-server"); w.setAttribute("base-url", location.origin + "/api/sarvam/"); w.setAttribute("app-id", a.appId); w.setAttribute("org-id", a.orgId);
    w.setAttribute("workspace-id", a.workspaceId); w.setAttribute("user-id", "katha-" + Math.random().toString(36).slice(2, 10));
    w.setAttribute("button-text", "Talk to the storyteller"); w.setAttribute("interaction-type", "call");
    $("agentwidget").appendChild(w);
  };
  sc.onerror = () => { $("agentwidget").textContent = "The voice widget could not load. Please try again later."; };
  document.head.appendChild(sc);
}
$("save").onclick = () => {
  const text = $("script").value.trim(); if (!text) { toast("Nothing to save yet.", true); return; }
  lib.save({ title: lastTopic || text.replace(/<[^>]*>|\[[^\]]*\]/g, "").slice(0, 40), lang: $("lang").value, voice: $("voice").value, text });
  renderLibrary(); toast("Saved to your library.");
};
function renderLibrary() {
  const g = $("libgrid"), list = lib.all();
  if (!list.length) { g.innerHTML = '<div class="empty"><span class="empty-icon" aria-hidden="true">▤</span><strong>No stories yet</strong><span>Your saved stories will appear here.</span></div>'; return; }
  g.innerHTML = "";
  for (const s of list) {
    const d = document.createElement("div"); d.className = "story";
    const meta = document.createElement("div"); meta.className = "meta"; meta.textContent = ((cfg && cfg.languages[s.lang]) || s.lang || "") + " · " + new Date(s.ts).toLocaleDateString();
    const h = document.createElement("h4"); h.textContent = s.title;
    const p = document.createElement("p"); p.textContent = s.text.replace(/<[^>]*>|\[[^\]]*\]/g, "").replace(/^\s*[A-Za-z ]{1,20}:\s*/gm, "");
    const a = document.createElement("div"); a.className = "acts";
    const open = document.createElement("button"); open.className = "btn gold sm"; open.textContent = "Open";
    const load = () => { if (!cfg) { toast("Katha's settings aren't available. Please refresh the page.", true); return false; } $("script").value = s.text; $("lang").value = s.lang; $("top-lang").value = s.lang; lastTopic = s.title; renderVoices(); if ([...$("voice").options].some((o) => o.value === s.voice)) $("voice").value = s.voice; location.hash = "voices"; return true; };
    open.onclick = () => { if (load()) toast("Loaded. Press Perform story."); };
    const play = document.createElement("button"); play.className = "btn ghost sm"; play.textContent = "▶ Play"; play.setAttribute("aria-label", "Play " + s.title); play.onclick = () => { if (load()) $("narrate").click(); };
    const del = document.createElement("button"); del.className = "btn ghost sm"; del.textContent = "Delete";
    del.onclick = () => { lib.remove(s.id); renderLibrary(); };
    a.append(play, open, del); d.append(h, meta, p, a); g.appendChild(d);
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
      try {
        const b64 = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(",")[1]); f.onerror = rej; f.readAsDataURL(blob); });
        const r = await api("/api/transcribe", { audio: b64, mime: blob.type, language: $("lang").value }); if (r.text) { $("topic").value = r.text; status("Got it. Press Write story."); } else status("I could not hear anything. Try again.", 1);
      } catch { status("We couldn't transcribe your recording. Please try again.", 1); }
    };
    const recorder = rec;
    rec.start(); setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 28000); $("mic").classList.add("rec"); status("Recording… tap the mic again to stop (30 s max).");
  } catch (e) { toast(microphoneError(e), true); }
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
    if (!parts.length) throw new Error("No narratable text");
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
      () => { status("The end. Save it, download the audio, or make a story card."); $("dl").disabled = $("cardbtn").disabled = false; $("pause").disabled = true; updateStats({ language: lang, voices: cast.map((c) => c.voice || c.voiceName), seconds: player.buffers.reduce((sum, b) => sum + b.duration, 0) }); });
    $("idle").style.opacity = 0; status("Warming up the voice… the first line takes a few seconds");
    let next = 0, started = false, failed = false;
    const worker = async () => {
      while (!failed) {
        const i = next++; if (i >= parts.length || gen !== player.gen) return;
        try {
          const r = await api("/api/tts", { text: parts[i].text, language: lang, voice: parts[i].voice, pace });
          if (gen !== player.gen) return;
          await player.add(gen, i, r.audio); lines[i].classList.add("ready");
          if (!started) { started = true; $("pause").disabled = false; }
          status(player.ready < parts.length ? `Voicing your story… ${player.ready}/${parts.length}` : "Performing…");
        } catch { failed = true; if (gen === player.gen) { player.stop(); $("pause").disabled = true; status("We couldn't perform your story. Please try again.", 1); } return; }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    lastText = text;
  } catch { status("We couldn't prepare your story for playback. Please try again.", 1); }
  busy($("narrate"), false);
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

$("pause").onclick = () => { const s = player.toggle(); if (s) $("pause").textContent = s === "paused" ? "Resume" : "Pause"; };
player.onProgress = (value) => { const percent = Math.round(value * 100); $("bar").style.width = percent + "%"; $("playback-progress").setAttribute("aria-valuenow", percent); };
$("dl").onclick = () => { const b = player.wav(); if (!b) return; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "katha-story.wav"; a.click(); };
$("cardbtn").onclick = async () => {
  const b = await storyCard({ title: lastTopic || "A story, performed", text: $("script").value, langName: cfg.languages[$("lang").value] });
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "katha-story-card.png"; a.click(); toast("Story card downloaded.");
};
$("sample").onclick = () => {
  $("script").value = SAMPLE; $("lang").value = "en-IN"; $("top-lang").value = "en-IN"; lastTopic = "The Lantern in the Attic"; renderVoices();
  location.hash = "studio"; setTimeout(() => $("narrate").click(), 500);
};
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); ($("script").value.trim() ? $("narrate") : $("compose")).click(); }
  if (e.key === "Escape") { player.stop(); status("Stopped."); busy($("narrate"), false); $("pause").disabled = true; $("idle").style.opacity = 1; }
});

/* ---------- workspace navigation ---------- */
function showMenu(open) {
  $("sidebar").classList.toggle("open", open);
  $("sidebar-backdrop").hidden = !open;
  $("menu-button").setAttribute("aria-expanded", String(open));
}
$("menu-button").onclick = () => showMenu(!$("sidebar").classList.contains("open"));
$("sidebar-backdrop").onclick = () => showMenu(false);
document.querySelectorAll(".nav-link[href]").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".nav-link[href]").forEach((item) => item.classList.remove("active"));
    link.classList.add("active"); $("current-page").textContent = link.dataset.page;
    if (link.hash === "#myvoice") $("myvoice").open = true;
    showMenu(false);
  });
});
$("reset-data").onclick = () => {
  if (!confirm("Remove all saved stories from this browser? Other settings and your voice will be kept.")) return;
  try { localStorage.removeItem("katha.library.v1"); renderLibrary(); toast("Saved stories removed from this browser."); }
  catch { toast("Saved stories could not be removed. Please try again.", true); }
};

/* ---------- Katha Bot ---------- */
let helperTab = "ideas", helperRecorder = null;
function showLocalIdeas(topic) {
  const subject = topic.replace(/\s+/g, " ").trim();
  const ideas = [
    `A surprising secret changes what everyone knows about ${subject}.`,
    `An unlikely friendship grows around ${subject} when it is needed most.`,
    `A curious child sets out to discover the truth about ${subject}.`,
    `A celebration of ${subject} takes an unexpected turn.`,
    `An old legend about ${subject} leads to a brave new adventure.`,
  ];
  $("helper-result").classList.remove("err");
  $("helper-result").textContent = "Here are five built-in ideas inspired by your topic:\n\n" + ideas.map((idea, i) => `${i + 1}. ${idea}`).join("\n");
}
function showHelper(open) {
  if (!open && helperRecorder && helperRecorder.state === "recording") helperRecorder.stop();
  $("helper-panel").hidden = !open;
  $("helper-toggle").setAttribute("aria-expanded", String(open));
  if (open) (helperTab === "dictate" ? $("helper-go") : $("helper-input")).focus();
}
$("helper-toggle").onclick = () => showHelper($("helper-panel").hidden);
$("helper-close").onclick = () => showHelper(false);
document.querySelectorAll(".helper-tabs button").forEach((tab) => {
  tab.onclick = () => {
    if (helperRecorder && helperRecorder.state === "recording") { $("helper-result").textContent = "Stop recording before switching tools."; return; }
    helperTab = tab.dataset.tab;
    document.querySelectorAll(".helper-tabs button").forEach((item) => { item.setAttribute("aria-selected", String(item === tab)); item.tabIndex = item === tab ? 0 : -1; });
    $("helper-description").textContent = helperTab === "ideas" ? "Need a spark? Ask for five ideas about a topic." : helperTab === "quick" ? "Turn an idea into a short story, ready to edit and perform." : "Record an idea and add the transcription to your story topic.";
    $("helper-input").hidden = helperTab === "dictate";
    $("helper-go").textContent = helperTab === "ideas" ? "Get ideas" : helperTab === "quick" ? "Make a quick story" : "Start recording";
    $("helper-result").textContent = ""; $("helper-result").classList.remove("err");
  };
  tab.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll(".helper-tabs button")], offset = event.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(tabs.indexOf(tab) + offset + tabs.length) % tabs.length];
    if (!next.disabled) { next.click(); next.focus(); }
  };
});
$("helper-go").onclick = async () => {
  const result = $("helper-result");
  result.classList.remove("err"); result.textContent = "";
  if (helperTab === "dictate") {
    if (helperRecorder && helperRecorder.state === "recording") { helperRecorder.stop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { result.classList.add("err"); result.textContent = "Microphone is not available in this browser."; return; }
    let stream;
    try {
      busy($("helper-go"), true);
      document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = true; });
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if ($("helper-panel").hidden) {
        stream.getTracks().forEach((track) => track.stop());
        busy($("helper-go"), false); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = false; });
        return;
      }
      const recorder = new MediaRecorder(stream), parts = [];
      helperRecorder = recorder;
      recorder.ondataavailable = (event) => parts.push(event.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        $("helper-go").textContent = "Start recording"; busy($("helper-go"), true); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = true; }); result.textContent = "Transcribing your idea…";
        try {
          const blob = new Blob(parts, { type: recorder.mimeType || "audio/webm" });
          const audio = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
          const response = await api("/api/transcribe", { audio, mime: blob.type, language: $("lang").value });
          if (!response.text) { result.classList.add("err"); result.textContent = "I couldn't hear anything. Please try again."; }
          else { $("topic").value = response.text; result.textContent = "Added to your story topic: " + response.text; }
        } catch { result.classList.add("err"); result.textContent = "We couldn't transcribe your recording. Please try again."; }
        busy($("helper-go"), false); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = false; });
      };
      recorder.start(); busy($("helper-go"), false); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = false; }); $("helper-go").textContent = "Stop recording"; result.textContent = "Recording… select Stop recording when you're done.";
      setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 28000);
    } catch (e) { if (stream) stream.getTracks().forEach((track) => track.stop()); busy($("helper-go"), false); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = false; }); result.classList.add("err"); result.textContent = microphoneError(e); }
    return;
  }
  const topic = $("helper-input").value.trim();
  if (!topic) { if (helperTab !== "ideas") result.classList.add("err"); result.textContent = "Enter a topic to get started."; $("helper-input").focus(); return; }
  const tab = helperTab, language = $("lang").value;
  busy($("helper-go"), true); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = true; });
  result.textContent = tab === "ideas" ? "Thinking of ideas…" : "Writing your story…";
  try {
    const prompt = tab === "ideas" ? "Give five distinct short story ideas, each on a separate line numbered 1. to 5., about: " + topic : "A short story for roughly one minute of narration about: " + topic;
    const response = await api("/api/story", { topic: prompt.slice(0, 300), language, tone: $("tone").value, cast: false, writer: $("writer").value });
    if (tab === "ideas") {
      const ideas = response.text.split("\n").filter((line) => /^\s*(?:[1-5१-५][.)।:]\s*|[-•]\s+)\S/u.test(line));
      const distinct = new Set(ideas.map((line) => line.replace(/^\s*(?:[1-5१-५][.)।:]|[-•])\s*/u, "").trim().toLocaleLowerCase()));
      if (ideas.length !== 5 || distinct.size !== 5) showLocalIdeas(topic);
      else result.textContent = ideas.join("\n");
    } else result.textContent = response.text;
    if (tab === "quick") { $("topic").value = topic; $("script").value = response.text; lastTopic = topic; updateStats({ story: true, language }); status("Quick story ready. Edit it, then press Perform story."); }
  } catch {
    if (tab === "ideas") { console.warn("Katha Bot: story request failed; showing built-in ideas."); showLocalIdeas(topic); }
    else { result.classList.add("err"); result.textContent = "Katha Bot couldn't create that right now. Please try again."; }
  }
  busy($("helper-go"), false); document.querySelectorAll(".helper-tabs button").forEach((button) => { button.disabled = false; });
};
addEventListener("keydown", (e) => { if (e.key === "Escape") { showMenu(false); showHelper(false); } });
init();
