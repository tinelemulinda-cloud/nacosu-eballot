import { calm } from "./motion.js";
export const app = document.getElementById("app"), $ = (s) => app.querySelector(s);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Africa/Lusaka", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const sum = (l, k) => l.reduce((t, x) => t + x[k], 0);

export async function api(r, body, params = {}) {
  const url = "/api?" + new URLSearchParams({ r, ...params });
  let res, d;
  try { res = await fetch(url, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}); d = await res.json(); }
  catch { throw new Error("No connection. Check your network and try again."); }
  if (!res.ok) throw Object.assign(new Error(d.error || "Something went wrong."), { status: res.status, setup: d.setup });
  return d;
}
let lastPage = "";
export function show(html, practice = false) {
  app.innerHTML = html; document.getElementById("practice").hidden = !practice;
  // Pages glide in when you arrive, but not when the same page refreshes.
  const page = location.hash + (app.querySelector("h1") || {}).textContent, fresh = page !== lastPage; lastPage = page;
  app.classList.toggle("enter", fresh);
  const move = fresh && !calm(); app.classList.toggle("move", move);
  const fill = () => {
    app.querySelectorAll("[data-w]").forEach((i, k) => { i.style.transitionDelay = Math.min(k * 70, 700) + "ms"; i.style.width = i.dataset.w + "%"; });
    app.querySelectorAll("[data-ring]").forEach((c) => { c.style.strokeDashoffset = 100 - c.dataset.ring; });
  };
  if (move) { void app.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(fill)); app.querySelectorAll("[data-n]").forEach(countUp); } else fill();
}
export function countUp(el) {
  const to = +el.dataset.n, end = el.textContent, t0 = performance.now(); if (to < 2) return;
  (function tick(now) { const k = Math.min(1, Math.max(0, (now - t0) / 1100)); el.textContent = k < 1 ? end.replace(/\d+/, Math.round(to * (1 - (1 - k) ** 3))) : end; if (k < 1 && el.isConnected) requestAnimationFrame(tick); })(t0);
}
export function countdown(id, closes) {
  const el = document.getElementById(id); if (!el) return;
  const tick = () => {
    const s = Math.max(0, Math.floor((new Date(closes) - Date.now()) / 1000)), v = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
    el.querySelectorAll("b").forEach((b, i) => { const t = String(v[i]).padStart(2, "0"); if (b.textContent !== t) { b.textContent = t; if (!calm() && i === 3) b.animate([{ transform: "translateY(-7px)", opacity: .2 }, {}], 220); } });
    if (!el.isConnected || !s) clearInterval(iv);
  }, iv = setInterval(tick, 1000); tick();
}
export const CLOCK = `<div class="clock" id="clock" role="timer" aria-label="Time left to vote">${["days", "hours", "minutes", "seconds"].map((u) => `<div><b>00</b>${u}</div>`).join("")}</div>`;
export const turnoutRing = (v, r) => `<div class="card ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="#ECECE6" stroke-width="14"/><circle data-ring="${pct(v, r)}" class="ringfill" cx="60" cy="60" r="50" fill="none" stroke="#3E9B3A" stroke-width="14" pathLength="100" transform="rotate(-90 60 60)"/></svg><div><b data-n="${pct(v, r)}">${pct(v, r)}%</b>turnout<br><span data-n="${v}">${v}</span> of ${r} students have voted</div></div>`;
// Connect a form or button to an action, with one place for errors and no double taps.
export function on(sel, fn, event) {
  const el = $(sel); if (!el) return;
  el.addEventListener(event || (el.tagName === "FORM" ? "submit" : "click"), async (ev) => {
    ev.preventDefault();
    const scope = el.tagName === "FORM" ? el : el.parentElement, btn = el.tagName === "FORM" ? el.querySelector("button:not([type=button])") : el;
    const out = scope.querySelector(".err"); if (out) out.textContent = "";
    if (btn) btn.disabled = true;
    try { await fn(el.tagName === "FORM" ? Object.fromEntries(new FormData(el)) : el); }
    catch (e) { if (out && out.isConnected) out.textContent = e.message; else show(`<div class="box bad" role="alert">${esc(e.message)}</div><a class="btn" href="#/">Home</a>`); }
    finally { if (btn) btn.disabled = false; }
  });
}
export const ERR = '<p class="err" role="alert"></p>';
export const bar = (a, b) => `<div class="bar"><i data-w="${pct(a, b)}"></i></div>`;
export const turnoutCard = (t) => `<div class="card">${t.map((g) => `<div class="res"><div><span>${esc(g.name)}</span><span>${g.voted} of ${g.registered}, ${pct(g.voted, g.registered)}%</span></div>${bar(g.voted, g.registered)}</div>`).join("")}</div>`;
export const state = (e) => (e.voting ? '<span class="pill open">Voting open</span>' : `<span class="pill">${e.status === "draft" ? (e.noms_open ? "Nominations open" : "Being set up") : e.status === "published" ? "Results published" : "Voting closed"}</span>`);

// The elected candidates for one post. `.tie` is true when the last seat is tied, and then nobody level at the cut-off is included.
// A post with no more candidates than seats is unopposed: its candidates are elected whatever the votes.
// Results exist only once they are published, so "unopposed" never shows before the announcement.
export const unopposed = (p) => p.candidates.length > 0 && p.candidates.length <= p.seats;
export function winners(p) {
  if (unopposed(p)) { const w = [...p.candidates]; w.tie = false; w.cut = 0; w.unopposed = true; return w; }
  const all = p.candidates.map((c) => c.votes), cut = [...all].sort((a, b) => b - a)[p.seats - 1] || 0, tie = cut > 0 && all.filter((v) => v >= cut).length > p.seats;
  const w = p.candidates.filter((c) => c.votes > 0 && (c.votes > cut || (c.votes === cut && !tie))).sort((a, b) => b.votes - a.votes); w.tie = tie; w.cut = cut; return w;
}
// Winners first, with a large photo. With paper ballots still to add, nobody is called elected here.
export function resultCards(results, paper = 0) {
  return results.map((p) => {
    const w = winners(p), { tie, cut } = w, won = (c) => w.includes(c), total = sum(p.candidates, "votes") + p.abstain, f = (c, big) => face(c.name, c.nom, c.pic, big);
    const list = [...p.candidates].sort((a, b) => b.votes - a.votes), votes = (c) => `<span data-n="${c.votes}">${c.votes}</span> vote${c.votes === 1 ? "" : "s"}, ${pct(c.votes, total)}%`;
    return `<article class="card result"><h3>${esc(p.title)}</h3>${p.seats > 1 ? `<p class="note">${p.seats} seats</p>` : ""}
    ${list.filter((c) => won(c)).map((c) => `<div class="winner">${f(c, true)}<div><span class="won">${w.unopposed ? "Elected unopposed" : paper ? "Most online votes" : "Elected"}</span><b>${esc(c.name)}</b><small>${esc(c.detail || "")}</small><span class="count">${votes(c)}</span></div></div>`).join("")}
    ${tie ? '<p class="tied">This is a tie. The Electoral Commission must settle it under the constitution.</p>' : ""}${total || w.unopposed ? "" : '<p class="note">No votes were cast for this post.</p>'}${w.unopposed ? `<p class="note">${p.candidates.length > 1 ? "These candidates were" : "This candidate was"} the only one nominated for ${p.seats > 1 ? "these seats" : "this post"}.</p>` : ""}
    ${list.filter((c) => !won(c)).map((c) => `<div class="other">${f(c)}<div class="res"><div><span>${esc(c.name)}${tie && c.votes === cut ? ' <b class="no">Tied</b>' : ""}</span><span class="count">${votes(c)}</span></div>${bar(c.votes, total)}</div></div>`).join("")}
    <p class="note">Abstained: ${p.abstain}</p></article>`;
  }).join("");
}

// A candidate's photo, or their initials when there is none.
export const picUrl = (id, v) => `/api?r=photo&n=${id}&v=${encodeURIComponent(v)}`;
export const face = (name, id, pic, big) => pic ? `<img class="face${big ? " big" : ""}" src="${esc(picUrl(id, pic))}" alt="Photo of ${esc(name)}" loading="lazy">` : `<span class="av" aria-hidden="true">${esc(name.split(/[ ,]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2))}</span>`;

// The strongest colour in a union's logo, darkened until white text on it is easy to read. Null if the logo has none.
export async function logoColour(src) {
  try {
    const i = new Image(); i.src = src; await i.decode(); const c = document.createElement("canvas"); c.width = c.height = 40; const x = c.getContext("2d"); x.drawImage(i, 0, 0, 40, 40);
    const d = x.getImageData(0, 0, 40, 40).data, b = {};
    for (let k = 0; k < d.length; k += 4) { const [r, g, l, a] = d.slice(k, k + 4), hi = Math.max(r, g, l), lo = Math.min(r, g, l); if (a < 200 || hi < 50 || hi - lo < 60) continue; const key = [r, g, l].map((v) => v >> 5).join(), t = (b[key] ||= [0, 0, 0, 0]); t[0]++; t[1] += r; t[2] += g; t[3] += l; }
    const top = Object.values(b).sort((p, q) => q[0] - p[0])[0]; if (!top || top[0] < 40) return null;
    let rgb = top.slice(1).map((v) => v / top[0]); const lum = (v) => v.map((n) => { n /= 255; return n <= .03928 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }).reduce((s2, n, k) => s2 + n * [.2126, .7152, .0722][k], 0);
    while (1.05 / (lum(rgb) + .05) < 7) rgb = rgb.map((v) => v * .92); return `rgb(${rgb.map(Math.round).join(",")})`;
  } catch { return null; }
}
