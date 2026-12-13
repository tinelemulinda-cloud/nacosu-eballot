// NACOSU leaders' ID cards: apply, check, and (for approvers) decide. Not tied to any election.
import { $, esc, when, api, show, on, ERR } from "./ui.js";
import { STRUCTURE, PROVINCES, DISTRICTS } from "./data.js";
import { shrink } from "./admin.js";
const pdf = () => import("./pdf.js");
const day = (t) => new Date(t).toLocaleDateString("en-GB", { timeZone: "Africa/Lusaka", day: "numeric", month: "short", year: "numeric" });
// The holder's body and area, e.g. "Provincial Committee, Copperbelt Province".
export const position = (l) => l.district ? `District Coordinator, ${l.district} District` : l.province ? `${l.section}, ${l.province} Province` : l.section;
const STATE = { pending: "Waiting for approval", rejected: "Not approved", revoked: "Revoked" };
export const cardHTML = (l) => `<div class="idc"><div class="top"><img src="/logo.svg" alt=""><div><b>National Council of Students' Unions</b><small>NACOSU leader's ID</small></div></div><div class="mid">${l.photo ? `<img class="photo" src="${esc(l.photo)}" alt="Photo of ${esc(l.name)}">` : ""}<div><b class="nm">${esc(l.name)}</b>Position: ${esc(position(l))}<br>Post: <b>${esc(l.post)}</b><br>NRC: ${esc(l.nrc)}${l.card_no ? `<br>${esc(l.card_no)}` : ""}${l.valid_until ? `<br>Valid until ${day(l.valid_until)}` : ""}</div></div><div class="band ${l.valid ? "EC" : "off"}">${l.valid ? "NACOSU leader" : STATE[l.status] || "Expired"}</div></div>`;

export function home() {
  show(`<h1>NACOSU leaders' ID</h1><p class="sub">A photo ID for everyone holding a NACOSU office: national, directorates, Women's League, provincial, district and the Consultancy Board.</p>
  <a class="tile" href="#/ids/apply"><b>Apply for my ID</b><small>Takes about two minutes. You need your NRC and a clear photo of your face.</small></a>
  <form class="card" id="f"><h3>Already applied?</h3><label for="r">Your reference</label><input id="r" name="r" autocomplete="off" autocapitalize="characters" placeholder="LID-…" required><button>Open my ID</button>${ERR}</form>
  <p class="note">To check someone's ID, scan the QR code on the card with your phone camera.</p><a class="btn alt" href="#/">Home</a>`);
  on("#f", async ({ r }) => { location.hash = "#/lid/" + r.trim().toUpperCase(); });
}

export function apply() {
  let photo = "";
  show(`<h1>Apply for a leader's ID</h1><p class="sub">An approver checks every application before the ID can be downloaded.</p><form class="card" id="f">
  <label for="sc">Where you serve</label><select id="sc" name="section">${STRUCTURE.map((g) => `<option>${esc(g.t)}</option>`).join("")}</select>
  <label for="po">Your post</label><select id="po" name="post"></select>
  <div id="pw" hidden><label for="pr">Province</label><select id="pr" name="province">${PROVINCES.map((p) => `<option>${p}</option>`).join("")}</select></div>
  <div id="dw" hidden><label for="di">District</label><select id="di" name="district"></select></div>
  <label for="nm">Full name</label><input id="nm" name="name" autocomplete="name" required>
  <label for="nr">NRC number</label><input id="nr" name="nrc" inputmode="numeric" autocomplete="off" placeholder="123456/78/1" required>
  <label for="ph">Phone number</label><input id="ph" name="phone" inputmode="tel" autocomplete="tel" required>
  <label for="em">Email (optional)</label><input id="em" name="email" type="email" autocomplete="email">
  <label for="in">Institution (optional)</label><input id="in" name="institution" autocomplete="organization">
  <label for="pf">Passport-style photo</label><input id="pf" type="file" accept="image/*" capture="user" required><img id="prev" class="photo" alt="Your photo" hidden>
  <label class="chk"><input type="checkbox" id="ag" required>I confirm that I hold this post in NACOSU</label><p class="note">Your NRC, name, photo, position and post are printed on the card, and anyone who scans it sees them.</p><button>Submit application</button>${ERR}</form><a class="btn alt" href="#/ids">Back</a>`);
  const fill = () => {
    const g = STRUCTURE.find((x) => x.t === $("#sc").value);
    $("#po").innerHTML = g.posts.map((p) => `<option>${esc(p)}</option>`).join(""); $("#pw").hidden = !g.where; $("#dw").hidden = g.where !== "district"; dists();
  }, dists = () => { $("#di").innerHTML = (DISTRICTS[$("#pr").value] || []).map((d) => `<option>${d}</option>`).join(""); };
  $("#sc").addEventListener("change", fill); $("#pr").addEventListener("change", dists); fill();
  $("#pf").addEventListener("change", async (ev) => { try { photo = await shrink(ev.target.files[0], 300, 360, true); $("#prev").src = photo; $("#prev").hidden = false; } catch { photo = ""; $("#f .err").textContent = "That photo could not be read. Try another."; } });
  on("#f", async (f) => {
    const g = STRUCTURE.find((x) => x.t === f.section);
    const { code } = await api("lidapply", { ...f, province: g.where ? f.province : "", district: g.where === "district" ? f.district : "", photo, agree: $("#ag").checked });
    location.hash = "#/lid/" + code;
  });
}

export async function status(q) {
  const l = await api("lid", null, q);
  show(`<h1>${l.valid ? (q.ver ? "Genuine and valid" : "Your ID is ready") : l.status === "pending" ? "Application received" : "Not valid"}</h1>${q.code && l.status === "pending" ? `<div class="card"><p>Keep this reference. Open it again under “NACOSU leaders' ID” to download your card once it is approved.</p><div class="receipt small">${esc(l.code)}</div></div>` : ""}${q.code && l.status === "rejected" && l.reason ? `<div class="box">Reason: ${esc(l.reason)}</div>` : ""}${cardHTML(l)}${q.code && l.valid ? `<div><button id="dl">Download ID card (PDF)</button>${ERR}</div>` : ""}<a class="btn alt" href="#/ids">NACOSU leaders' ID</a>`);
  on("#dl", async () => (await pdf()).leaderCard(l));
}

export async function admin() {
  const d = await api("leaderids"), pend = d.ids.filter((l) => l.status === "pending"), inYear = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
  const row = (l) => `<div class="card"><div class="line"><span><b>${esc(l.name)}</b><br><small class="note">${esc(l.post)}, ${esc(position(l))}</small></span><span class="pill ${l.valid ? "open" : ""}">${l.valid ? "Valid" : STATE[l.status] || "Expired"}</span></div>
    <p class="note">NRC ${esc(l.nrc)}. Phone ${esc(l.phone)}${l.email ? `, ${esc(l.email)}` : ""}${l.institution ? `. ${esc(l.institution)}` : ""}. Applied ${when(l.created_at)}${l.decided_by ? `. Decided by ${esc(l.decided_by)}` : ""}${l.card_no ? `. ${esc(l.card_no)}, until ${day(l.valid_until)}` : ""}.</p>
    <button class="alt" data-see="${l.id}">Show photo</button><div id="pic-${l.id}"></div>
    ${l.status === "pending" ? `<form data-ok="${l.id}"><label for="u-${l.id}">ID valid until</label><input id="u-${l.id}" name="until" type="date" value="${inYear}" required><div class="row"><button>Approve</button><button type="button" class="alt" data-no="${l.id}">Reject</button></div>${ERR}</form>` : l.status === "approved" ? `<button class="alt" data-rev="${l.id}">Revoke</button>` : ""}</div>`;
  show(`<h1>Leaders' IDs</h1><p class="sub">${pend.length} waiting, ${d.ids.filter((l) => l.valid).length} valid. Check each person holds the post before you approve.</p><p>Application page: <b>${esc(location.origin)}/#/ids</b></p>
    ${pend.length ? `<h2>Waiting for you</h2>${pend.map(row).join("")}` : ""}${d.ids.length > pend.length ? `<details class="card"><summary>All decided (${d.ids.length - pend.length})</summary>${d.ids.filter((l) => l.status !== "pending").map(row).join("")}</details>` : ""}${d.ids.length ? "" : '<div class="card">No applications yet. Share the application page.</div>'}
    ${d.approvers ? `<h2>Who can approve</h2><div class="card"><p class="note">You always can. Tick others, such as the Secretary General. They need an eBallot commission account.</p>${d.approvers.map((a) => `<label class="chk"><input type="checkbox" data-appr="${a.id}" ${a.approves_ids ? "checked" : ""}>${esc(a.name)} (${esc(a.email)})</label>`).join("") || "<p>No other accounts yet.</p>"}</div>` : ""}<a class="btn alt" href="#/admin">Back</a>`);
  const again = () => admin();
  app_each("[data-see]", (b) => b.addEventListener("click", async () => { const { photo } = await api("lidphoto", null, { id: b.dataset.see }); $(`#pic-${b.dataset.see}`).innerHTML = `<img class="photo" src="${esc(photo)}" alt="Applicant's photo">`; b.hidden = true; }));
  app_each("[data-ok]", (f) => f.addEventListener("submit", async (ev) => { ev.preventDefault(); try { await api("liddecide", { id: f.dataset.ok, to: "approved", until: new FormData(f).get("until") }); await again(); } catch (x) { f.querySelector(".err").textContent = x.message; } }));
  app_each("[data-no]", (b) => b.addEventListener("click", async () => { const reason = prompt("Why is this not approved? The applicant sees this.") || ""; await api("liddecide", { id: b.dataset.no, to: "rejected", reason }); await again(); }));
  app_each("[data-rev]", (b) => b.addEventListener("click", async () => { if (!confirm("Revoke this ID? It shows as not valid when scanned.")) return; await api("liddecide", { id: b.dataset.rev, to: "revoked" }); await again(); }));
  app_each("[data-appr]", (c) => c.addEventListener("change", async () => { await api("idapprover", { admin: c.dataset.appr, on: c.checked }); }));
}
const app_each = (sel, fn) => document.querySelectorAll("#app " + sel).forEach(fn);
