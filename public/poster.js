// Results as pictures for WhatsApp and Facebook, drawn on this phone. 1080 x 1350, up to four winners on each.
import { picUrl, winners } from "./ui.js";
const W = 1080, H = 1350, load = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const disp = (n) => `700 ${n}px "Space Grotesk", system-ui, sans-serif`, body = (n, w = 400) => `${w} ${n}px Inter, system-ui, sans-serif`;
function wrap(x, t, w, max) { const out = []; let l = ""; for (const k of String(t).split(" ")) { const n = l ? l + " " + k : k; if (l && x.measureText(n).width > w) { out.push(l); l = k; } else l = n; } out.push(l); if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].replace(/.{2}$/, "…"); } return out; }
function round(x, a, b, w, h, r) { x.beginPath(); x.roundRect ? x.roundRect(a, b, w, h, r) : x.rect(a, b, w, h); }

export async function results(e, list, area, colour, out) {
  const items = list.flatMap((p) => { const w = winners(p); return w.map((c) => ({ title: p.title + (w.unopposed ? " (unopposed)" : ""), c })); }), ties = list.filter((p) => winners(p).tie).map((p) => p.title);
  if (!items.length) throw new Error("There is no winner to show here yet.");
  try { await Promise.all([document.fonts.load(disp(60)), document.fonts.load(body(30)), document.fonts.load(body(30, 600))]); } catch { /* the phone's own font is used */ }
  const logo = await load(e.logo), mark = await load("/logo.svg"), files = [], pages = Math.ceil(items.length / 4); out.replaceChildren();
  for (let n = 0; n < pages; n++) {
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"), set = items.slice(n * 4, n * 4 + 4); x.textAlign = "center";
    x.fillStyle = "#F7F7F4"; x.fillRect(0, 0, W, H); x.fillStyle = colour || "#111"; x.fillRect(0, 0, W, 372);
    x.fillStyle = "#fff"; round(x, W / 2 - 62, 40, 124, 124, 26); x.fill(); const l = logo || mark; if (l) { const k = Math.min(104 / (l.width || 104), 104 / (l.height || 104)), w = (l.width || 104) * k, h = (l.height || 104) * k; x.drawImage(l, W / 2 - w / 2, 102 - h / 2, w, h); }
    x.font = disp(58); let y = 232; for (const t of wrap(x, e.title + (area ? `: ${area}` : ""), 980, 2)) { x.fillText(t, W / 2, y); y += 60; }
    x.font = body(31); x.fillText(wrap(x, e.institution, 1000, 1)[0], W / 2, y - 6);
    const one = set.length === 1, two = set.length === 2, cols = one ? 1 : 2, cw = one ? 620 : 480, rows = Math.ceil(set.length / cols), ph = one ? 560 : two ? 520 : 222, pw = ph * 5 / 6, top = one || two ? 440 : 396, rh = 428;
    for (const [i, { title, c: p }] of set.entries()) {
      const last = set.length % 2 && i === set.length - 1, cx = one || last ? W / 2 : 290 + (i % 2) * 500, py = top + Math.floor(i / cols) * rh, img = p.pic ? await load(picUrl(p.nom, p.pic)) : null;
      x.save(); round(x, cx - pw / 2, py, pw, ph, 28); x.clip(); x.fillStyle = "#2E7D2B"; x.fillRect(cx - pw / 2, py, pw, ph); if (img) { const k = Math.max(pw / img.width, ph / img.height); x.drawImage(img, cx - img.width * k / 2, py, img.width * k, img.height * k); } else { x.fillStyle = "#fff"; x.font = disp(ph / 3); x.fillText(p.name.split(/[ ,]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2), cx, py + ph / 2 + ph / 9); } x.restore();
      x.fillStyle = "#111"; const big = one || two; let ty = py + ph + (big ? 62 : 44); x.font = disp(big ? 50 : 35); for (const t of wrap(x, p.name, cw, 2)) { x.fillText(t, cx, ty); ty += big ? 54 : 37; }
      x.fillStyle = "#8F4A0A"; x.font = body(big ? 34 : 27, 600); for (const t of wrap(x, (e.is_test || e.paper ? "" : "Elected ") + title, cw, 2)) { x.fillText(t, cx, ty - 4); ty += big ? 42 : 34; } x.fillStyle = "#444"; x.font = body(big ? 32 : 26); x.fillText(`${p.votes} vote${p.votes === 1 ? "" : "s"}`, cx, ty);
    }
    x.fillStyle = "#111"; x.fillRect(0, H - 92, W, 92); x.fillStyle = "#fff"; x.font = body(29, 600);
    x.fillText(`${e.is_test ? "PRACTICE ELECTION, NOT REAL RESULTS" : e.paper ? "Online votes only. Paper ballots are counted separately" : "Election results"}${pages > 1 ? `   ${n + 1} of ${pages}` : ""}`, W / 2, H - 52); x.font = body(23); x.fillText(`NACOSU eBallot   ${location.host}`, W / 2, H - 20);
    const blob = await new Promise((r) => c.toBlob(r, "image/png")), f = new File([blob], `Results-${e.union_name}${area ? "-" + area : ""}${pages > 1 ? "-" + (n + 1) : ""}.png`, { type: "image/png" }); files.push(f);
    c.className = "poster"; c.setAttribute("role", "img"); c.setAttribute("aria-label", set.map((s) => `${s.title}: ${s.c.name}`).join(". ")); out.append(c);
  }
  const save = () => files.forEach((f) => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); });
  const add = (t, cls, fn) => { const b = document.createElement("button"); b.textContent = t; b.className = cls; b.addEventListener("click", fn); out.append(b); };
  if (navigator.canShare && navigator.canShare({ files })) add("Share now", "go", () => navigator.share({ files, title: e.title }).catch(() => {}));
  add(files.length > 1 ? `Save ${files.length} pictures` : "Save picture", "alt", save);
  if (ties.length) { const p = document.createElement("p"); p.className = "note"; p.textContent = "Not shown because of a tie: " + ties.join(", "); out.append(p); }
  out.scrollIntoView({ behavior: "smooth", block: "start" });
}
