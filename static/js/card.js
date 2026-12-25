/* Renders a shareable "story card" PNG on a canvas. */
export async function storyCard({ title, text, langName }) {
  try { await document.fonts.load('48px "Cormorant Garamond"'); } catch {}
  const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#0c0b10"); bg.addColorStop(1, "#16120a");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (const [x, y, r, col] of [[160, 120, 520, "rgba(212,175,106,.28)"], [980, 300, 460, "rgba(201,115,138,.22)"], [540, 1300, 560, "rgba(111,183,168,.14)"]]) {
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, "transparent"); g.fillStyle = rg; g.fillRect(0, 0, W, H);
  }
  g.strokeStyle = "rgba(212,175,106,.55)"; g.lineWidth = 2; g.strokeRect(46, 46, W - 92, H - 92);
  g.strokeStyle = "rgba(212,175,106,.2)"; g.strokeRect(62, 62, W - 124, H - 124);
  g.textAlign = "center";
  g.fillStyle = "#d4af6a"; g.font = '500 26px Inter, sans-serif'; g.letterSpacing = "12px"; g.textAlign = "right"; g.fillText("K A T H A  ·", W / 2 + 40, 170);
  g.letterSpacing = "0px"; g.textAlign = "left"; g.font = '500 34px "Cormorant Garamond", serif'; g.fillText("कथा", W / 2 + 62, 170); g.textAlign = "center";
  g.fillStyle = "#f3dca3"; g.font = '500 78px "Cormorant Garamond", Georgia, serif';
  let y = wrap(g, title || "A story", W / 2, 360, W - 260, 90, 3);
  g.fillStyle = "rgba(212,175,106,.7)"; g.fillRect(W / 2 - 40, y + 10, 80, 2);
  g.fillStyle = "#cfc8b8"; g.font = 'italic 40px "Cormorant Garamond", Georgia, serif';
  const clean = (text || "").replace(/<[^>]*>|\[[^\]]*\]/g, "").replace(/^\s*[A-Za-z ]{1,20}:\s*/gm, "").replace(/\s+/g, " ").trim();
  const excerpt = clean.length > 330 ? clean.slice(0, 330).replace(/\s+\S*$/, "") + "…" : clean;
  wrap(g, "“" + excerpt + "”", W / 2, y + 90, W - 260, 62, 9);
  g.fillStyle = "#8d887c"; g.font = '400 22px Inter, sans-serif'; g.letterSpacing = "6px";
  g.fillText((langName || "").toUpperCase() + "  ·  AI-GENERATED VOICE", W / 2, H - 130);
  g.fillStyle = "#d4af6a"; g.fillText("MADE WITH SARVAM AI", W / 2, H - 92);
  return new Promise((res) => c.toBlob(res, "image/png"));
}
function wrap(g, text, x, y, maxW, lh, maxLines) {
  const words = text.split(/\s+/); let line = "", lines = [];
  for (const w of words) { const t = line ? line + " " + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => g.fillText(i === maxLines - 1 && lines.length > maxLines ? l + "…" : l, x, y + i * lh));
  return y + Math.min(lines.length, maxLines) * lh;
}
