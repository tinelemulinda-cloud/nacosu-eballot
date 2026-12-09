import { playDrop, calm } from "./motion.js";
import { tryHTML, startTry } from "./try.js";
import { app, $, esc, when, pct, sum, api, show, on, ERR, CLOCK, countdown, turnoutRing, turnoutCard, state, resultCards, face, logoColour } from "./ui.js";
import { HEIS, PROVINCES, DISTRICTS, NAT_TITLES, councilPosts, ACC_CATS, ID_TYPES, DECLS, CN_DECLS, PAY, CHECKOUT, level } from "./data.js";
import * as adm from "./admin.js";
import * as lang from "./lang.js";
// The fonts come from Google. They are added here, not in the page, so a slow connection to Google never keeps the site blank.
document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Space+Grotesk:wght@700&family=Inter:wght@400;600&display=swap" }));
const pdf = () => import("./pdf.js");
const tile = (href, title, text, badge) => `<a class="tile" href="${href}"><b>${title}${badge ? ` <span class="pill">${badge}</span>` : ""}</b><small>${text}</small></a>`;
const etile = (e) => `<a class="tile" href="#/e/${esc(e.slug)}">${state(e)}${e.is_test ? ' <span class="pill">Practice</span>' : ""}<b>${esc(e.title)}</b><small>${esc(e.institution)}${e.voting ? `<br>Closes ${when(e.closes_at)}` : ""}</small></a>`;

/* ---------- Front pages ---------- */
async function home() {
  const list = await api("elections"), now = list.filter((e) => e.voting || e.noms_open).slice(0, 6), posts = councilPosts().length;
  show(`<section class="hero2" aria-label="NACOSU eBallot"><div class="glow"></div><div class="shade"></div>${Array.from({ length: 10 }, () => '<span class="fly"></span>').join("")}
  <span class="mkwrap"><svg class="mk" aria-hidden="true" width="150" height="150" viewBox="0 0 200 200"><circle class="ring" cx="100" cy="155" r="40" fill="none" stroke="#3E9B3A" stroke-width="3"/><circle class="head h1" cx="60" cy="40" r="12" fill="#D9383F"/><circle class="head h2" cx="100" cy="27" r="14" fill="#4FB24A"/><circle class="head h3" cx="140" cy="40" r="12" fill="#F0993A"/><path class="body b1" d="M50 104 V74 a10 10 0 0 1 20 0" fill="none" stroke="#D9383F" stroke-width="13" stroke-linecap="round"/><path class="body b2" d="M86 104 V68 a14 14 0 0 1 28 0 V104" fill="none" stroke="#4FB24A" stroke-width="13" stroke-linecap="round"/><path class="body b3" d="M130 74 a10 10 0 0 1 20 0 V104" fill="none" stroke="#F0993A" stroke-width="13" stroke-linecap="round"/><rect class="slot" x="34" y="104" width="132" height="12" rx="6" fill="#F7F7F4"/><rect class="box" x="26" y="122" width="148" height="66" rx="14" fill="#3E9B3A"/><path class="tick" d="M74 155 L93 172 L128 137" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
  <h1 class="big t-in">NACOSU <span class="nb"><span>e</span>Ballot</span></h1><p class="t-in">Every student vote, <span class="rot" id="rot"><i>counted.</i></span></p>
  <div class="statsrow t-in"><div><b data-n="${HEIS.length}">${HEIS.length}</b><small>institutions</small></div><div><b data-n="10">10</b><small>provinces</small></div><div><b data-n="116">116</b><small>districts</small></div><div><b data-n="${posts}">${posts}</b><small>council posts</small></div></div></section>
  <a class="tile anim" href="#/unis"><span class="ic o"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#B5620F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18"/></svg></span><span><b>University &amp; college elections</b><small>Nominations, accreditation, voting and results</small></span><span class="arr" aria-hidden="true">›</span></a>
  <a class="tile anim" href="#/council"><span class="ic g"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#2E7D2B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="3"/><circle cx="5" cy="10" r="2"/><circle cx="19" cy="10" r="2"/><path d="M7 21v-3a5 5 0 0110 0v3M2 19v-1a3 3 0 014-3M22 19v-1a3 3 0 00-4-3"/></svg></span><span><b>NACOSU council elections</b><small>National, provincial and district posts</small></span><span class="arr" aria-hidden="true">›</span></a>
  ${now.length ? `<h2>Happening now</h2>${now.map(etile).join("")}` : ""}<div id="inst"></div><h2>Try it yourself</h2>${tryHTML()}`);
  const F = [[6, 14, 0, "#B8262C", -20], [18, 11, 3, "#3E9B3A", 25], [30, 16, 6, "#E58A2B", -35], [44, 12, 1.5, "#3E9B3A", 15], [58, 15, 4.5, "#B8262C", 30], [70, 13, 2, "#E58A2B", -15], [82, 17, 7, "#3E9B3A", 40], [92, 12, 5, "#B8262C", -25], [12, 18, 9, "#E58A2B", 20], [64, 19, 10, "#3E9B3A", -30]];
  app.querySelectorAll(".fly").forEach((f, i) => { const [l, d, w, c, r] = F[i]; f.style.left = l + "%"; f.style.animationDuration = d + "s"; f.style.animationDelay = w + "s"; f.style.setProperty("--c", c); f.style.setProperty("--r", r + "deg"); });
  startTry(); installCard();
  if (!calm()) { const W = ["counted.", "secret.", "yours."], r = $("#rot"); let i = 0; const t = setInterval(() => { if (!r.isConnected) return clearInterval(t); i = (i + 1) % 3; const x = document.createElement("i"); x.textContent = W[i]; r.replaceChildren(x); }, 2400); }
}
// Puts eBallot on the home screen. Android asks by itself; on an iPhone the person does it from the Share menu.
let ask = null; addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); ask = ev; installCard(); }); addEventListener("appinstalled", () => { ask = null; installCard(); });
function installCard() {
  const el = document.getElementById("inst"); if (!el) return; const inApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent); el.replaceChildren(); if (inApp || (!ask && !ios)) return;
  el.innerHTML = `<div class="card inst"><img src="/icon-192.png" alt="" width="56" height="56"><span><b>Put eBallot on your phone</b><small>${ask ? "It opens like an app. No app store needed." : "Tap the Share button, then Add to Home Screen."}</small></span>${ask ? '<button class="sm" id="insb">Add</button>' : ""}</div>`;
  const b = el.querySelector("#insb"); if (b) b.addEventListener("click", async () => { const a = ask; ask = null; await a.prompt(); installCard(); });
}
async function unis() {
  const list = (await api("elections")).filter((e) => e.kind !== "council"), others = [...new Set(list.map((e) => e.institution))].filter((n) => !HEIS.some((h) => h.n === n)).map((n) => ({ n, p: "", t: "Institution" }));
  const row = (h) => { const k = list.filter((e) => e.institution === h.n), live = k.find((e) => e.voting || e.noms_open); return `<a class="tile" href="#/u/${encodeURIComponent(h.n)}">${live ? state(live) : ""}<b>${esc(h.n)}</b><small>${h.t}${h.p ? `, ${h.p} Province` : ""}${k.length ? `. ${k.length} election${k.length > 1 ? "s" : ""}` : ""}</small></a>`; };
  const all = [...others, ...HEIS].sort((a, b) => list.some((e) => e.institution === b.n) - list.some((e) => e.institution === a.n));
  show(`<h1>Choose your institution</h1><label for="uq">Search by name or province</label><input id="uq" autocomplete="off" placeholder="e.g. Levy, Copperbelt, Southern"><br><br><div id="ul"></div>`);
  const draw = (s) => { $("#ul").innerHTML = all.filter((h) => (h.n + " " + h.p).toLowerCase().includes(s)).map(row).join("") || '<div class="card">No match. Ask your students\' union.</div>'; };
  draw(""); $("#uq").addEventListener("input", (ev) => draw(ev.target.value.trim().toLowerCase()));
}
async function uni(name) {
  const list = (await api("elections")).filter((e) => e.kind !== "council" && e.institution === name);
  show(`<h1>${esc(name)}</h1><p class="sub">Students' union elections</p>${list.map(etile).join("") || '<div class="card">No election has been announced here yet.</div>'}<a class="btn alt" href="#/unis">All institutions</a>`);
}
async function council() {
  const list = (await api("elections")).filter((e) => e.kind === "council");
  show(`<h1>NACOSU council elections</h1><p class="sub">Union executives elect the National Executive (${NAT_TITLES.length} posts), eight posts in each province, and a Coordinator and Vice Coordinator in each district.</p>${list.map(etile).join("") || '<div class="card">No council election has been announced yet.</div>'}<a class="btn alt" href="#/">Home</a>`);
}

/* ---------- One election ---------- */
// Council lists are long, so they are shown for the country or one province at a time.
function areas(el, list, card, cell) {
  const has = ["National", ...PROVINCES.filter((p) => list.some((x) => x.only_group && x.only_group.split(" / ")[0] === p))], short = (x) => ({ ...x, title: level(x) === "national" ? x.title : x.title.replace(/, [^,]+$/, "") });
  el.innerHTML = `<label for="ar">Show</label><select id="ar">${has.map((h) => `<option>${h}</option>`).join("")}</select><div id="arout"></div>`;
  const draw = (a) => {
    const D = a !== "National" && DISTRICTS[a].map((d) => [d, list.filter((x) => x.only_group === `${a} / ${d}`)]).filter((x) => x[1].length);
    el.querySelector("#arout").innerHTML = `<br>${card(list.filter((x) => (a === "National" ? !x.only_group : x.only_group === a)).map(short)) || (a === "National" ? '<div class="card">No national posts.</div>' : "")}` + (D && D.length ? `<div class="card flush"><table class="ctab"><tr><th>District</th><th>Coordinator</th><th>Vice Coordinator</th></tr>${D.map(([d, x]) => `<tr><td><b>${esc(d)}</b></td><td>${cell(x.find((p) => !p.title.startsWith("Vice")))}</td><td>${cell(x.find((p) => p.title.startsWith("Vice")))}</td></tr>`).join("")}</table></div>` : "");
    el.querySelectorAll("[data-w]").forEach((i) => { i.style.width = i.dataset.w + "%"; });
  };
  el.querySelector("#ar").addEventListener("change", (ev) => draw(ev.target.value)); draw(has[0]);
}
const candCards = (l) => l.map((p) => `<div class="card"><h3>${esc(p.title)}</h3>${p.only_group && !p.only_group.includes("/") ? `<p class="note">Only ${esc(p.only_group)} votes for this post.</p>` : ""}${p.candidates.map((c) => c.nom ? `<a class="who" href="${location.hash.split("/").slice(0, 3).join("/")}/c/${c.nom}">${face(c.name, c.nom, c.pic)}<span><b>${esc(c.name)}</b><small>${esc(c.detail)}</small></span><i aria-hidden="true">›</i></a>` : `<div class="who">${face(c.name, c.nom, c.pic)}<span><b>${esc(c.name)}</b><small>${esc(c.detail)}</small></span></div>`).join("")}</div>`).join("");
const ICON = {
  hand: '<path d="M4 20h16M7 20V9l5-5 5 5v11M10 20v-5h4v5"/>', pen: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0112 0v1M16 5a3 3 0 010 6M18 14a6 6 0 013 5v1"/>',
  badge: '<rect x="5" y="4" width="14" height="17" rx="2"/><circle cx="12" cy="11" r="2.2"/><path d="M8.5 17a3.6 3.6 0 017 0M10 4V2h4v2"/>', scan: '<path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M8.5 12l2.5 2.5 4.5-5"/>',
  find: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>', phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M10 14h.01M12 14h.01M14 14h.01M10 17h.01M12 17h.01M14 17h.01M9.5 6h5v4h-5z"/>', slip: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', file: '<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>',
};
const mini = (href, icon, title, text) => `<a class="tile mini" href="${href}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg><b>${title}</b><small>${text}</small></a>`;
// Nominations, voting, results: where the election is now.
const stages = (e) => { const at = e.status === "draft" ? 0 : e.status === "open" && e.voting ? 1 : 2; return `<ol class="stages">${["Nominations", "Voting", "Results"].map((t, i) => `<li class="${i < at || (i === 2 && e.results) ? "done" : i === at ? "now" : ""}" ${i === at ? 'aria-current="step"' : ""}>${t}</li>`).join("")}</ol>`; };
async function election(slug) {
  const e = await api("election", null, { e: slug }), base = "#/e/" + esc(slug), reg = sum(e.turnout, "registered"), voted = sum(e.turnout, "voted"), draft = e.status === "draft", co = e.kind === "council", over = e.status === "closed" || e.status === "published" || (e.status === "open" && !e.voting);
  const main = e.voting ? ["/vote", "Vote now"] : e.noms_open ? ["/me", "File a nomination"] : draft ? ["/noms", "See nominated candidates"] : null, says = e.voting ? "" : e.noms_open ? "Nominations are open." : draft ? "Nominations are closed. Voting has not opened yet." : e.results ? "Results are out." : "Voting has closed. Results appear here once the Electoral Commission publishes them.";
  const colour = e.logo ? await logoColour(e.logo) : null;
  // The published counts hold names only. Photos come from the ballot, which lists posts and candidates in the same order.
  if (e.results) e.results.forEach((p) => { const b = e.ballot.find((x) => x.title === p.title && (x.only_group || "") === (p.only_group || "")); p.candidates.forEach((c, i) => { const x = b && b.candidates[i]; if (x && x.name === c.name) { c.nom = x.nom; c.pic = x.pic; } }); });
  show(`<section class="banner">${e.logo ? `<img src="${esc(e.logo)}" alt="" width="72" height="72">` : '<img src="/logo.svg" alt="" width="72" height="72">'}<h1>${esc(e.title)}</h1><p>${esc(e.institution)}</p>${stages(e)}
  ${e.voting ? CLOCK : `<p class="says">${says}</p>`}${main ? `<a class="btn votenow" href="${base + main[0]}">${main[1]}</a>` : ""}<p class="by">${draft ? `Voting is planned to close ${when(e.closes_at)}` : `${e.voting ? "Voting closes" : "Voting closed"} ${when(e.ended_at || e.closes_at)}`}</p></section>
  ${e.results ? `<h2>Results</h2>${e.paper ? `<div class="box">Paper ballots issued: ${e.paper}. They are counted by hand and are not included here, so these are online votes only.</div>` : ""}<div id="res">${co ? "" : resultCards(e.results, e.paper)}</div>${!co && e.empty.length ? `<div class="box">No nominee: ${esc(e.empty.join(", "))}. A new election must be held.</div>` : ""}<div class="row"><div><button id="dpost" class="go">Share results as a picture</button>${ERR}</div><div><button id="dpdf">Download the declaration (PDF)</button>${ERR}</div></div><div id="posts"></div><details class="card"><summary>Results fingerprint</summary><p class="mono">${esc(e.fingerprint)}</p><p class="note">Made from the final counts and every receipt. A changed count gives a different fingerprint.</p></details>` : ""}
  ${over ? "" : `<h2>Nominations</h2><div class="grid">${e.noms_open ? mini(base + "/support", "pen", co ? "Endorse a candidate" : "Support a candidate", "Sign with their code") : ""}${main && main[0] === "/noms" ? "" : mini(base + "/noms", "people", "Candidates", "Who is nominated, and petitions")}${draft && !e.noms_open ? mini(base + "/me", "file", "My nomination", "Receipt and certificate") : ""}</div>`}
  <h2>Voting</h2><div class="grid">${over ? "" : mini(base + "/register", "find", "Am I registered?", "Check the register") + mini(base + "/ussd", "phone", "Vote by USSD", "Any phone, no data")}${draft ? "" : mini(base + "/board", "slip", "Receipt board", "Check your vote was recorded")}</div>
  <h2>Accreditation</h2><div class="grid">${over ? "" : mini(base + "/accredit", "badge", "Get accredited", "Agents, monitors and media")}${mini(base + "/acc", "scan", "Check an ID", "Is it genuine and valid?")}</div>
  ${draft ? "" : `<h2>Turnout</h2>${turnoutRing(voted, reg)}${turnoutCard(e.turnout)}`}
  ${e.ballot.length && !e.results ? `<h2>Candidates</h2><div id="cands">${co ? "" : candCards(e.ballot)}</div>` : ""}`, e.is_test);
  if (colour) $(".banner").style.setProperty("--u", colour);
  if (e.voting) countdown("clock", e.closes_at);
  if (co && e.results) { const { elected } = await pdf(); areas($("#res"), e.results, (l) => resultCards(l, e.paper), (p) => esc(elected(p))); }
  if (co && $("#cands")) areas($("#cands"), e.ballot, candCards, (p) => (p ? esc(p.candidates.map((c) => c.name).join(", ")) : "No nominee"));
  on("#dpdf", async () => (await pdf()).results(e));
  on("#dpost", async () => { const a = $("#ar") ? $("#ar").value : ""; await (await import("./poster.js")).results(e, a ? e.results.filter((p) => (a === "National" ? !p.only_group : (p.only_group || "").split(" / ")[0] === a)) : e.results, a, colour, $("#posts")); });
  if ($("#ar") && $("#posts")) $("#ar").addEventListener("change", () => $("#posts").replaceChildren());
}
async function noms(slug) {
  const d = await api("noms", null, { e: slug }), L = { submitted: "Awaiting decision", approved: "Duly nominated", rejected: "Rejected" };
  show(`<h1>Nominated candidates</h1><p class="sub">${esc(d.title)}, ${esc(d.institution)}. Any registered voter can petition within ${d.days} days of approval.</p>${d.list.length ? "" : '<div class="card">No nominations have been submitted yet.</div>'}
  ${d.list.map((n) => `<div class="card"><span class="pill ${n.status === "approved" ? "open" : ""}">${L[n.status]}</span><div class="who">${face(n.name, n.id, n.status === "rejected" ? null : n.pic, true)}<span><b>${esc(n.name)}</b><small>${esc(n.title)}. ${esc(n.union_name || n.group_name)}${n.year ? `, year ${n.year}` : ""}</small></span></div>${n.manifesto ? `<p>“${esc(n.manifesto)}”</p>` : ""}${n.petitions ? `<p class="note">Petitions filed: ${n.petitions}</p>` : ""}${n.status === "rejected" ? "" : `<a class="btn alt" href="#/e/${esc(slug)}/c/${n.id}">View profile</a>`}${n.can_petition && d.draft ? `<a class="btn alt" href="#/e/${esc(slug)}/petition/${n.id}">Petition</a>` : ""}</div>`).join("")}<a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, d.is_test);
}

/* ---------- Candidate profile ---------- */
async function share(title, url, btn) {
  if (navigator.share) { try { await navigator.share({ title, url }); } catch (x) { if (x.name !== "AbortError") throw new Error("Sharing did not work. Copy the address instead."); } return; }
  await navigator.clipboard.writeText(url); btn.textContent = "Link copied";
}
async function profile(slug, id) {
  const c = await api("cand", null, { n: id }), e = c.election; if (e.slug !== slug) throw new Error("This candidate's page is not available.");
  const colour = e.logo ? await logoColour(e.logo) : null;
  show(`<section class="banner prof">${face(c.name, c.id, c.pic, true)}<h1>${esc(c.name)}</h1><p>${c.status === "approved" ? "Candidate for" : "Nominated for"} <b>${esc(c.title)}</b></p><p class="by">${esc([c.union_name || c.group_name, c.year ? "year " + c.year : ""].filter(Boolean).join(", "))}</p></section>
  ${c.status === "approved" ? "" : '<div class="box">The Electoral Commission has not decided on this nomination yet.</div>'}${c.manifesto ? `<blockquote>${esc(c.manifesto)}</blockquote>` : ""}${c.about ? `<div class="card"><h3>Message to voters</h3><p class="pre">${esc(c.about)}</p></div>` : ""}
  ${e.voting ? `<a class="btn go" href="#/e/${esc(slug)}/vote">Go to voting</a>` : ""}<div><button class="alt" id="sh">Share this profile</button>${ERR}</div><a class="btn alt" href="#/e/${esc(slug)}/noms">All candidates</a><p class="note">Written by the candidate. ${esc(e.title)}, ${esc(e.institution)}.</p>`, e.is_test);
  if (colour) $(".banner").style.setProperty("--u", colour);
  on("#sh", (b) => share(`${c.name} for ${c.title}`, `${location.origin}/#/e/${slug}/c/${id}`, b));
}
/* ---------- Nominations: number, name and a PIN the student chooses ---------- */
async function signedIn(slug, title, then) {
  let d; try { d = await api("mine"); } catch (x) { if (x.status !== 401) throw x; }
  if (d && d.election.slug === slug) return then(d);
  const e = await api("election", null, { e: slug });
  show(`<h1>${title}</h1><p class="sub">${esc(e.title)}, ${esc(e.institution)}</p><form class="card" id="f"><label for="sn">Student number</label><input id="sn" name="student_no" autocomplete="off" required><label for="fn">Full name</label><input id="fn" name="name" autocomplete="name" required><label for="pn">Nomination PIN</label><input id="pn" name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" required><p class="note"><b>First time?</b> Choose any 4 to 8 digits and remember them. Use the same PIN each time you come back.</p><button>Continue</button>${ERR}</form><p class="note">Use only your own details. The Electoral Commission checks candidates and supporters.</p><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, e.is_test);
  on("#f", async (f) => { await api("enter", { e: slug, ...f }); then(await api("mine")); });
}
/* ---------- USSD voting PIN: needs a code, because it can be used to vote ---------- */
async function codeIn(slug, title, then) {
  let d; try { d = await api("mine"); } catch (x) { if (x.status !== 401) throw x; }
  if (d && d.me.strong && d.election.slug === slug) return then(d);
  const e = await api("election", null, { e: slug }), back = `<a class="btn alt" href="#/e/${esc(slug)}">Back</a>`;
  show(`<h1>${title}</h1><p class="sub">Sign in first. ${e.is_test ? "In a practice election your code appears on the next screen." : "We will email you a code."}</p><form class="card" id="f"><label for="sn">Student number</label><input id="sn" name="student_no" autocomplete="off" required><button>Get my code</button>${ERR}</form>${back}`, e.is_test);
  on("#f", async ({ student_no }) => {
    const c = await api("code", { e: slug, student_no, purpose: "sign" });
    show(`<h1>Enter your code</h1><p class="sub">${c.sent_to ? `Sent to ${esc(c.sent_to)}. Check your spam folder too.` : "Practice code, shown here instead of by email."}</p>${c.test_code ? `<div class="box">Your practice code<b class="code">${esc(c.test_code)}</b></div>` : ""}<form class="card" id="f"><label for="cd">6-digit code</label><input id="cd" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required><button>Continue</button>${ERR}</form>${back}`, e.is_test);
    on("#f", async ({ code }) => { await api("verify", { e: slug, student_no, code, purpose: "sign" }); then(await api("mine")); });
    $("#cd").addEventListener("input", (ev) => { if (/^\d{6}$/.test(ev.target.value)) $("#f").requestSubmit(); });
  });
}
const outBtn = (slug) => `<button class="alt" id="out">Sign out</button><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`;
const bindOut = (slug) => on("#out", async () => { await api("studentout", {}); location.hash = "#/e/" + slug; });
function mePage(slug, d) {
  const e = d.election, n = d.nom && d.nom.status !== "withdrawn" ? d.nom : null, co = e.kind === "council", again = async () => mePage(slug, await api("mine")), money = (k) => "K" + k.toLocaleString("en-GB");
  const fee = () => {
    if (n.payment) return `<div class="card"><h3>Nomination fee</h3><p class="ok">${money(n.payment.amount)} ${n.payment.practice ? "practice payment recorded" : "paid"}</p><p class="note">Receipt ${esc(n.payment.receipt_no)}, ${when(n.payment.at)}</p><button id="rpdf">Download receipt (PDF)</button>${ERR}</div>`;
    if (!n.due || n.status !== "collecting") return "";
    if (n.claim) return `<div class="card"><h3>Nomination fee: ${money(n.due)}</h3><p>The commission is checking your payment. Reference: <b>${esc(n.claim.reference)}</b></p><p class="note">Your receipt appears here once it is confirmed.</p></div>`;
    const dp = n.deposit;
    if (dp && dp.status === "pending" && dp.provider === "moneywise") return `<div class="card waitpay" id="wp" aria-live="polite"><h3>Finish paying on MoneyWise</h3><p>Pay <b>${money(dp.amount)}</b> by ${esc(dp.method)} on the MoneyWise page. Your receipt appears here as soon as MoneyWise confirms it.</p>${dp.ext_url ? `<a class="btn go" href="${esc(dp.ext_url)}" target="_blank" rel="noopener noreferrer">Open the payment page</a>` : ""}<p class="note">This page updates by itself. Never share your PIN or card details with anyone.</p><button class="alt" id="prs">Start again</button>${ERR}</div>`;
    if (dp && dp.status === "pending") return `<div class="card waitpay" id="wp" aria-live="polite"><h3>Check your phone</h3><div class="ping" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg></div><p>We sent a request for <b>${money(dp.amount)}</b> to the ${esc(dp.method)} number ending ${esc(dp.payer_end)}. Approve it there with your mobile money PIN.</p><p class="note">This page updates by itself. Never type your PIN here. If nothing appears, dial your network's mobile money menu and look for pending approvals.</p></div>`;
    if (dp && dp.status === "review") return `<div class="card"><h3>Nomination fee</h3><p>Your payment arrived, but the commission must check it. ${esc(dp.reason)}</p></div>`;
    const online = e.pay_now && e.pay_provider === "moneywise" ? `<form class="card" id="pn"><h3>Nomination fee: ${money(n.due)}</h3>${dp && dp.status === "failed" ? `<div class="box bad">${esc(dp.reason)}</div>` : ""}<fieldset class="paywith"><legend>Pay with</legend>${CHECKOUT.map((p, i) => `<label class="chk"><input type="radio" name="method" value="${p}" ${i ? "" : "checked"}>${p}</label>`).join("")}</fieldset><label for="ph">Your mobile number</label><input id="ph" name="phone" inputmode="tel" autocomplete="tel" placeholder="0977 123456" required><p class="note">For your MoneyWise receipt. Paying by card works with any number.</p><button class="go">Pay now</button>${ERR}<p class="note">MoneyWise's secure page opens in a new tab. Mobile money (Airtel, MTN, Zamtel) or Visa and Mastercard.</p></form>`
      : e.pay_now ? `<form class="card" id="pn"><h3>Nomination fee: ${money(n.due)}</h3>${dp && dp.status === "failed" ? `<div class="box bad">${esc(dp.reason)}</div>` : ""}${e.is_test ? '<div class="box"><b>Test payment. No real money moves.</b><br>Use a test number:<br>0973 456 789 (Airtel) is approved<br>0973 456 049 (Airtel) has no money<br>0763 456 789 (MTN) is approved</div>' : ""}<label for="ph">Mobile money number</label><input id="ph" name="phone" inputmode="tel" autocomplete="tel" placeholder="0977 123456" required><label for="nw">Network</label><select id="nw" name="method">${PAY.slice(0, 3).map((p) => `<option>${p}</option>`).join("")}</select><button class="go">Pay ${money(n.due)}</button>${ERR}<p class="note">A request appears on that phone. You approve it there with your PIN.</p></form>` : "";
    if (online && e.is_test) return `${online}<details class="card"><summary>Skip the payment step</summary><form id="pay"><p class="note">Records a practice payment without using the payment company.</p><input type="hidden" name="method" value="Airtel Money"><input type="hidden" name="phone" value="0970000000"><button class="alt">Record a practice payment</button>${ERR}</form></details>`;
    return (online ? `${online}<details class="card"><summary>I paid another way</summary>` : "") + `<form class="${online ? "" : "card"}" id="pay"><h3>${online ? "Enter your payment" : `Nomination fee: ${money(n.due)}`}</h3>${e.is_test ? '<div class="box">Practice: no money is taken and the receipt is marked as practice.</div>' : `<div class="box">${e.pay_info ? esc(e.pay_info).replace(/\n/g, "<br>") : "Ask the Electoral Commission where to pay."}</div><p class="note">Pay first, then enter the details below. Never type your mobile money PIN here.</p>`}
    <label for="pm">Paid with</label><select id="pm" name="method">${PAY.map((p) => `<option>${p}</option>`).join("")}</select><label for="pp">Number you paid from</label><input id="pp" name="phone" inputmode="tel" autocomplete="off" required>${e.is_test ? "" : '<label for="pr">Transaction reference</label><input id="pr" name="reference" autocomplete="off" required>'}<button>${e.is_test ? `Make practice payment of ${money(n.due)}` : "Send payment details"}</button>${ERR}</form>` + (online ? "</details>" : "");
  };
  const body = n && n.status !== "rejected" ? `<span class="pill ${n.status === "approved" ? "open" : ""}">${{ collecting: "Collecting supporters", submitted: "Waiting for the commission", approved: "Duly nominated" }[n.status]}</span><h2>${esc(n.title)}</h2>
    ${n.status === "collecting" ? `<div class="card"><p class="note">Share this code with your supporters</p><div class="receipt">${esc(n.code)}</div><div class="line"><span>${co ? "Other unions" : "Supporters"}</span><b>${n.signed} of ${n.need_support}</b></div><div class="bar"><i data-w="${n.need_support ? Math.min(100, pct(n.signed, n.need_support)) : 100}"></i></div>${co ? `<p class="${n.own ? "ok" : "no"}">${n.own ? "Your own union has endorsed you." : "Another executive of your own union must endorse you."}</p>` : ""}<button class="alt" id="ref">Refresh</button></div>` : ""}${fee()}
    <div class="card"><h3>Your ballot photo</h3>${n.pic ? `<div class="who">${face(n.name, n.id, n.pic, true)}<span><b>${esc(n.name)}</b><small>This is how voters will see you.</small></span></div>` : '<p class="no">No photo yet.</p>'}${n.status === "collecting" || (n.status === "submitted" && !n.pic) ? `<label for="mph">${n.pic ? "Change photo" : "Add your photo"}</label><input id="mph" type="file" accept="image/*"><p class="note">A clear head-and-shoulders photo of you alone.</p>` : ""}${ERR}</div>
    ${n.status === "collecting" ? `<form class="card" id="abf"><h3>Message to voters</h3><label for="ab">Shown on your public profile once you submit</label><textarea id="ab" name="about" maxlength="1500">${esc(n.about)}</textarea><button class="alt">Save message</button>${ERR}</form>` : n.status === "submitted" || n.status === "approved" ? `<div class="card"><h3>Your public profile</h3><a class="btn" href="#/e/${esc(slug)}/c/${n.id}">View and share it</a></div>` : ""}
    ${n.status === "collecting" ? `<div><button class="go" id="sub" ${n.own && n.signed >= n.need_support && (!n.due || n.payment) && n.pic ? "" : "disabled"}>Submit to the Electoral Commission</button>${ERR}</div>` : ""}
    ${n.status === "approved" ? `<div class="card"><p>Petitions close ${when(new Date(n.decided_at).getTime() + e.petition_days * 864e5)}.</p><button id="cert">Download my certificate (PDF)</button>${ERR}</div>` : ""}
    ${n.status !== "approved" && e.status === "draft" ? `<details class="card"><summary>Withdraw my nomination</summary><form id="wd"><p class="note">This cannot be undone. Ask the commission about your fee.</p><button class="alt">Withdraw</button>${ERR}</form></details>` : ""}`
    : `${n ? `<div class="box bad">Your nomination for ${esc(n.title)} was rejected. ${esc(n.reason)}</div>${fee()}` : ""}${!e.noms_open ? '<div class="card">Nominations are not open.</div>' : `<h2>File a nomination</h2><form class="card" id="nf" novalidate><div class="mg-steps" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="note" id="nstep" aria-live="polite"></p>
    <section data-s="Choose your post"><label for="po">Post</label><select id="po" name="position">${d.posts.map((p) => `<option value="${p.id}" ${p.min_year > d.me.year ? "disabled" : ""}>${esc(p.title)}${p.min_year > d.me.year ? ` (year ${p.min_year} and above)` : ""}</option>`).join("")}</select><p class="box" id="prule"></p></section>
    <section data-s="Your photo" hidden><label for="nph">Photo for the ballot</label><input id="nph" type="file" accept="image/*"><img id="nprev" class="photo" alt="Your photo" hidden><p class="note">A clear head-and-shoulders photo of you alone, like a passport photo. Voters will see it.</p></section>
    <section data-s="Your message" hidden><label for="mf">Your manifesto in one line</label><input id="mf" name="manifesto" maxlength="140"><label for="ab">Message to voters (optional)</label><textarea id="ab" name="about" maxlength="1500" placeholder="Who you are and what you will do"></textarea><p class="note">This appears on your public profile, which you can share.</p></section>
    <section data-s="Declare and open" hidden>${(co ? CN_DECLS : DECLS).map((x) => `<label class="chk"><input type="checkbox" class="dec">${esc(x[1])}</label>`).join("")}</section>
    <button>Next</button>${ERR}<button type="button" class="alt" id="nback" hidden>Back</button></form>`}`;
  show(`<h1>${esc(d.me.name)}</h1><p class="sub">${esc([d.me.student_no, d.me.union || d.me.group, d.me.subgroup, d.me.year ? "year " + d.me.year : ""].filter(Boolean).join(", "))}</p>${body}${outBtn(slug)}`, e.is_test);
  const rule = () => { const p = d.posts.find((x) => x.id === $("#po").value); if (p) $("#prule").textContent = `${p.fee ? `Fee ${money(p.fee)}` : "No fee"}. ${co ? `Your own union and ${p.need_support} other unions must endorse you` : `${p.need_support} supporters needed`}.`; };
  if ($("#po")) { rule(); $("#po").addEventListener("change", rule); }
  let pic = ""; const pick = (sel, then) => { const i = $(sel); if (i) i.addEventListener("change", async () => { const out = i.closest(".card").querySelector(".err"); out.textContent = ""; if (!i.files[0]) return; try { await then(await adm.shrink(i.files[0], 300, 360, true)); } catch (x) { pic = ""; out.textContent = x.message && x.status ? x.message : "That photo could not be read. Try another."; } }); };
  pick("#nph", async (p) => { pic = p; $("#nprev").src = p; $("#nprev").hidden = false; }); pick("#mph", async (p) => { await api("myphoto", { photo: p }); await again(); });
  const secs = [...app.querySelectorAll("#nf section")]; let at = 0;
  const go = (k) => { at = k; secs.forEach((x, i) => { x.hidden = i !== k; }); app.querySelectorAll("#nf .mg-steps i").forEach((x, i) => { x.className = i === k ? "is-now" : i < k ? "is-done" : ""; }); $("#nstep").textContent = `Step ${k + 1} of ${secs.length}: ${secs[k].dataset.s}`; $("#nf button:not([type])").textContent = k === secs.length - 1 ? "Open my nomination" : "Next"; $("#nback").hidden = !k; $("#nf .err").textContent = ""; };
  if (secs.length) { go(0); on("#nback", async () => go(at - 1)); }
  on("#nf", async (f) => {
    if (at === 0 && !f.position) throw new Error("There is no post you can stand for."); if (at === 1 && !pic) throw new Error("Add your photo."); if (at === 2 && !f.manifesto.trim()) throw new Error("Write your manifesto in one line.");
    if (at < secs.length - 1) return go(at + 1); if (![...app.querySelectorAll(".dec")].every((x) => x.checked)) throw new Error("All the declarations are required."); await api("nominate", { photo: pic, about: f.about, position: f.position, manifesto: f.manifesto, declare: [...app.querySelectorAll(".dec")].map((x) => x.checked) }); await again(); scrollTo(0, 0); });
  on("#pn", async (f) => {
    // MoneyWise: open the tab now, while the click still counts, so the browser does not block it.
    const tab = e.pay_provider === "moneywise" ? open("", "_blank") : null;
    try { const r = await api("paynow", f); if (r.url) { if (tab) { tab.opener = null; tab.location.href = r.url; } else location.href = r.url; } } catch (x) { if (tab) tab.close(); throw x; }
    await again();
  });
  on("#prs", async () => { await api("payrestart", {}); await again(); });
  // Pick the network from the number, unless the person has chosen one.
  if ($("#ph") && $("#nw")) { let own = false; $("#nw").addEventListener("change", () => { own = true; }); $("#ph").addEventListener("input", (ev) => { const k = ev.target.value.replace(/\D/g, "").replace(/^(00)?260/, "").replace(/^0/, "")[1], at = { 7: 0, 6: 1, 5: 2 }[k]; if (!own && at !== undefined) $("#nw").selectedIndex = at; }); }
  // While a request is on the phone, look every few seconds. After ten minutes, only when the page is opened again.
  if ($("#wp")) { const box = $("#wp"); let n2 = 0; const look = async () => { if (!box.isConnected) return; if (!document.hidden) { n2++; try { const x = await api("mine"); if (!box.isConnected) return; if (!x.nom || x.nom.payment || !x.nom.deposit || x.nom.deposit.status !== "pending") { const t = $("#ab") ? $("#ab").value : null; mePage(slug, x); if (t !== null && $("#ab")) $("#ab").value = t; return; } } catch { /* try again shortly */ } } if (n2 < 120) setTimeout(look, 5000); }; setTimeout(look, 4000); }
  on("#pay", async (f) => { await api("pay", f); await again(); }); on("#abf", async (f) => { await api("myabout", f); $("#abf button").textContent = "Saved"; }); on("#ref", again); on("#sub", async () => { await api("submitnom", {}); await again(); scrollTo(0, 0); }); on("#wd", async () => { await api("withdraw", {}); await again(); });
  on("#rpdf", async () => (await pdf()).receipt(n, e)); on("#cert", async () => (await pdf()).certificate(n, e)); bindOut(slug);
}
const me = (slug) => signedIn(slug, "My nomination", (d) => mePage(slug, d));
const support = (slug) => signedIn(slug, "Support a candidate", (d) => {
  show(`<h1>${d.election.kind === "council" ? "Endorse" : "Support"} a candidate</h1><p class="sub">Signing as ${esc(d.me.name)}${d.me.union ? `, ${esc(d.me.union)}` : ""}. Each signature is checked against the register.</p><form class="card" id="f"><label for="nc">Nomination code</label><input id="nc" name="code" autocomplete="off" autocapitalize="characters" placeholder="NOM-XXXXXX" required><button>Sign</button>${ERR}</form>${outBtn(slug)}`, d.election.is_test);
  on("#f", async (f) => { await api("sign", f); $("#f").innerHTML = '<p class="ok">Signed. Your support has been recorded.</p>'; }); bindOut(slug);
});
const petition = (slug, id) => signedIn(slug, "Petition a nomination", async (d) => {
  const n = (await api("noms", null, { e: slug })).list.find((x) => x.id === id);
  if (!n) throw new Error("Nomination not found.");
  show(`<h1>Petition a nomination</h1><p class="sub">Against <b>${esc(n.name)}</b> for ${esc(n.title)}. The commission will see your student number.</p><form class="card" id="f"><label for="gr">Which rule was broken, and how?</label><textarea id="gr" name="grounds" maxlength="600" required></textarea><button>File petition</button>${ERR}</form>${outBtn(slug)}`, d.election.is_test);
  on("#f", async (f) => { await api("petition", { nom: id, ...f }); $("#f").innerHTML = '<p class="ok">Your petition has been filed.</p>'; }); bindOut(slug);
});
async function ussdPage(slug) {
  const e = await api("election", null, { e: slug });
  show(`<h1>Vote by USSD</h1><p class="sub">Vote from any phone, without data.</p><div class="card"><h3>1. Set your voting PIN</h3><p>Do this once on the website, before you dial.</p><a class="btn" href="#/e/${esc(slug)}/pin">Set my PIN</a></div>
  <div class="card"><h3>2. ${e.is_test ? "Dial" : "Dial the USSD code"}</h3><p>Your election number is <b class="big2">${e.ussd_code}</b></p>${e.is_test ? '<p class="note">Practice phone. It uses the real voting system.</p><div class="phone"><div class="screen" id="scr" aria-live="polite">Press Dial to start.</div><form id="uf"><input id="ui" name="t" aria-label="Your reply" autocomplete="off" hidden><button class="go" id="ub">Dial</button></form><button class="alt" id="uc">End call</button></div>' : '<p class="note">The Electoral Commission will announce the code to dial once it is connected to the mobile networks.</p>'}</div><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, e.is_test);
  let said = null; const reset = (t) => { said = null; $("#scr").textContent = t; $("#ui").hidden = true; $("#ub").textContent = "Dial"; };
  on("#uf", async ({ t }) => { if (said === null) said = []; else { if (!t.trim()) return; said.push(t.trim().replace(/\*/g, "")); } $("#ui").value = ""; const r = (await api("ussd", { text: said.join("*") })).text; if (r.startsWith("END")) reset(r.slice(4)); else { $("#scr").textContent = r.slice(4); $("#ui").hidden = false; $("#ub").textContent = "Send"; $("#ui").focus(); } });
  on("#uc", async () => reset("Call ended. Nothing was recorded."));
}
const pin = (slug) => codeIn(slug, "USSD voting PIN", (d) => {
  show(`<h1>USSD voting PIN</h1><p class="sub">Choose 4 to 6 digits only you know. Anyone with this PIN and your student number can vote as you.</p>${d.me.can_pin ? `<form class="card" id="f">${d.me.has_pin ? '<p class="ok">You already have a PIN. A new one replaces it.</p>' : ""}<label for="pn">New PIN</label><input id="pn" name="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required><button>Save PIN</button>${ERR}</form>` : '<div class="box">You have already voted or been given a paper ballot.</div>'}${outBtn(slug)}`, d.election.is_test);
  on("#f", async (f) => { await api("pin", f); $("#f").innerHTML = `<p class="ok">PIN saved.</p><a class="btn" href="#/e/${esc(slug)}/ussd">Go to USSD voting</a>`; }); bindOut(slug);
});

/* ---------- Accreditation ---------- */
export const cardHTML = (a, e) => { const c = ACC_CATS.find((x) => x.id === a.cat); return `<div class="idc"><div class="top">${e.logo ? `<img src="${esc(e.logo)}" alt="">` : ""}<div><b>${esc(e.institution)}</b><small>${esc(e.union_name)} Electoral Commission</small></div><img src="/logo.svg" alt=""></div><div class="mid">${a.photo ? `<img class="photo" src="${esc(a.photo)}" alt="Photo of ${esc(a.name)}">` : ""}<div><b class="nm">${esc(a.name)}</b>${c.t}<br>${esc(a.org)}${a.acc_no ? `<br><b>${esc(a.acc_no)}</b>` : ""}${a.valid_until ? `<br>Valid until ${when(a.valid_until)}` : ""}</div></div><div class="band ${a.valid ? a.cat : "off"}">${a.valid ? "Accredited: " + c.t : a.unpaid ? "Not valid until the fee is paid" : { pending: "Waiting for approval", rejected: "Not approved", revoked: "Revoked" }[a.status] || "Expired"}</div></div>`; };
async function accredit(slug) {
  const e = await api("election", null, { e: slug }); let photo = "";
  show(`<h1>Apply for accreditation</h1><p class="sub">${esc(e.title)}, ${esc(e.institution)}. Approved applicants get a photo ID.</p><form class="card" id="f"><label for="ac">Category</label><select id="ac" name="cat">${ACC_CATS.map((c) => `<option value="${c.id}">${c.t}</option>`).join("")}</select><p class="note" id="afee" aria-live="polite"></p><label for="an">Full name</label><input id="an" name="name" autocomplete="name" required><label for="ao" id="aol">${ACC_CATS[0].org}</label><input id="ao" name="org" required>
  <label for="at">ID type</label><select id="at" name="id_type">${ID_TYPES.map((t) => `<option>${t}</option>`).join("")}</select><label for="ai">ID number</label><input id="ai" name="id_no" autocomplete="off" required><label for="ap">Phone number</label><input id="ap" name="phone" inputmode="tel" autocomplete="tel" required><label for="af">Passport-style photo</label><input id="af" type="file" accept="image/*" capture="user" required><img id="prev" class="photo" alt="Your photo" hidden>
  <label class="chk"><input type="checkbox" id="ag" required>I will follow the Electoral Code of Conduct and the instructions of the Electoral Commission</label><p class="note">Your details and photo are seen by the commission. Anyone who scans your ID sees your name, photo and role.</p><button>Submit application</button>${ERR}</form><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, e.is_test);
  const fees = e.election ? e.election.acc_fees || {} : e.acc_fees || {}, feeNote = (k) => { $("#afee").textContent = fees[k] ? `Accreditation fee: K${fees[k]}. You pay it after your application is approved, and your ID card is valid once it is paid.` : "No fee for this category."; };
  $("#ac").addEventListener("change", (ev) => { $("#aol").textContent = ACC_CATS.find((c) => c.id === ev.target.value).org; feeNote(ev.target.value); }); feeNote($("#ac").value);
  $("#af").addEventListener("change", async (ev) => { try { photo = await adm.shrink(ev.target.files[0], 300, 360, true); $("#prev").src = photo; $("#prev").hidden = false; } catch { photo = ""; $("#f .err").textContent = "That photo could not be read. Try another."; } });
  on("#f", async (f) => { const { code } = await api("apply", { e: slug, ...f, photo, agree: $("#ag").checked }); location.hash = "#/acc/" + code; });
}
// The fee for an approved accreditation, paid with the applicant's reference as the key.
function accFee(a) {
  const e = a.election, money = (k) => "K" + k.toLocaleString("en-GB"), dp = a.deposit;
  if (a.payment) return `<div class="card"><h3>Accreditation fee</h3><p class="ok">${money(a.payment.amount)} ${a.payment.practice ? "practice payment recorded" : "paid"}</p><p class="note">Receipt ${esc(a.payment.receipt_no)}, ${when(a.payment.at)}</p><button class="alt" id="arpdf">Download receipt (PDF)</button>${ERR}</div>`;
  if (!a.unpaid) return "";
  if (a.claim) return `<div class="card"><h3>Accreditation fee: ${money(a.due)}</h3><p>The commission is checking your payment. Reference: <b>${esc(a.claim.reference)}</b></p><p class="note">Your ID card can be downloaded here once it is confirmed.</p></div>`;
  if (dp && dp.status === "pending" && dp.provider === "moneywise") return `<div class="card waitpay" id="awp" aria-live="polite"><h3>Finish paying on MoneyWise</h3><p>Pay <b>${money(dp.amount)}</b> by ${esc(dp.method)} on the MoneyWise page. This page updates by itself once MoneyWise confirms it.</p>${dp.ext_url ? `<a class="btn go" href="${esc(dp.ext_url)}" target="_blank" rel="noopener noreferrer">Open the payment page</a>` : ""}<p class="note">Never share your PIN or card details with anyone.</p><button class="alt" id="aprs">Start again</button>${ERR}</div>`;
  if (dp && dp.status === "pending") return `<div class="card waitpay" id="awp" aria-live="polite"><h3>Check your phone</h3><p>We sent a request for <b>${money(dp.amount)}</b> to the ${esc(dp.method)} number ending ${esc(dp.payer_end)}. Approve it there with your mobile money PIN.</p><p class="note">This page updates by itself. Never type your PIN here.</p></div>`;
  if (dp && dp.status === "review") return `<div class="card"><h3>Accreditation fee</h3><p>Your payment arrived, but the commission must check it. ${esc(dp.reason)}</p></div>`;
  const bad = dp && dp.status === "failed" ? `<div class="box bad">${esc(dp.reason)}</div>` : "";
  const online = e.pay_now && e.pay_provider === "moneywise" ? `<form class="card" id="apn"><h3>Pay the accreditation fee: ${money(a.due)}</h3>${bad}<fieldset class="paywith"><legend>Pay with</legend>${CHECKOUT.map((p, i) => `<label class="chk"><input type="radio" name="method" value="${p}" ${i ? "" : "checked"}>${p}</label>`).join("")}</fieldset><label for="aph">Your mobile number</label><input id="aph" name="phone" inputmode="tel" autocomplete="tel" placeholder="0977 123456" required><button class="go">Pay now</button>${ERR}<p class="note">MoneyWise's secure page opens in a new tab.</p></form>`
    : e.pay_now ? `<form class="card" id="apn"><h3>Pay the accreditation fee: ${money(a.due)}</h3>${bad}<label for="aph">Mobile money number</label><input id="aph" name="phone" inputmode="tel" autocomplete="tel" placeholder="0977 123456" required><label for="anw">Network</label><select id="anw" name="method">${PAY.slice(0, 3).map((p) => `<option>${p}</option>`).join("")}</select><button class="go">Pay ${money(a.due)}</button>${ERR}<p class="note">A request appears on that phone. You approve it there with your PIN.</p></form>` : "";
  const manual = `<form class="${online ? "" : "card"}" id="apay"><h3>${online ? "Enter your payment" : `Accreditation fee: ${money(a.due)}`}</h3>${e.is_test ? '<div class="box">Practice: no money is taken and the receipt is marked as practice.</div>' : `<div class="box">${e.pay_info ? esc(e.pay_info).replace(/\n/g, "<br>") : "Ask the Electoral Commission where to pay."}</div><p class="note">Pay first, then enter the details below. Never type your mobile money PIN here.</p>`}<label for="apm">Paid with</label><select id="apm" name="method">${PAY.map((p) => `<option>${p}</option>`).join("")}</select><label for="apfrom">Number you paid from</label><input id="apfrom" name="phone" inputmode="tel" autocomplete="off" required>${e.is_test ? "" : '<label for="apr">Transaction reference</label><input id="apr" name="reference" autocomplete="off" required>'}<button>${e.is_test ? `Make practice payment of ${money(a.due)}` : "Send payment details"}</button>${ERR}</form>`;
  return online ? `${online}<details class="card"><summary>I paid another way</summary>${manual}</details>` : manual;
}
async function accStatus(q) {
  const a = await api("acc", null, q);
  show(`<h1>${a.valid ? "Genuine and valid" : a.status === "pending" ? "Application received" : a.unpaid ? (q.code ? "Approved: pay the fee" : "Not valid yet: fee not paid") : "Not valid"}</h1>${q.code ? accFee(a) : ""}${q.code && a.status === "pending" ? `<div class="card"><p>Keep this reference. Open it again under “Check an accreditation” to get your ID.</p><div class="receipt small">${esc(a.code)}</div></div>` : ""}${cardHTML(a, a.election)}${q.code && a.valid ? `<div><button id="ic">Download ID card (PDF)</button>${ERR}</div>${["OB", "AG", "EC", "UM"].includes(a.cat) ? `<a class="btn go" href="#/watch/${esc(a.code)}">Watch this election live</a>` : ""}` : ""}<a class="btn alt" href="#/e/${esc(a.election.slug)}">Go to the election</a>`, a.election.is_test);
  on("#ic", async () => (await pdf()).idCard(a, a.election));
  const again = () => accStatus(q);
  on("#apn", async (f) => { const tab = a.election.pay_provider === "moneywise" ? open("", "_blank") : null; try { const r = await api("accpaynow", { code: q.code, ...f }); if (r.url) { if (tab) { tab.opener = null; tab.location.href = r.url; } else location.href = r.url; } } catch (x) { if (tab) tab.close(); throw x; } await again(); });
  on("#apay", async (f) => { await api("accpay", { code: q.code, ...f }); await again(); }); on("#aprs", async () => { await api("accpayrestart", { code: q.code }); await again(); });
  on("#arpdf", async () => (await pdf()).accReceipt(a, a.election));
  if ($("#aph") && $("#anw")) { let own = false; $("#anw").addEventListener("change", () => { own = true; }); $("#aph").addEventListener("input", (ev) => { const k = ev.target.value.replace(/\D/g, "").replace(/^(00)?260/, "").replace(/^0/, "")[1], at = { 7: 0, 6: 1, 5: 2 }[k]; if (!own && at !== undefined) $("#anw").selectedIndex = at; }); }
  if ($("#awp")) { const box = $("#awp"); let n2 = 0; const look = async () => { if (!box.isConnected) return; if (!document.hidden) { n2++; try { const x = await api("acc", null, q); if (!box.isConnected) return; if (!x.unpaid || !x.deposit || x.deposit.status !== "pending") return void again(); } catch { /* try again shortly */ } } if (n2 < 120) setTimeout(look, 5000); }; setTimeout(look, 4000); }
}
async function accCheck(slug) {
  const e = await api("election", null, { e: slug });
  show(`<h1>Check an accreditation</h1><p class="sub">Scan the QR code on the card to see the photo, or type the number or reference here.</p><form class="card" id="f"><label for="q">Number or reference</label><input id="q" name="q" autocomplete="off" autocapitalize="characters" placeholder="${esc(e.union_name)}/EC/AG/0001" required><button>Check</button>${ERR}</form><div id="out" aria-live="polite"></div><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, e.is_test);
  on("#f", async ({ q }) => { $("#out").innerHTML = ""; if (/^ACC-/i.test(q.trim())) { location.hash = "#/acc/" + q.trim().toUpperCase(); return; } const a = await api("acc", null, { no: q, e: slug }); $("#out").innerHTML = `<p class="${a.valid ? "ok" : "no"}">${a.valid ? "This number is valid. Check that the person matches the photo by scanning the QR code." : "This accreditation is not valid."}</p>${cardHTML(a, a.election)}`; });
}

// The observer page. It refreshes by itself and never shows a vote.
async function watch(code) {
  const d = await api("watch", null, { code }), e = d.election, c = d.counts, ok = c.ballots === c.receipts && c.ballots === c.voted, open = app.querySelector("#wlog") && app.querySelector("#wlog").open, y = scrollY, again = app.querySelector("#watch");
  const STEP = { open: "Opening the vote", extend: "Adding one hour", close: "Closing the vote", publish: "Publishing the results" };
  show(`<div id="watch">${state(e)}<h1>${esc(e.title)}</h1><p class="sub">Observer page for ${esc(d.me.name)}. Updated ${new Date(d.at).toLocaleTimeString("en-GB", { timeZone: "Africa/Lusaka" })}</p>${turnoutRing(c.voted, c.registered)}
  <div class="card"><h3>Checks</h3><div class="line"><span>Voters, ballots and receipts match</span><span class="${ok ? "ok" : "no"}">${ok ? "Yes" : "No"}</span></div><div class="line"><span>Audit log has not been changed</span><span class="${d.log.intact ? "ok" : "no"}">${d.log.intact ? "Yes" : "No"}</span></div><div class="line"><span>Students marked as voted</span><b>${c.voted}</b></div><div class="line"><span>Ballots stored</span><b>${c.ballots}</b></div><div class="line"><span>Receipts given</span><b>${c.receipts}</b></div><div class="line"><span>Paper ballots issued</span><b>${c.paper}</b></div></div>
  <div class="card"><h3>Commission</h3>${d.members.map((m) => `<div class="line"><span>${esc(m.name)}</span><span class="note">${m.joined ? "Joined" : "Invited"}</span></div>`).join("")}<p class="note">Each big step needs ${e.quorum} members within an hour.</p>${d.steps.map((s) => `<div class="box">${STEP[s.action] || esc(s.action)}: ${s.n} of ${e.quorum} approvals</div>`).join("")}</div>
  <h2>Turnout</h2>${turnoutCard(d.turnout)}<details class="card" id="wlog" ${open || !again ? "open" : ""}><summary>Audit log</summary><div class="log">${d.log.entries.map((l) => `<div><small>${when(l.at)}, ${esc(l.actor)}</small>${esc(l.message)}</div>`).join("")}</div></details><p class="note">Email addresses, student numbers and secret codes are hidden. Keep this page's address to yourself.</p><a class="btn alt" href="#/e/${esc(e.slug)}">Election page</a></div>`, e.is_test);
  if (again) scrollTo(0, y); const box = $("#watch"), here = location.hash; const look = async () => { if (!box.isConnected || location.hash !== here) return; if (document.hidden) return setTimeout(look, 5000); try { await watch(code); } catch { setTimeout(look, 15000); } }; setTimeout(look, 10000);
}

/* ---------- Voting ---------- */
async function register(slug) {
  const e = await api("election", null, { e: slug });
  show(`<h1>Am I registered?</h1><p class="sub">${esc(e.institution)}</p><form class="card" id="f"><label for="sn">Student number</label><input id="sn" name="student_no" autocomplete="off" required><button>Check</button>${ERR}</form><div id="out" aria-live="polite"></div><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, e.is_test);
  on("#f", async (d) => {
    const r = await api("check", { e: slug, ...d });
    $("#out").innerHTML = r.registered ? `<div class="card"><p class="ok">You are registered.</p><p>Group: ${esc(r.group)}</p><p>${r.sent_to ? `Your code goes to ${esc(r.sent_to)}` : '<span class="no">There is no valid email address for you.</span>'}</p><p class="note">If something is wrong, tell the Electoral Commission before voting opens. The register cannot be changed after that.</p></div>` : '<div class="box bad">That number is not on the register. Contact the Electoral Commission.</div>';
  });
}
async function board(slug) {
  const b = await api("board", null, { e: slug }), match = b.voted === b.ballots && b.ballots === b.receipts.length;
  show(`<h1>Receipt board</h1><p class="sub">${esc(b.title)}, ${esc(b.institution)}. A receipt shows a ballot was recorded, never who it was for.</p>
  <div class="stats"><div><b>${b.receipts.length}</b>receipts</div><div><b>${b.voted}</b>students marked as voted</div></div>
  <div class="card"><span class="${match ? "ok" : "no"}">${match ? "Receipts, ballots and voters all match." : "The totals do not match. Report this to the Electoral Commission."}</span></div>
  <label for="find">Find my receipt</label><input id="find" autocomplete="off" autocapitalize="characters" placeholder="e.g. K7Q2-M9XA-4HTB"><p id="hit" class="note" aria-live="polite"></p>
  <div class="card codes" id="codes"></div><a class="btn alt" href="#/e/${esc(slug)}">Back</a>`, b.is_test);
  const draw = (f) => { $("#codes").innerHTML = b.receipts.filter((c) => !f || c.includes(f)).slice(0, 2000).map((c) => `<div>${c === f ? `<mark>${c}</mark>` : c}</div>`).join("") || "None"; };
  draw("");
  $("#find").addEventListener("input", (ev) => { const f = ev.target.value.trim().toUpperCase(); draw(f); $("#hit").textContent = f.length === 14 ? (b.receipts.includes(f) ? "Found. Your ballot is recorded." : "Not found. Check the code.") : ""; });
}
async function vote(slug) {
  const [e] = await Promise.all([api("election", null, { e: slug }), lang.load()]);
  if (!e.voting) return election(slug);
  const t = lang.translator(e.is_test), T = (k, v) => esc(t(k, v)), back = `<a class="btn alt" href="#/e/${esc(slug)}">${T("back")}</a>`, set = lang.offered(e.is_test), cur = lang.current(e.is_test);
  const start = () => {
    show(`${set.length > 1 ? `<div class="langs" role="group" aria-label="Language">${set.map((l) => `<button type="button" data-l="${l}" aria-pressed="${l === cur}">${lang.LANGS[l]}</button>`).join("")}</div>${lang.isDraft(cur) ? '<div class="box">Draft translation, not yet checked by a fluent speaker.</div>' : ""}` : ""}<h1>${T("signin")}</h1><p class="sub">${esc(e.title)}, ${esc(e.institution)}. ${T(e.is_test ? "shown" : "willsend")}</p>
    <form class="card" id="f"><label for="sn">${T("number")}</label><input id="sn" name="student_no" autocomplete="off" required><button>${T("getcode")}</button>${ERR}</form>${back}`, e.is_test);
    app.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { lang.choose(b.dataset.l); vote(slug); }));
    on("#f", async (d) => code(d.student_no, await api("code", { e: slug, ...d })));
  };
  const code = (sn, c) => {
    show(`<h1>${T("entercode")}</h1>${c.sent_to ? `<p class="sub">${T("sentto", { x: c.sent_to })}</p>` : ""}
    ${c.test_code ? `<div class="box">${T("testcode")}<b class="code">${esc(c.test_code)}</b></div>` : ""}
    <form class="card" id="f"><label for="cd">${T("six")}</label><input id="cd" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required><button>${T("cont")}</button>${ERR}</form><button class="alt" id="again">${T("again")}</button>`, e.is_test);
    on("#f", async (d) => { await api("verify", { e: slug, student_no: sn, ...d }); ballot(await api("ballot"), {}); });
    on("#again", start);
    $("#cd").addEventListener("input", (ev) => { if (/^\d{6}$/.test(ev.target.value)) $("#f").requestSubmit(); });
  };
  // One position at a time. `back` means we came from the review page to change one answer.
  const ballot = (b, chosen, i = 0, back = false, dir = "next") => {
    const p = b.positions[i], many = p.seats > 1, had = chosen[p.id], last = back || i === b.positions.length - 1;
    show(`<div class="mg-steps" aria-hidden="true">${b.positions.map((x, k) => `<i class="${k === i ? "is-now" : x.id in chosen ? "is-done" : ""}"></i>`).join("")}</div>
    <form id="f" class="mg-${dir}"><p class="note">${T("position", { a: i + 1, b: b.positions.length })}</p><h1 id="pt">${esc(p.title)}</h1>${many ? `<p class="sub">${T("upto", { n: p.seats })}</p>` : ""}<fieldset aria-labelledby="pt">
      ${p.candidates.map((c) => `<label class="cand"><input type="${many ? "checkbox" : "radio"}" name="c" value="${c.id}" ${many ? "" : "required"} ${had && had.includes(c.id) ? "checked" : ""}>${face(c.name, c.nom, c.pic, true)}<span class="nm"><b>${esc(c.name)}</b><small>${esc(c.detail)}</small></span><i class="tick" aria-hidden="true"></i></label>`).join("")}
      <label class="cand plain"><input type="${many ? "checkbox" : "radio"}" name="c" value="abstain" ${many ? "" : "required"} ${had && !had.length ? "checked" : ""}><span class="nm"><b>${T("abstain")}</b><small>${T("nobody")}</small></span><i class="tick" aria-hidden="true"></i></label></fieldset>
      <button>${T(last ? "review" : "next")}</button>${ERR}${i && !back ? '<button type="button" class="alt" id="prev">${T("prev")}</button>' : ""}</form>`, e.is_test);
    app.classList.remove("enter");
    $("#f").addEventListener("change", (ev) => { // ticking Abstain clears the candidates, and the other way round
      $("#f .err").textContent = "";
      if (many && ev.target.checked) app.querySelectorAll("[name=c]:checked").forEach((x) => { if (x !== ev.target && (x.value === "abstain") !== (ev.target.value === "abstain")) x.checked = false; });
    });
    on("#f", async () => { const got = [...app.querySelectorAll("[name=c]:checked")].map((x) => x.value).filter((x) => x !== "abstain");
      if (!app.querySelector("[name=c]:checked")) throw new Error(t("must")); if (got.length > p.seats) throw new Error(t("upto", { n: p.seats }));
      const now = { ...chosen, [p.id]: got }; if (last) review(b, now); else ballot(b, now, i + 1); });
    on("#prev", async () => ballot(b, chosen, i - 1, false, "prev"));
    scrollTo(0, 0); app.focus({ preventScroll: true });
  };
  const review = (b, choices) => {
    show(`<h1>${T("check")}</h1><p class="sub">${T("final")}</p>${b.positions.map((p, i) => `<button class="pick" data-i="${i}"><span class="faces">${p.candidates.filter((c) => choices[p.id].includes(c.id)).map((c) => face(c.name, c.nom, c.pic)).join("")}</span><span class="nm"><small>${esc(p.title)}</small><b>${esc(p.candidates.filter((c) => choices[p.id].includes(c.id)).map((c) => c.name).join(" and ")) || T("abstain")}</b></span><u>${T("change")}</u></button>`).join("")}
    <div><button class="go" id="send">${T("submit")}</button>${ERR}</div>`, e.is_test);
    app.querySelectorAll(".pick").forEach((x) => x.addEventListener("click", () => ballot(b, choices, +x.dataset.i, true, "prev")));
    on("#send", async () => { app.querySelectorAll(".pick").forEach((x) => { x.disabled = true; }); try { const { receipt } = await api("vote", { choices }); await playDrop(t("done")); done(receipt); } catch (x) { app.querySelectorAll(".pick").forEach((k) => { k.disabled = false; }); throw x; } });
    scrollTo(0, 0); app.focus({ preventScroll: true });
  };
  const done = (r) => { show(`<h1>${T("done")}</h1><div class="card"><p>${T("receipt")}</p><div class="receipt">${esc(r)}</div><p class="note">${T("board")}</p></div><a class="btn" href="#/e/${esc(slug)}">${T("finish")}</a>`, e.is_test); scrollTo(0, 0); };
  start();
}


/* ---------- Pages ---------- */
async function route() {
  const [, a, b, c, d] = location.hash.split("/").map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  try {
    if (a === "setup") adm.setup(); else if (a === "invite") adm.invite(b); else if (a === "forgot") adm.forgot(); else if (a === "reset") adm.reset(b);
    else if (a === "admin") await (b === "password" ? adm.password() : b === "words" ? adm.words(c) : b === "backup" ? adm.backup() : b ? adm.manage(b, c || "overview") : adm.admin());
    else if (a === "unis") await unis(); else if (a === "u" && b) await uni(b); else if (a === "council") await council();
    else if (a === "a" && b) await accStatus({ ver: b }); else if (a === "acc" && b) await accStatus({ code: b }); else if (a === "watch" && b) await watch(b);
    else if (a === "e" && b) await (c === "petition" ? petition(b, d) : c === "c" ? profile(b, d) : ({ vote, register, board, me, support, noms, accredit, acc: accCheck, ussd: ussdPage, pin }[c] || election)(b));
    else await home();
  } catch (e) {
    if (e.setup) adm.setup(); else if (e.status === 401 && a === "admin") adm.login(route);
    else show(`<div class="box bad" role="alert">${esc(e.message)}</div><a class="btn" href="#/">Home</a>`);
  }
}
addEventListener("hashchange", () => { scrollTo(0, 0); route(); });
route();
