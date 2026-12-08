// "Try it yourself" on the front page: a small phone where a visitor signs in, picks a candidate and drags the ballot into the box.
// Nothing here talks to the server. The candidates are made up.
import { calm } from "./motion.js";
const CAP = [
  ["Sign in", "Tap the box to type a student number, then ask for a code."], ["Open the email", "A code arrives. Tap the message to fill it in."], ["Make your choice", "Tap the candidate you want, then cast your vote."],
  ["Drop it in the box", "Drag the ballot paper down to the slot."], ["Your vote is in", "The receipt shows your ballot was recorded, but never who it was for."],
];
const PEOPLE = [["Candidate A", "#B8262C"], ["Candidate B", "#3E9B3A"], ["Candidate C", "#2C6BB5"]];
const head = (c) => `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="${c}"/><circle cx="20" cy="15" r="7" fill="#fff"/><path d="M7 37a13 13 0 0126 0z" fill="#fff"/></svg>`;

export const tryHTML = () => `<section class="ty" id="ty" data-s="0" aria-label="Try voting. This is only a demonstration.">
  <div class="ty-glow" aria-hidden="true"></div><ol class="ty-prog" aria-hidden="true"><li>Sign in</li><li>Code</li><li>Choose</li><li>Cast</li></ol>
  <div class="ty-world">
    <div class="ty-phone"><div class="ty-strip">
      <div class="ty-scr"><img src="/logo.svg" alt=""><b>Sign in to vote</b><button type="button" class="ty-field" data-go="type" aria-label="Type a student number"><span></span></button><button type="button" class="ty-btn" data-go="ask" disabled>Get my code</button></div>
      <div class="ty-scr"><img src="/logo.svg" alt=""><b>Enter your code</b><div class="ty-code">${"<i></i>".repeat(6)}</div><small>Sent to your email</small></div>
      <div class="ty-scr"><b>President</b>${PEOPLE.map(([n, c], i) => `<button type="button" class="ty-cand" data-c="${i}" aria-pressed="false">${head(c)}<span>${n}</span><em></em></button>`).join("")}<button type="button" class="ty-btn go" data-go="cast" disabled>Cast my vote</button></div>
    </div><button type="button" class="ty-mail" data-go="mail"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM3 7l9 7 9-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span><b>NACOSU eBallot</b>Your code is 391739</span></button></div>
    <div class="ty-rec" aria-hidden="true"><small>Your receipt</small><b>K7Q2-M9XA-4HTB</b></div>
    <div class="ty-clip"></div>
    <div class="ty-box" aria-hidden="true"><div class="ty-slot"></div><div class="ty-front"><svg viewBox="0 0 60 60"><path d="M14 31l11 11 21-24" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" pathLength="100"/></svg></div></div>
    <button type="button" class="ty-paper" data-go="drop" aria-label="Drop the ballot in the box"><u></u><u></u><u></u><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="#B5620F" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <span class="ty-hand" aria-hidden="true"></span>
  </div>
  <div class="ty-cap" aria-live="polite"><b></b><p></p></div>
  <div class="ty-ctl"><button type="button" data-go="watch">Show me</button><button type="button" data-go="again">Start again</button></div>
  <p class="ty-note">Demonstration only. No vote is recorded.</p></section>`;

export function startTry() {
  const el = document.getElementById("ty"); if (!el) return;
  const $ = (s) => el.querySelector(s), all = (s) => [...el.querySelectorAll(s)], paper = $(".ty-paper"), hand = $(".ty-hand"), world = $(".ty-world");
  let step, busy, run = 0, auto = false, still = calm(), hint;
  // A phone set to "remove animations" gets a still version, with a button for anyone who wants the movement here.
  if (still) { el.classList.add("still"); const b = document.createElement("button"); b.type = "button"; b.dataset.go = "motion"; b.textContent = "Turn on movement"; $(".ty-ctl").append(b); }
  const wait = (ms) => new Promise((r) => setTimeout(r, still ? Math.min(ms, 60) : ms)), alive = (n) => n === run && el.isConnected;
  const move = (node, frames, ms, easing = "cubic-bezier(.2,.8,.2,1)", more = {}) => node.animate(frames, { duration: still ? 1 : ms, easing, fill: "forwards", ...more }).finished.catch(() => {});
  const TARGET = () => [step === 0 ? ($("[data-go=ask]").disabled ? ".ty-field" : "[data-go=ask]") : step === 1 ? ".ty-mail" : step === 2 ? ($("[data-go=cast]").disabled ? ".ty-cand" : "[data-go=cast]") : step === 3 ? ".ty-paper" : null][0];
  const nudge = () => { clearTimeout(hint); hand.className = "ty-hand"; if (auto || step > 3) return; hint = setTimeout(() => point(), 1500); }; // a finger shows where to tap
  const point = () => { const t = TARGET() && $(TARGET()); if (!t || busy || !el.isConnected) return; const a = t.getBoundingClientRect(), b = world.getBoundingClientRect(); hand.style.left = a.left - b.left + a.width * (step === 3 ? .5 : .78) + "px"; hand.style.top = a.top - b.top + a.height * .6 + "px"; hand.className = "ty-hand on" + (step === 3 ? " drag" : ""); };
  const set = (k) => { step = k; el.dataset.s = k; $(".ty-cap b").textContent = CAP[k][0]; $(".ty-cap p").textContent = CAP[k][1]; all(".ty-prog li").forEach((l, i) => { l.className = i < k ? "done" : i === k ? "now" : ""; }); all(".ty-scr").forEach((s, i) => { s.inert = i !== k; }); $(".ty-mail").tabIndex = k === 1 ? 0 : -1; paper.hidden = k !== 3; $("[data-go=again]").textContent = k === 4 ? "Vote again" : "Start again"; nudge(); };
  const reset = () => { run++; busy = false; auto = false; el.getAnimations({ subtree: true }).forEach((a) => { if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) a.cancel(); }); all(".ty-bit").forEach((b) => b.remove()); $(".ty-clip").replaceChildren(); $(".ty-field span").textContent = ""; $("[data-go=ask]").disabled = $("[data-go=cast]").disabled = true; all(".ty-code i").forEach((i) => { i.textContent = ""; i.className = ""; }); all(".ty-cand").forEach((c) => c.setAttribute("aria-pressed", "false")); paper.style.transform = ""; el.classList.remove("near", "full"); $("[data-go=watch]").textContent = "Show me"; set(0); };
  const act = {
    async type() { const n = run, f = $(".ty-field span"); if (f.textContent) return; for (const d of "2026042") { if (!alive(n)) return; f.textContent += d; await wait(95); } $("[data-go=ask]").disabled = false; },
    async ask() { if ($("[data-go=ask]").disabled) return; set(1); },
    async mail() { const n = run, from = $(".ty-mail").getBoundingClientRect(), box = all(".ty-code i"); if (step !== 1) return; el.classList.add("read");
      for (const [i, d] of [..."391739"].entries()) { if (!alive(n)) return; const r = box[i].getBoundingClientRect(); box[i].textContent = d; box[i].className = "in"; move(box[i], [{ transform: `translate(${from.left + from.width * .7 - r.left}px,${from.top + 10 - r.top}px) scale(.5)`, opacity: .2 }, { transform: "none", opacity: 1 }], 420, "cubic-bezier(.3,1.3,.5,1)"); await wait(110); }
      await wait(650); el.classList.remove("read"); if (alive(n)) set(2); },
    async cast() { if ($("[data-go=cast]").disabled) return; set(3); await move(paper, [{ transform: "translateY(40px) scale(.3)", opacity: 0 }, { transform: "none", opacity: 1 }], 600, "cubic-bezier(.3,1.5,.5,1)", { fill: "none" }); },
    async drop() { const n = run; if (step !== 3) return; el.classList.remove("near"); hand.className = "ty-hand"; const c = $(".ty-clip"), a = paper.getBoundingClientRect(), b = c.getBoundingClientRect(), dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.bottom - 14 - a.bottom, now = paper.style.transform || "none", m = new DOMMatrix(getComputedStyle(paper).transform);
      await move(paper, [{ transform: now }, { transform: `translate(${m.e + dx}px,${m.f + dy}px)` }], 380); if (!alive(n)) return;
      const g = document.createElement("div"); g.className = "ty-paper in"; g.innerHTML = paper.innerHTML; c.append(g); paper.hidden = true; await move(g, [{ transform: "none" }, { transform: "translateY(150px)" }], 520, "cubic-bezier(.5,0,.8,.6)"); if (!alive(n)) return;
      el.classList.add("full"); move($(".ty-box"), [{ transform: "none" }, { transform: "scale(1.07,.9)" }, { transform: "scale(.97,1.05)" }, { transform: "none" }], 460, "ease-out", { fill: "none" }); if (navigator.vibrate && !still && navigator.userActivation?.hasBeenActive) navigator.vibrate(25); if (!still) burst(); set(4); },
  };
  const burst = () => { for (let k = 0; k < 42; k++) { const b = document.createElement("span"), a = -Math.PI * Math.random(), d = 90 + Math.random() * 190, x = Math.cos(a) * d, y = Math.sin(a) * d; b.className = "ty-bit"; b.style.background = ["#B8262C", "#3E9B3A", "#E58A2B", "#fff"][k % 4]; world.append(b); b.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${Math.random() * 400}deg)`, opacity: 1, offset: .45, easing: "ease-in" }, { transform: `translate(${x * 1.25}px,${y + 240}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }], { duration: 1500 + Math.random() * 700, easing: "cubic-bezier(.1,.8,.4,1)" }).finished.then(() => b.remove(), () => {}); } };
  const doit = async (k) => { if (busy) return; busy = true; clearTimeout(hint); hand.className = "ty-hand"; const n = run; await act[k](); if (n === run) { busy = false; nudge(); } };
  const choose = (i) => { all(".ty-cand").forEach((c, k) => c.setAttribute("aria-pressed", String(k === i))); $("[data-go=cast]").disabled = false; nudge(); };
  // "Show me" plays the whole thing, with the finger doing the tapping.
  const watch = async () => {
    reset(); auto = true; const n = run; $("[data-go=watch]").textContent = "Stop"; const tap = async (fn) => { await wait(650); if (!alive(n)) return false; point(); await wait(900); if (!alive(n)) return false; hand.className = "ty-hand tap"; await wait(160); if (!alive(n)) return false; await fn(); return alive(n); };
    const go = (k) => () => doit(k); if (await tap(go("type")) && await tap(go("ask")) && await tap(go("mail")) && await tap(async () => choose(1)) && await tap(go("cast")) && await tap(go("drop"))) { auto = false; $("[data-go=watch]").textContent = "Show me"; }
  };
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b || !el.contains(b)) return; const k = b.dataset.go;
    if (k === "again") return reset(); if (k === "motion") { still = false; el.classList.remove("still"); b.remove(); return watch(); } if (k === "watch") return auto ? reset() : watch();
    if (auto) { reset(); return; } if (b.dataset.c) return choose(+b.dataset.c); if (k === "drop" && ev.detail !== 0) return; if (k) doit(k); // a mouse or finger drops the paper below; the keyboard does it here
  });
  // Dragging the ballot. A simple tap drops it too.
  let at = null; const over = () => { const a = paper.getBoundingClientRect(), b = $(".ty-slot").getBoundingClientRect(); return Math.abs(a.left + a.width / 2 - b.left - b.width / 2) < 95 && a.bottom > b.top - 70; };
  paper.addEventListener("pointerdown", (ev) => { if (busy || auto) return; at = [ev.clientX, ev.clientY, 0]; paper.setPointerCapture(ev.pointerId); clearTimeout(hint); hand.className = "ty-hand"; el.classList.add("held"); });
  paper.addEventListener("pointermove", (ev) => { if (!at) return; const x = ev.clientX - at[0], y = ev.clientY - at[1]; at[2] = Math.max(at[2], Math.hypot(x, y)); paper.style.transform = `translate(${x}px,${y}px) rotate(${Math.max(-14, Math.min(14, x / 7))}deg)`; el.classList.toggle("near", over()); });
  const up = async (ev) => { if (!at) return; const far = at[2]; at = null; el.classList.remove("held"); if (ev.type === "pointerup" && (far < 8 || over())) return doit("drop"); el.classList.remove("near"); const t = paper.style.transform; paper.style.transform = ""; move(paper, [{ transform: t }, { transform: "none" }], 500, "cubic-bezier(.3,1.6,.5,1)", { fill: "none" }); nudge(); };
  paper.addEventListener("pointerup", up); paper.addEventListener("pointercancel", up);
  // The light follows a finger or mouse.
  el.addEventListener("pointermove", (ev) => { if (still) return; const r = el.getBoundingClientRect(); $(".ty-glow").style.transform = `translate(${ev.clientX - r.left}px,${ev.clientY - r.top}px)`; });
  reset();
  // Start by itself the first time it comes into view.
  if (!still && "IntersectionObserver" in window) { const o = new IntersectionObserver((e) => { if (!e[0].isIntersecting) return; o.disconnect(); if (step === 0 && !busy && !$(".ty-field span").textContent) watch(); }, { threshold: .7 }); o.observe(el); }
}
