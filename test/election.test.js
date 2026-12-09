// Runs a whole election against a real PostgreSQL database. Use an EMPTY test database, never the live one:
//   TEST_DATABASE_URL=postgres://... npm test
import test from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1";
process.env.SETUP_KEY = "test-setup-key-123";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "";
const { setDb, q } = await import("../lib/db.js");
if (process.env.TEST_DRIVER) setDb((await import(process.env.TEST_DRIVER)).default);
const { handle } = await import("../api/index.js");

class Person {
  jar = {};
  async call(method, r, body, extra = {}) {
    const res = await handle(new Request("http://x/api?r=" + r, { method, body: body && JSON.stringify(body),
      headers: { host: "x", "content-type": "application/json", cookie: Object.entries(this.jar).map(([k, v]) => k + "=" + v).join("; "), ...extra } }));
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); this.jar[k] = v; }
    return { status: res.status, ...(await res.json().then((d) => (Array.isArray(d) ? { list: d } : d))) };
  }
  get(r) { return this.call("GET", r); }
  post(r, b = {}, x) { return this.call("POST", r, b, x); }
}
const PW = "a-long-password", owner = new Person(), m2 = new Person(), m3 = new Person();
let id, slug, pub = new Person();
const approve = (who, action) => who.post("approve", { id, action, password: PW });
async function voter(sn) {
  const v = new Person(), c = await v.post("code", { e: slug, student_no: sn });
  if (c.error) return c;
  const ok = await v.post("verify", { e: slug, student_no: sn, code: c.test_code });
  return ok.error ? ok : v;
}

test("set-up works once and needs the key", async () => {
  assert.equal((await owner.get("elections")).setup, true);
  const me = { name: "Owner", email: "Owner@x.zm", password: PW };
  assert.equal((await owner.post("setup", { ...me, key: "wrong" })).status, 403);
  assert.equal((await owner.post("setup", { ...me, key: "test-setup-key-123" })).ok, true);
  assert.equal((await pub.post("setup", { ...me, email: "b@x.zm", key: "test-setup-key-123" })).status, 409);
  assert.equal((await pub.post("login", { email: "owner@x.zm", password: "nope nope nope" })).status, 401);
});

test("commission, ballot and register", async () => {
  id = (await owner.post("create", { union_name: "TSU", institution: "Test University", title: "General Election", is_test: true })).id;
  for (const [p, n] of [[m2, "Two"], [m3, "Three"]]) {
    const { token } = await owner.post("invite", { id, name: n, email: n + "@x.zm" });
    assert.ok(token); assert.equal((await p.post("accept", { token, password: PW })).ok, true);
    assert.equal((await p.post("accept", { token, password: PW })).status, 410);
  }
  assert.match((await approve(owner, "open")).error, /ballot/);
  const positions = [
    { title: "President", candidates: [{ name: "A" }, { name: "B <b>" }] },
    { title: "Nursing Rep", only_group: "Nursing", candidates: [{ name: "C" }] }];
  assert.equal((await m2.post("saveballot", { id, positions })).status, 200);
  const rows = Array.from({ length: 60 }, (_, i) => ({ student_no: 2026001 + i, name: "S" + i, group: i % 2 ? "Nursing" : "Medicine", email: `S${i}@Students.example` }));
  const r = await m2.post("voters", { id, rows: [...rows, { student_no: "", name: "bad" }] });
  assert.equal(r.saved, 60); assert.equal(r.skippedCount, 1);
  assert.equal((await pub.post("voters", { id, rows })).status, 401);
});

test("opening needs two people, and a change cancels approvals", async () => {
  assert.equal((await owner.post("approve", { id, action: "open", password: "wrong password" })).status, 403);
  assert.deepEqual(await approve(owner, "open"), { status: 200, done: false, have: 1, need: 2 });
  assert.equal((await approve(owner, "open")).done, false, "same person twice is still one");
  await m2.post("removevoter", { id, student_no: "2026060" });
  assert.equal((await approve(m3, "open")).done, false, "change cancelled the first approval");
  assert.equal((await approve(owner, "open")).done, true);
  slug = (await owner.get("manage&id=" + id)).slug;
  assert.match((await m2.post("voters", { id, rows: [{ student_no: "999999", name: "Ghost" }] })).error, /locked/);
  assert.match((await m2.post("saveballot", { id, positions: [{ title: "x", candidates: [{ name: "y" }] }] })).error, /locked/);
  assert.match((await owner.post("invite", { id, name: "Z", email: "z@x.zm" })).error, /locked/);
});

test("voting rules", async () => {
  assert.match((await voter("1234567")).error, /not on/);
  const v = await voter("2026001"), b = await v.get("ballot");
  assert.deepEqual(b.positions.map((p) => p.title), ["President"], "Medicine does not see the Nursing position");
  const all = (await pub.get("election&e=" + slug)).ballot, [pres, rep] = all;
  assert.match((await v.post("vote", { choices: {} })).error, /abstain/);
  assert.match((await v.post("vote", { choices: { [pres.id]: rep.candidates[0].id } })).error, /not a candidate/);
  assert.match((await v.post("vote", { choices: { [pres.id]: null, [rep.id]: rep.candidates[0].id } })).error, /cannot vote for/);
  const jar = { ...v.jar }, good = { choices: { [pres.id]: pres.candidates[0].id } };
  const tries = await Promise.all(Array.from({ length: 10 }, () => { const c = new Person(); c.jar = { ...jar }; return c.post("vote", good); }));
  assert.equal(tries.filter((t) => t.receipt).length, 1, "ten at once, one counted");
  assert.match((await voter("2026001")).error, /already voted/);
  assert.equal((await pub.post("vote", good)).status, 401);
  const forged = new Person(); forged.jar.eb_voter = jar.eb_voter.slice(0, -3) + "abc";
  assert.equal((await forged.post("vote", good)).status, 401);
  assert.equal((await pub.post("code", { e: slug, student_no: "2026003" }, { origin: "http://evil" })).status, 403);

  const g = new Person(); const { test_code } = await g.post("code", { e: slug, student_no: "2026009" });
  const wrong = test_code === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) assert.ok((await g.post("verify", { e: slug, student_no: "2026009", code: wrong })).error);
  assert.ok((await g.post("verify", { e: slug, student_no: "2026009", code: test_code })).error, "locked after five wrong tries");

  await Promise.all(Array.from({ length: 20 }, async (_, i) => {
    const s = await voter(String(2026011 + i)), bal = (await s.get("ballot")).positions;
    const choices = Object.fromEntries(bal.map((p) => [p.id, p.title === "President" ? (i < 12 ? p.candidates[1].id : null) : p.candidates[0].id]));
    assert.ok((await s.post("vote", { choices })).receipt);
  }));
});

test("results stay hidden until closed and published by two people", async () => {
  assert.equal((await owner.get("manage&id=" + id)).results, null);
  assert.equal((await approve(owner, "publish")).status, 400);
  await approve(owner, "extend"); assert.equal((await approve(m2, "extend")).done, true);
  const late = await voter("2026050");
  await approve(owner, "close"); assert.equal((await approve(m2, "close")).done, true);
  const bal = (await late.get("ballot")).positions;
  assert.match((await late.post("vote", { choices: Object.fromEntries(bal.map((p) => [p.id, null])) })).error, /closed/);
  assert.match((await approve(owner, "open")).error, /already opened/);
  assert.equal((await pub.get("election&e=" + slug)).results, null);
  await approve(m3, "publish"); assert.equal((await approve(m2, "publish")).done, true);
  const e = await pub.get("election&e=" + slug), [p, r] = e.results;
  assert.deepEqual([p.candidates.map((c) => c.votes), p.abstain, r.candidates[0].votes, r.abstain], [[1, 12], 8, 10, 0]);
  const b = await pub.get("board&e=" + slug);
  assert.deepEqual([b.receipts.length, b.voted, b.ballots], [21, 21, 21]);
  assert.equal(e.fingerprint.length, 64);
});

test("tampering with the log shows", async () => {
  assert.equal((await owner.get("manage&id=" + id)).log.intact, true);
  await q("update audit set message = 'changed' where id = (select min(id) from audit)");
  assert.equal((await owner.get("manage&id=" + id)).log.intact, false);
});

test("official voting cannot open without email, but nominations can", async () => {
  const eid = (await owner.post("create", { union_name: "TSU", institution: "T", title: "Official", is_test: false })).id;
  const inv = await owner.post("invite", { id: eid, name: "Two", email: "two@x.zm" }); assert.equal(inv.token, null);
  await owner.post("saveballot", { id: eid, positions: [{ title: "P", candidates: [{ name: "A" }] }] });
  await owner.post("voters", { id: eid, rows: [{ student_no: "2026001", name: "S", email: "s@students.example" }] });
  assert.match((await owner.post("approve", { id: eid, action: "open", password: PW })).error, /Email is not set up/);
  assert.equal((await owner.post("stage", { id: eid, listed: true, noms_open: true })).status, 200);
  assert.equal((await owner.post("testmail", {})).status, 502); assert.equal((await m3.get("manage&id=" + eid)).status, 403);
});

test("official voting emails the code and never shows it", async () => {
  process.env.RESEND_API_KEY = "k"; process.env.MAIL_FROM = "eBallot <vote@x.example>";
  const real = globalThis.fetch, sent = []; let busy = 1;
  globalThis.fetch = async (url, o) => { if (busy-- > 0) return new Response("{}", { status: 429 }); sent.push([url, JSON.parse(o.body)]); return new Response('{"id":"1"}'); };
  try {
    const eid = (await owner.get("me")).elections.find((e) => e.title === "Official").id;
    for (const p of [owner, m2]) assert.equal((await p.post("approve", { id: eid, action: "open", password: PW })).status, 200);
    const e = (await owner.get("manage&id=" + eid)).slug, v = new Person();
    assert.deepEqual(await v.post("code", { e, student_no: "2026001" }), { status: 200, sent_to: "s•••@students.example" }); assert.equal(sent.length, 1);
    assert.equal((await v.post("verify", { e, student_no: "2026001", code: sent[0][1].text.slice(0, 6) })).ok, true); assert.ok((await v.get("ballot")).positions);
    globalThis.fetch = async () => new Response("{}", { status: 500 }); assert.equal((await v.post("code", { e, student_no: "2026001" })).status, 502);
  } finally { globalThis.fetch = real; delete process.env.RESEND_API_KEY; }
});

test("council posts: province, district and two-seat positions", async () => {
  await q("delete from rate_limits"); // the tests above used up the 12 approvals allowed per 15 minutes
  id = (await owner.post("create", { union_name: "TSU", institution: "NACOSU", title: "Council", is_test: true })).id;
  await owner.post("invite", { id, name: "Two", email: "two@x.zm" });
  const C = (...n) => n.map((name) => ({ name }));
  const positions = [{ title: "Chairperson", candidates: C("A", "B") }, { title: "Committee", only_group: "Lusaka", seats: 2, candidates: C("C", "D", "E") },
    { title: "District Coordinator", only_group: "Lusaka/Lusaka", candidates: C("F", "G") }, { title: "Kafue Coordinator", only_group: "Lusaka / Kafue", candidates: C("H") }];
  assert.equal((await owner.post("saveballot", { id, positions })).status, 200);
  await owner.post("voters", { id, rows: [["L1", "Lusaka", "Lusaka"], ["L2", "Lusaka", "Lusaka"], ["K1", "Lusaka", "Kafue"], ["S1", "Southern", "Choma"]].map(([n, group, subgroup]) => ({ student_no: "V-" + n, name: n, group, subgroup })) });
  await approve(owner, "open"); assert.equal((await approve(m2, "open")).done, true);
  slug = (await owner.get("manage&id=" + id)).slug;
  const see = async (n) => { const v = await voter("V-" + n); return [v, (await v.get("ballot")).positions]; };
  const [l1, b1] = await see("L1"), [l2, b2] = await see("L2"), [k1, bk] = await see("K1"), [s1, bs] = await see("S1");
  assert.deepEqual([b1, bk, bs].map((b) => b.map((p) => p.title[0]).join("")), ["CCD", "CCK", "C"]);
  const pick = (b, ...idx) => ({ choices: Object.fromEntries(b.map((p, i) => [p.id, idx[i].map((k) => p.candidates[k].id)])) });
  assert.match((await l1.post("vote", pick(b1, [0], [0, 1, 2], [0]))).error, /Too many/);
  assert.match((await l1.post("vote", pick(b1, [0, 1], [0], [0]))).error, /Too many/);
  const c = b1[1].candidates[0].id, dup = pick(b1, [0], [0], [0]); dup.choices[b1[1].id] = [c, c];
  assert.match((await l1.post("vote", dup)).error, /not valid/);
  for (const [v, b] of [[l1, pick(b1, [0], [0, 1], [0])], [l2, pick(b2, [1], [1], [])], [k1, pick(bk, [0], [2, 1], [0])], [s1, pick(bs, [])]]) assert.ok((await v.post("vote", b)).receipt);
  for (const a of ["close", "publish"]) { await approve(owner, a); assert.equal((await approve(m2, a)).done, true); }
  const r = (await pub.get("election&e=" + slug)).results;
  assert.deepEqual(r.map((p) => [p.candidates.map((x) => x.votes).join(), p.abstain, p.seats]), [["2,1", 1, 1], ["1,3,1", 0, 2], ["1,0", 1, 1], ["1", 0, 1]]);
});

const signed = async (sn, pin = "7391") => { const v = new Person(), name = (await q("select name from voters v join elections e on e.id = v.election_id where e.slug = $1 and student_no = $2", [slug, sn.toUpperCase()]))[0].name, r = await v.post("enter", { e: slug, student_no: sn, name, pin }); assert.equal(r.error, undefined); return v; };
const coded = async (sn) => { const v = new Person(), c = await v.post("code", { e: slug, student_no: sn, purpose: "sign" }); assert.equal((await v.post("verify", { e: slug, student_no: sn, code: c.test_code, purpose: "sign" })).ok, true); return v; };
const D = [true, true, true, true], PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

test("nominations: rules, supporters, fee, receipt, decision, petition, ballot", async () => {
  await q("delete from rate_limits");
  id = (await owner.post("create", { institution: "Test University", title: "Union", is_test: true, union_name: "LEM-musu" })).id;
  await owner.post("invite", { id, name: "Two", email: "two@x.zm" });
  await owner.post("voters", { id, rows: Array.from({ length: 12 }, (_, i) => ({ student_no: "S-" + (10 + i), name: "Stu " + i, group: "Nursing", year: i % 4 + 1 })) });
  assert.match((await owner.post("stage", { id, listed: true, noms_open: true })).error, /posts/);
  const posts = [{ title: "President", min_year: 3, need_support: 2, fee: 500 }, { title: "Secretary", min_year: 1, need_support: 1 }, { title: "Treasurer" }];
  assert.equal((await owner.post("saveballot", { id, posts: true, positions: posts })).status, 200);
  slug = (await owner.get("manage&id=" + id)).slug;
  assert.equal((await pub.get("election&e=" + slug)).status, 404, "hidden until shown");
  assert.equal((await owner.post("stage", { id, listed: true, noms_open: true })).status, 200);
  assert.equal((await pub.post("check", { e: slug, student_no: "S-10" })).registered, true, "students can check before voting opens");
  const a = await signed("S-10"), b = await signed("S-12"), c = await signed("S-13"), d = await signed("S-14");
  const P = (await b.get("mine")).posts;
  assert.match((await a.post("nominate", { photo: PHOTO, position: P[0].id, manifesto: "m", declare: D })).error, /at least year 3/);
  assert.match((await b.post("nominate", { photo: PHOTO, position: P[0].id, manifesto: "m", declare: [true] })).error, /declarations/);
  assert.equal((await b.post("nominate", { photo: PHOTO, position: P[0].id, manifesto: "Clean water", declare: D })).ok, true);
  assert.match((await b.post("nominate", { photo: PHOTO, position: P[1].id, manifesto: "m", declare: D })).error, /already have/);
  const code = (await b.get("mine")).nom.code;
  assert.match((await b.post("sign", { code })).error, /own nomination/);
  assert.match((await b.post("submitnom")).error, /0 of 2/);
  await a.post("sign", { code }); assert.match((await a.post("sign", { code })).error, /already signed/); await c.post("sign", { code });
  assert.match((await b.post("submitnom")).error, /fee/);
  assert.equal((await pub.post("sign", { code })).status, 401);
  await owner.post("rules", { id, rows: [{ id: P[0].id, fee: 900, need_support: 2, min_year: 3 }] });
  assert.equal((await b.post("pay", { method: "Airtel Money", phone: "0977123456" })).ok, true);
  assert.match((await b.post("pay", { method: "Airtel Money", phone: "0977123456" })).error, /no fee/);
  const n = (await b.get("mine")).nom;
  assert.deepEqual([n.payment.amount, n.payment.practice, n.payment.payer_end], [500, true, "456"], "a later fee change does not apply");
  assert.match(n.payment.receipt_no, /^LEMMUSU\/NF\/\d{4}\/0001$/);
  assert.equal((await b.post("submitnom")).ok, true);
  assert.match((await owner.post("build", { id })).error, /duly nominated/);
  assert.equal((await m3.post("decidenom", { nom: n.id, ok: true })).status, 400, "not on this commission");
  assert.match((await owner.post("decidenom", { nom: n.id, ok: false, reason: "" })).error, /reason/);
  assert.equal((await owner.post("decidenom", { nom: n.id, ok: true })).ok, true);
  await d.post("nominate", { photo: PHOTO, position: P[1].id, manifesto: "Open books", declare: D });
  await a.post("sign", { code: (await d.get("mine")).nom.code }); await d.post("submitnom");
  const dn = (await d.get("mine")).nom; await m2.post("decidenom", { nom: dn.id, ok: true });
  assert.match((await owner.post("saveballot", { id, posts: true, positions: posts })).error, /cannot be replaced/);
  assert.match((await owner.post("clearvoters", { id })).error, /cannot be cleared/);
  assert.match((await owner.post("removevoter", { id, student_no: "S-12" })).error, /cannot be removed/);
  assert.equal((await a.post("petition", { nom: dn.id, grounds: "They have an open case with the union." })).ok, true);
  assert.match((await approve(owner, "open")).error, /Build the ballot/);
  await owner.post("build", { id });
  assert.match((await approve(owner, "open")).error, /petition/i);
  const pt = (await owner.get("manage&id=" + id)).petitions[0];
  assert.equal((await owner.post("decidepetition", { petition: pt.id, uphold: true, note: "Case confirmed" })).ok, true);
  const list = (await pub.get("noms&e=" + slug)).list;
  assert.deepEqual(list.map((x) => x.status), ["approved", "rejected"]); assert.equal("reason" in list[1], false);
  assert.match((await b.post("nominate", { photo: PHOTO, position: P[1].id, manifesto: "m", declare: D })).error, /not open/);
  await approve(owner, "open"); assert.equal((await approve(m2, "open")).done, true);
  const e = await pub.get("election&e=" + slug);
  assert.deepEqual([e.ballot.map((p) => p.title), e.empty], [["President"], ["Secretary", "Treasurer"]]);
});

test("USSD and paper ballots cannot be used to vote twice", async () => {
  const no = (await owner.get("manage&id=" + id)).ussd_code, u = async (...t) => (await pub.post("ussd", { text: t.join("*") })).text;
  const P = "7391", s = await coded("S-15"), weak = await signed("S-15");
  assert.equal((await weak.post("pin", { pin: P })).status, 403, "a nomination PIN cannot be turned into a voting PIN"); assert.equal((await weak.get("ballot")).status, 401);
  assert.match((await s.post("pin", { pin: "1234" })).error, /harder/); assert.equal((await s.post("pin", { pin: P })).ok, true);
  assert.match(await u(""), /election number/); assert.match(await u(no), /student number/); assert.match(await u(no, "S-15"), /PIN/);
  assert.match(await u(no, "S-15", "0000"), /Wrong PIN/); assert.match(await u(no, "S-15", P), /1\/1 President\n1\. Stu 2/);
  assert.match(await u(no, "S-15", P, "9"), /not a choice/); assert.match(await u(no, "S-15", P, "1"), /President: Stu 2/);
  assert.match(await u(no, "S-15", P, "1", "1"), /Receipt: [A-Z0-9-]{14}/); assert.match(await u(no, "S-15", P, "1", "1"), /already voted/);
  assert.match((await voter("S-15")).error, /already voted/);
  const g = await coded("S-16"); await g.post("pin", { pin: P });
  for (let i = 0; i < 6; i++) await u(no, "S-16", "0001"); assert.match(await u(no, "S-16", P), /no voting PIN/);
  const open = await voter("S-17"); // holds a ballot on screen
  assert.equal((await owner.post("paper", { id, student_no: "S-17" })).ok, true);
  const bal = (await open.get("ballot")).positions;
  assert.match((await open.post("vote", { choices: { [bal[0].id]: null } })).error, /paper ballot/);
  assert.match((await owner.post("paper", { id, student_no: "S-15" })).error, /already voted/); assert.match((await owner.post("paper", { id, student_no: "S-17" })).error, /already has/);
  assert.deepEqual([(await owner.post("printballots", { id, n: 50 })).start, (await owner.post("printballots", { id, n: 5 })).start], [1, 51]);
  process.env.USSD_KEY = "k".repeat(20);
  const gw = (key) => handle(new Request("http://x/api?r=ussdgw&key=" + key, { method: "POST", body: new URLSearchParams({ text: "", sessionId: "1" }) }));
  assert.equal((await gw("no")).status, 403); assert.match(await (await gw("k".repeat(20))).text(), /^CON NACOSU/);
  const b = await pub.get("board&e=" + slug); assert.deepEqual([b.receipts.length, b.voted, b.ballots], [1, 1, 1]);
});

test("accreditation: apply, approve, check, revoke", async () => {
  const f = { e: slug, cat: "AG", name: "Agent A", org: "Stu 2", id_type: "NRC", id_no: "123456/78/1", phone: "0977000000", photo: PHOTO, agree: true };
  assert.match((await pub.post("apply", { ...f, photo: "javascript:1" })).error, /photo/); assert.match((await pub.post("apply", { ...f, agree: false })).error, /Code of Conduct/);
  const { code } = await pub.post("apply", f); assert.match(code, /^ACC-/); assert.match((await pub.post("apply", f)).error, /already has/);
  assert.equal((await pub.get("acc&code=" + code)).name, "Agent A");
  const a = (await owner.get("manage&id=" + id)).accs[0]; assert.equal((await pub.get("accphoto&id=" + a.id)).status, 401); assert.equal((await owner.get("accphoto&id=" + a.id)).photo, PHOTO);
  assert.equal((await m3.post("decideacc", { acc: a.id, to: "approved" })).status, 400); assert.equal((await owner.post("decideacc", { acc: a.id, to: "approved" })).ok, true);
  const k = (await owner.get("manage&id=" + id)).accs[0]; assert.equal(k.acc_no, "LEMMUSU/EC/AG/0001");
  const byNo = await pub.get("acc&e=" + slug + "&no=" + encodeURIComponent(k.acc_no.toLowerCase())); assert.deepEqual([byNo.valid, byNo.photo, byNo.ver], [true, undefined, undefined], "a printed number alone does not reveal the photo");
  assert.equal((await pub.get("acc&ver=" + k.ver)).photo, PHOTO);
  await owner.post("decideacc", { acc: a.id, to: "revoked" }); assert.equal((await pub.get("acc&ver=" + k.ver)).valid, false);
});

test("council: own union must endorse, one endorsement per union", async () => {
  await q("delete from rate_limits");
  id = (await owner.post("create", { institution: "NACOSU", title: "Council 2", is_test: true, kind: "council", union_name: "NACOSU" })).id;
  const U = [["U1a", "UNZA"], ["U1b", "UNZA"], ["U2", "CBU"], ["U2b", "CBU"], ["U3", "MU"]];
  const vr = await owner.post("voters", { id, rows: U.map(([n, union], i) => ({ student_no: "C-" + n, name: n, group: i === 4 ? "Central" : "Lusaka", union })) }); assert.equal(vr.saved, 5);
  await owner.post("saveballot", { id, posts: true, positions: [{ title: "Chairperson", need_support: 1 }, { title: "Coordinator", only_group: "Central", need_support: 0 }] });
  { const r = await owner.post("stage", { id, listed: true, noms_open: true }); assert.equal(r.error, undefined); } slug = (await owner.get("manage&id=" + id)).slug;
  const [a, b, c, d, e] = await Promise.all(U.map(([n]) => signed("C-" + n)));
  const P = (await e.get("mine")).posts; assert.equal((await a.get("mine")).posts.length, 1); assert.match((await a.post("nominate", { photo: PHOTO, position: P[1].id, manifesto: "m", declare: D })).error, /cannot stand/);
  await a.post("nominate", { photo: PHOTO, position: P[0].id, manifesto: "m", declare: D }); const code = (await a.get("mine")).nom.code;
  await c.post("sign", { code }); assert.match((await d.post("sign", { code })).error, /union has already/);
  assert.match((await a.post("submitnom")).error, /own union/); await b.post("sign", { code }); assert.equal((await a.post("submitnom")).ok, true);
});

test("official fees are confirmed by the commission, and references are used once", async () => {
  await q("delete from rate_limits"); {
    id = (await owner.post("create", { institution: "T", title: "Real", is_test: false, union_name: "R" })).id;
    await owner.post("voters", { id, rows: ["1", "2"].map((n) => ({ student_no: "R-0" + n, name: "R" + n })) });
    await owner.post("saveballot", { id, posts: true, positions: [{ title: "P", fee: 100 }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug;
    const who = []; for (const n of ["R-01", "R-02"]) { const v = await signed(n); await v.post("nominate", { photo: PHOTO, position: (await v.get("mine")).posts[0].id, manifesto: "m", declare: D }); who.push(v); }
    const pay = { method: "MTN MoMo", phone: "0966000111", reference: "TX123" };
    assert.match((await who[0].post("pay", { ...pay, reference: "" })).error, /reference/);
    for (const v of who) { await v.post("pay", pay); assert.equal((await v.get("mine")).nom.payment, null); assert.match((await v.post("submitnom")).error, /fee/); }
    const [x, y] = [(await who[0].get("mine")).nom.id, (await who[1].get("mine")).nom.id];
    assert.match((await m3.post("confirmfee", { nom: x })).error, /commission members/); assert.match((await owner.post("confirmfee", { nom: x })).receipt_no, /0001$/);
    assert.match((await owner.post("confirmfee", { nom: y })).error, /already used/); assert.equal((await owner.post("refusefee", { nom: y })).ok, true); assert.equal((await who[1].get("mine")).nom.claim, null);
    await who[0].post("submitnom"); await owner.post("decidenom", { nom: x, ok: true }); await owner.post("refusefee", { nom: y }); await owner.post("build", { id }); await owner.post("invite", { id, name: "Two", email: "two@x.zm" });
    assert.match((await approve(owner, "open")).error, /petition period/);
  }
});

test("nomination sign-in: name must match, and the first PIN is kept", async () => {
  await q("delete from rate_limits"); id = (await owner.post("create", { institution: "T", title: "Names", is_test: false, union_name: "N" })).id;
  await owner.post("voters", { id, rows: [{ student_no: "N-1", name: "Mulenga, Chanda Grace" }] }); await owner.post("saveballot", { id, posts: true, positions: [{ title: "P" }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug;
  const go = (name, pin, v = new Person()) => v.post("enter", { e: slug, student_no: "n-1", name, pin });
  for (const n of ["", "Chanda", "Grace Banda", "Mulenga Chanda Phiri"]) assert.match((await go(n, "4821")).error, /do not match/);
  assert.match((await go("Chanda Mulenga", "12")).error, /4 to 8/); assert.match((await go("Chanda Mulenga", "1111")).error, /harder/);
  assert.equal((await go("chanda MULENGA", "4821")).first, true); assert.match((await go("Chanda Mulenga", "4822")).error, /Wrong PIN/); assert.equal((await go("Grace Mulenga", "4821")).first, false);
  for (let i = 0; i < 8; i++) await go("Chanda Mulenga", "0000"); assert.equal((await go("Chanda Mulenga", "4821")).status, 429);
  assert.equal((await pub.post("resetpin", { id, student_no: "N-1" })).status, 401); assert.equal((await owner.post("resetpin", { id, student_no: "N-1" })).name, "Mulenga, Chanda Grace"); assert.equal((await go("Chanda Mulenga", "5930")).first, true);
});

test("candidate photos: needed, private until submitted, then on the ballot", async () => {
  await q("delete from rate_limits"); id = (await owner.post("create", { institution: "T", title: "Photos", is_test: true, union_name: "P" })).id; await owner.post("invite", { id, name: "Two", email: "two@x.zm" });
  await owner.post("voters", { id, rows: [{ student_no: "P-1", name: "Pa Pb" }, { student_no: "P-2", name: "Pc Pd" }] }); await owner.post("saveballot", { id, posts: true, positions: [{ title: "P" }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug;
  const v = await signed("P-1"), other = await signed("P-2"), raw = (who, n, t = "") => handle(new Request(`http://x/api?r=photo&n=${n}&v=${t}`, { headers: { cookie: Object.entries(who.jar).map(([k, c]) => k + "=" + c).join("; ") } }));
  const ask = { position: (await v.get("mine")).posts[0].id, manifesto: "m", declare: D };
  assert.match((await v.post("nominate", ask)).error, /photo/); assert.match((await v.post("nominate", { ...ask, photo: "data:image/svg+xml;base64,AAAA" })).error, /photo/);
  assert.equal((await v.get("mine")).nom, null); assert.equal((await v.post("nominate", { ...ask, photo: PHOTO })).ok, true);
  const n = (await v.get("mine")).nom; assert.ok(n.pic); assert.deepEqual([(await raw(pub, n.id)).status, (await raw(other, n.id)).status, (await raw(v, n.id)).status, (await raw(owner, n.id)).status], [401, 401, 200, 200]);
  await v.post("myphoto", { photo: PHOTO }); const m = (await v.get("mine")).nom; assert.notEqual(m.pic, n.pic); await v.post("submitnom");
  const r = await raw(pub, n.id, m.pic); assert.equal(r.headers.get("content-type"), PHOTO.slice(5, PHOTO.indexOf(";"))); assert.match(r.headers.get("cache-control"), /public/); assert.match((await raw(pub, n.id, "old")).headers.get("cache-control"), /no-store/);
  assert.match((await v.post("myphoto", { photo: PHOTO })).error, /no longer/); assert.equal((await other.post("nomphoto", { nom: n.id, photo: PHOTO })).status, 401); assert.equal((await m2.post("nomphoto", { nom: n.id, photo: PHOTO })).ok, true);
  await owner.post("decidenom", { nom: n.id, ok: true }); await owner.post("build", { id }); for (const p of [owner, m2]) assert.equal((await approve(p, "open")).error, undefined);
  const c = (await pub.get("election&e=" + slug)).ballot[0].candidates[0]; assert.equal(c.nom, n.id); assert.equal((await raw(pub, c.nom, c.pic)).status, 200); assert.match((await owner.post("nomphoto", { nom: n.id, photo: PHOTO })).error, /locked/);
});

test("password reset: one use, signs out others, cancels approvals, and is logged", async () => {
  await q("delete from rate_limits"); assert.equal((await pub.post("forgot", { email: "two@x.zm" })).status, 503);
  process.env.RESEND_API_KEY = "k"; const real = globalThis.fetch, sent = []; globalThis.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return new Response("{}"); };
  try {
    assert.deepEqual(await pub.post("forgot", { email: "nobody@x.zm" }), await pub.post("forgot", { email: "TWO@x.zm" })); assert.deepEqual(sent.map((m) => m.to), [["two@x.zm"]]);
    const token = sent[0].text.match(/#\/reset\/(\S+)/)[1], n = new Person(), eid = (await owner.post("create", { institution: "T", title: "Reset", is_test: true, union_name: "R" })).id; await owner.post("invite", { id: eid, name: "Two", email: "two@x.zm" });
    await q("insert into approvals (election_id, admin_id, action) select $1, id, 'open' from admins where email = 'two@x.zm'", [eid]); assert.deepEqual((await owner.get("me")).elections.find((e) => e.id === eid).todo.approve, ["open"]);
    assert.match((await n.post("reset", { token, password: "short" })).error, /10 char/); assert.equal((await n.post("reset", { token: token + "x", password: "new-long-password" })).status, 410);
    assert.equal((await n.post("reset", { token, password: "new-long-password" })).ok, true); assert.equal((await n.get("me")).name, "Two"); assert.equal((await n.post("reset", { token, password: "new-long-password" })).status, 410);
    assert.equal((await m2.get("me")).status, 401, "the old device is signed out"); assert.equal((await pub.post("login", { email: "two@x.zm", password: PW })).status, 401);
    const g = await owner.get("manage&id=" + eid); assert.equal(g.approvals.length, 0); assert.ok(g.log.intact && g.log.entries.some((l) => /Password reset/.test(l.message)));
    assert.equal((await n.post("password", { old: "new-long-password", password: PW })).ok, true); assert.equal((await n.get("me")).name, "Two"); m2.jar = n.jar;
  } finally { globalThis.fetch = real; delete process.env.RESEND_API_KEY; }
});

test("candidate profiles and the to-do list", async () => {
  await q("delete from rate_limits"); id = (await owner.post("create", { institution: "T", title: "Prof", is_test: true, union_name: "P" })).id;
  await owner.post("voters", { id, rows: [{ student_no: "Q-1", name: "Qa Qb" }] }); await owner.post("saveballot", { id, posts: true, positions: [{ title: "P" }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug;
  const v = await signed("Q-1"), todo = async () => (await owner.get("me")).elections.find((e) => e.id === id).todo; assert.deepEqual(await todo(), { noms: 0, fees: 0, money: 0, petitions: 0, accs: 0, approve: [] });
  assert.match((await v.post("nominate", { photo: PHOTO, position: (await v.get("mine")).posts[0].id, manifesto: "m", about: "x".repeat(1501), declare: D })).error || "", /1,500/);
  const n = (await v.get("mine")).nom || (await v.post("nominate", { photo: PHOTO, position: (await v.get("mine")).posts[0].id, manifesto: "m", declare: D }), (await v.get("mine")).nom);
  assert.equal((await v.post("myabout", { about: "Line one\n\n\n\nLine two" })).ok, true); assert.equal((await pub.get("cand&n=" + n.id)).status, 404, "private until submitted");
  await v.post("submitnom"); const c = await pub.get("cand&n=" + n.id); assert.equal(c.about, "Line one\n\nLine two"); assert.equal(JSON.stringify(c).includes("Q-1"), false, "no student number"); assert.match((await v.post("myabout", { about: "late" })).error, /no longer/); assert.equal((await todo()).noms, 1);
});

test("a whole campus on one internet address is not blocked", async () => {
  await q("delete from rate_limits"); id = (await owner.post("create", { institution: "T", title: "Campus", is_test: true, union_name: "C" })).id;
  await owner.post("voters", { id, rows: Array.from({ length: 700 }, (_, i) => ({ student_no: "K" + (1000 + i), name: "S" + i })) }); await owner.post("stage", { id, listed: true, noms_open: false }); slug = (await owner.get("manage&id=" + id)).slug;
  const r = await Promise.all(Array.from({ length: 700 }, (_, i) => pub.post("check", { e: slug, student_no: "K" + (1000 + i) }))); assert.ok(r.every((x) => x.registered));
});

test("mobile money: approved, refused, lost replies, fake messages, late money", async () => {
  await q("delete from rate_limits"); const real = globalThis.fetch, bank = {}; let mode = "ok", seen = [];
  // A pretend pawaPay that follows its published rules.
  globalThis.fetch = async (url, o) => {
    const u = new URL(url); seen.push([o.method, u.host, o.headers.authorization]); if (mode === "down") throw new Error("down"); const J = (d, status = 200) => new Response(JSON.stringify(d), { status });
    if (o.method === "POST") { const b = JSON.parse(o.body); assert.match(b.amount, /^[1-9]\d*$/); assert.match(b.customerMessage, /^[a-zA-Z0-9 ]{4,22}$/); assert.match(b.payer.accountDetails.phoneNumber, /^260\d{9}$/);
      if (mode === "reject") return J({ depositId: b.depositId, status: "REJECTED", failureReason: { failureCode: "INVALID_PHONE_NUMBER" } }); if (mode === "auth") return J({ status: "REJECTED", failureReason: { failureCode: "AUTHENTICATION_ERROR" } }, 401);
      bank[b.depositId] = { depositId: b.depositId, status: "PROCESSING", amount: b.amount + ".00", currency: "ZMW" }; if (mode === "lost") throw new Error("timeout"); return J({ depositId: b.depositId, status: "ACCEPTED" }); }
    const d = bank[u.pathname.split("/").pop()]; return J(d ? { status: "FOUND", data: d } : { status: "NOT_FOUND" });
  };
  try {
    const make = async (is_test) => { id = (await owner.post("create", { institution: "T", title: "Money", is_test, union_name: "PAY" })).id; await owner.post("voters", { id, rows: [1, 2, 3].map((n) => ({ student_no: "M-" + n, name: "Pay" + n + " Er" })) }); await owner.post("saveballot", { id, posts: true, positions: [{ title: "P", fee: 500 }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug; };
    const cand = async (n) => { const v = await signed("M-" + n); await v.post("nominate", { photo: PHOTO, position: (await v.get("mine")).posts[0].id, manifesto: "m", declare: D }); return v; }, go = { method: "MTN MoMo", phone: "0763 456 789" };
    const last = async () => (await q("select * from deposits order by created_at desc limit 1"))[0], later = () => q("update deposits set checked_at = null, created_at = created_at - interval '5 minutes'"), cb = (d, more) => pub.post("paycb", { depositId: d.id, status: "COMPLETED", amount: "500", ...more });
    await make(true); let v = await cand(1); assert.equal((await v.get("mine")).election.pay_now, false); assert.match((await v.post("paynow", go)).error, /not available/);
    process.env.PAWAPAY_TOKEN = "tok"; assert.equal((await v.get("mine")).election.pay_now, true); assert.match((await v.post("paynow", { ...go, phone: "12345" })).error, /Zambian/); assert.match((await v.post("paynow", { ...go, method: "Bank deposit" })).error, /network/);
    assert.equal((await v.post("paynow", go)).ok, true); assert.deepEqual(seen[0], ["POST", "api.sandbox.pawapay.io", "Bearer tok"]); assert.match((await v.post("paynow", go)).error, /already waiting/); assert.match((await v.post("withdraw")).error, /still waiting/); assert.match((await v.post("pay", { method: "MTN MoMo", phone: "0763456789" })).error, /still being checked/);
    let d = await last(); await cb(d); assert.equal((await v.get("mine")).nom.payment, null, "a message saying COMPLETED is not believed");
    bank[d.id].status = "COMPLETED"; bank[d.id].providerTransactionId = "TX9"; await later(); await Promise.all([cb(d), cb(d), cb(d), v.get("mine")]); await later(); await cb(d);
    let n = (await v.get("mine")).nom; assert.deepEqual([n.payment.amount, n.payment.reference, n.payment.practice, n.payment.payer_end], [500, "TX9", true, "789"]); assert.equal((await q("select count(*)::int n from payments where election_id = $1", [id]))[0].n, 1); assert.equal((await v.post("submitnom")).ok, true);
    v = await cand(2); mode = "reject"; assert.match((await v.post("paynow", go)).error, /not right for the network/); mode = "auth"; assert.match((await v.post("paynow", go)).error, /not working/); mode = "ok";
    await v.post("paynow", go); d = await last(); bank[d.id].status = "FAILED"; bank[d.id].failureReason = { failureCode: "INSUFFICIENT_BALANCE" }; await later(); n = (await v.get("mine")).nom; assert.deepEqual([n.payment, n.deposit.status], [null, "failed"]); assert.match(n.deposit.reason, /not enough money/);
    await q("delete from rate_limits"); mode = "lost"; assert.equal((await v.post("paynow", go)).ok, true, "a lost reply stays pending"); mode = "down"; await later(); assert.equal((await v.get("mine")).nom.deposit.status, "pending"); mode = "ok"; d = await last(); bank[d.id].status = "COMPLETED"; bank[d.id].amount = "5"; await later(); await cb(d);
    assert.equal((await v.get("mine")).nom.payment, null, "a wrong amount is not a paid fee"); assert.equal((await last()).status, "review"); assert.equal((await owner.get("me")).elections.find((e) => e.id === id).todo.money, 1); assert.equal((await owner.post("payhandled", { deposit: d.id, note: "Refunded" })).ok, true);
    v = await cand(3); await q("delete from rate_limits"); mode = "down"; await v.post("paynow", go); mode = "ok"; assert.equal((await v.get("mine")).nom.deposit.status, "pending"); await later(); assert.match((await v.get("mine")).nom.deposit.reason, /did not reach/); d = await last();
    assert.equal((await v.post("withdraw")).ok, true); bank[d.id] = { depositId: d.id, status: "COMPLETED", amount: "500", currency: "ZMW" }; await later(); await cb(d); assert.match((await last()).reason, /withdrawn before/); assert.equal((await owner.get("manage&id=" + id)).log.intact, true);
    // Test keys can never pay an official fee, and live keys are never used for practice.
    await q("delete from rate_limits"); await make(false); v = await cand(1); assert.equal((await v.get("mine")).election.pay_now, false); assert.match((await v.post("paynow", go)).error, /not available/); assert.match((await owner.post("payonline", { id, on: true })).error, /not connected/);
    process.env.PAWAPAY_MODE = "live"; assert.match((await v.post("paynow", go)).error, /not available/, "off until the commission turns it on"); assert.equal((await m3.post("payonline", { id, on: true })).status, 403); await owner.post("payonline", { id, on: true }); seen = []; assert.equal((await v.post("paynow", go)).ok, true); assert.equal(seen[0][1], "api.pawapay.io");
    d = await last(); bank[d.id].status = "COMPLETED"; await later(); n = (await v.get("mine")).nom; assert.deepEqual([n.payment.practice, n.payment.confirmed_by], [false, "pawaPay, automatically"]); await make(true); v = await cand(1); assert.equal((await v.get("mine")).election.pay_now, false);
  } finally { globalThis.fetch = real; delete process.env.PAWAPAY_TOKEN; delete process.env.PAWAPAY_MODE; }
});

test("MoneyWise: checkout page, paid, cancelled, started again, wrong amount, fake callbacks", async () => {
  await q("delete from rate_limits"); const real = globalThis.fetch, links = {}; let mode = "ok", seen = [], n = 0;
  // A pretend MoneyWise that follows its published payment-link API.
  globalThis.fetch = async (url, o) => {
    const u = new URL(url); seen.push([o.method, u.host + u.pathname, o.headers.authorization]); if (mode === "down") throw new Error("down"); const J = (d, status = 200) => new Response(JSON.stringify(d), { status });
    if (o.method === "POST") { const b = JSON.parse(o.body); if (mode === "auth") return J({ error: "Invalid API key" }, 401);
      assert.equal(b.product_id, "prod-1"); assert.equal(typeof b.amount, "number"); assert.match(b.customer_phone, /^\+260\d{9}$/); assert.ok(b.customer_name);
      const id = "link-" + ++n; links[id] = { id, amount: b.amount, currency: "ZMW", status: "ACTIVE", reference: null, url: "https://moneywise.blueopus.cloud/pl/tok" + n }; return J(links[id], 201); }
    const l = links[decodeURIComponent(u.pathname.split("/").pop())]; return l ? J(l) : J({ error: "Not found" }, 404);
  };
  const make = async () => { id = (await owner.post("create", { institution: "T", title: "MoneyWise", is_test: false, union_name: "MW" })).id; await owner.post("voters", { id, rows: [1, 2, 3].map((k) => ({ student_no: "W-" + k, name: "Wise" + k + " Er" })) }); await owner.post("saveballot", { id, posts: true, positions: [{ title: "P", fee: 250 }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug; };
  const cand = async (k) => { const v = await signed("W-" + k); await v.post("nominate", { photo: PHOTO, position: (await v.get("mine")).posts[0].id, manifesto: "m", declare: D }); return v; };
  const last = async () => (await q("select * from deposits order by created_at desc limit 1"))[0], later = () => q("update deposits set checked_at = null"), go = { method: "MTN MoMo", phone: "0763 456 789" };
  try {
    await make(); let v = await cand(1); assert.equal((await v.get("mine")).election.pay_now, false);
    process.env.MONEYWISE_API_KEY = "mwp_live_test"; process.env.MONEYWISE_PRODUCT_ID = "prod-1"; process.env.PAWAPAY_TOKEN = "tok";
    let mine = await v.get("mine"); assert.deepEqual([mine.election.pay_now, mine.election.pay_provider], [false, "moneywise"], "off until the commission turns it on");
    await owner.post("payonline", { id, on: true }); assert.equal((await v.get("mine")).election.pay_now, true);
    assert.match((await v.post("paynow", { ...go, method: "Bank deposit" })).error, /how you will pay/); assert.match((await v.post("paynow", { ...go, phone: "123" })).error, /Zambian/);
    let r = await v.post("paynow", go); assert.equal(r.url, "https://moneywise.blueopus.cloud/pl/tok1"); assert.deepEqual(seen.at(-1), ["POST", "moneywise.blueopus.cloud/api/v1/payment-links", "Bearer mwp_live_test"]);
    let d = await last(); assert.deepEqual([d.provider, d.ext_id, d.status, d.amount], ["moneywise", "link-1", "pending", 250]); assert.equal((await v.get("mine")).nom.deposit.ext_url, r.url);
    assert.match((await v.post("paynow", go)).error, /already waiting/);
    await pub.post("mwcb", { id: "link-1", status: "PAID" }); assert.equal((await v.get("mine")).nom.payment, null, "a callback saying PAID is not believed");
    links["link-1"].status = "PAID"; links["link-1"].reference = "REF-1"; await later(); await Promise.all([pub.post("mwcb", { id: "link-1" }), pub.post("mwcb", { data: { id: "link-1" } }), v.get("mine")]);
    let nm = (await v.get("mine")).nom; assert.deepEqual([nm.payment.amount, nm.payment.reference, nm.payment.practice, nm.payment.confirmed_by, nm.payment.method], [250, "REF-1", false, "MoneyWise, automatically", "MTN MoMo"]);
    assert.equal((await q("select count(*)::int n from payments where election_id = $1", [id]))[0].n, 1);
    // Started again, then paid on the old page anyway: it still counts.
    v = await cand(2); await v.post("paynow", { ...go, method: "Visa or Mastercard" }); d = await last(); assert.equal((await v.post("payrestart")).ok, true); assert.equal((await last()).status, "failed");
    links[d.ext_id].status = "PAID"; await later(); nm = (await v.get("mine")).nom; assert.equal(nm.payment.method, "Visa or Mastercard", "money paid on an abandoned page still counts");
    // Cancelled, wrong amount, MoneyWise refusing or down.
    v = await cand(3); await v.post("paynow", go); d = await last(); links[d.ext_id].status = "CANCELLED"; await later(); nm = (await v.get("mine")).nom; assert.deepEqual([nm.payment, nm.deposit.status], [null, "failed"]); assert.match(nm.deposit.reason, /cancelled/);
    await v.post("paynow", go); d = await last(); links[d.ext_id].status = "PAID"; links[d.ext_id].amount = 25; await later(); await v.get("mine");
    assert.equal((await v.get("mine")).nom.payment, null, "a wrong amount is not a paid fee"); assert.equal((await last()).status, "review"); assert.equal((await owner.post("payhandled", { deposit: d.id, note: "Refunded" })).ok, true);
    await q("delete from rate_limits"); mode = "auth"; assert.match((await v.post("paynow", go)).error, /not working/); mode = "down"; assert.match((await v.post("paynow", go)).error, /could not be opened/); mode = "ok"; assert.equal((await last()).status, "failed");
    // MoneyWise is real money: never for practice elections.
    await owner.post("create", { institution: "T", title: "Practice", is_test: true, union_name: "PR" }).then(async (p) => { id = p.id; await owner.post("voters", { id, rows: [{ student_no: "W-9", name: "Wise9 Er" }] }); await owner.post("saveballot", { id, posts: true, positions: [{ title: "P", fee: 5 }] }); await owner.post("stage", { id, listed: true, noms_open: true }); slug = (await owner.get("manage&id=" + id)).slug; });
    v = await cand(9); assert.equal((await v.get("mine")).election.pay_now, false); assert.match((await v.post("paynow", go)).error, /not available/);
  } finally { globalThis.fetch = real; delete process.env.MONEYWISE_API_KEY; delete process.env.MONEYWISE_PRODUCT_ID; delete process.env.PAWAPAY_TOKEN; }
});

test("observers see every action but no votes, codes, emails or student numbers", async () => {
  await q("delete from rate_limits"); id = (await owner.post("create", { institution: "T", title: "Watched", is_test: true, union_name: "W" })).id; await owner.post("invite", { id, name: "Two", email: "two@x.zm" });
  await owner.post("voters", { id, rows: Array.from({ length: 9 }, (_, i) => ({ student_no: "WX-70" + i, name: "Wa" + i + " Wb", group: i < 7 ? "Big" : "Solo" + i })) }); await owner.post("saveballot", { id, positions: [{ title: "P", candidates: [{ name: "SecretName" }, { name: "B" }] }] }); await owner.post("stage", { id, listed: true, noms_open: false }); slug = (await owner.get("manage&id=" + id)).slug;
  const ap = (cat, no) => pub.post("apply", { e: slug, cat, name: "Obs Er", org: "Org", id_type: "NRC", id_no: no, phone: "0977000000", photo: PHOTO, agree: true }), o1 = (await ap("OB", "111111/11/1")).code, md = (await ap("MD", "222222/22/1")).code;
  assert.equal((await pub.get("watch&code=" + o1)).status, 403, "not before approval"); for (const a of (await owner.get("manage&id=" + id)).accs) await owner.post("decideacc", { acc: a.id, to: "approved" }); assert.equal((await pub.get("watch&code=" + md)).status, 403, "not for media"); assert.equal((await pub.get("watch&code=")).status, 403);
  for (const p of [owner, m2]) assert.equal((await approve(p, "open")).error, undefined); await owner.post("paper", { id, student_no: "WX-701" }); const v = await voter("WX-702"), pos = (await v.get("ballot")).positions[0]; await v.post("vote", { choices: { [pos.id]: pos.candidates[0].id } });
  const w = await pub.get("watch&code=" + o1.toLowerCase()), raw = JSON.stringify(w); assert.deepEqual([w.counts.voted, w.counts.ballots, w.counts.receipts, w.counts.paper, w.log.intact], [1, 1, 1, 1, true]);
  for (const bad of ["WX-70", "two@x.zm", o1, md, "SecretName", "choices"]) assert.equal(raw.includes(bad), false, bad); assert.match(raw, /Paper ballot issued to •••01/); assert.deepEqual(w.turnout.map((t) => [t.name, t.registered]), [["Big", 7], ["Smaller groups", 2]]);
  await owner.post("decideacc", { acc: (await owner.get("manage&id=" + id)).accs.find((a) => a.cat === "OB").id, to: "revoked" }); assert.equal((await pub.get("watch&code=" + o1)).status, 403);
});

test("reminders: official and open only, once each, never to those who voted", async () => {
  await q("delete from rate_limits"); process.env.RESEND_API_KEY = "k"; const real = globalThis.fetch, sent = []; let bad = false; globalThis.fetch = async (u, o) => { if (bad) return new Response("{}", { status: 500 }); if (u.endsWith("batch")) sent.push(...JSON.parse(o.body).map((m) => m.to[0])); return new Response("{}"); };
  try {
    id = (await owner.post("create", { institution: "T", title: "Remind", is_test: false, union_name: "R" })).id; await owner.post("invite", { id, name: "Two", email: "two@x.zm" }); await owner.post("voters", { id, rows: Array.from({ length: 250 }, (_, i) => ({ student_no: "RM-" + (1000 + i), name: "S" + i, email: i === 249 ? "" : `r${i}@x.zm` })) }); await owner.post("saveballot", { id, positions: [{ title: "P", candidates: [{ name: "A" }] }] });
    assert.match((await owner.post("remind", { id, kind: "open" })).error, /not open/); for (const p of [owner, m2]) assert.equal((await approve(p, "open")).error, undefined); await q("update voters set has_voted = true where election_id = $1 and student_no = 'RM-1000'", [id]);
    assert.equal((await m3.post("remind", { id, kind: "open" })).status, 403); bad = true; assert.equal((await owner.post("remind", { id, kind: "open" })).status, 502); bad = false;
    const r = []; for (let i = 0; i < 4; i++) r.push(await owner.post("remind", { id, kind: "open" })); assert.deepEqual(r.map((x) => [x.sent, x.left]), [[100, 148], [100, 48], [48, 0], [0, 0]]); assert.equal(new Set(sent).size, 248); assert.equal(sent.length, 248); assert.equal(sent.includes("r0@x.zm"), false);
    assert.match((await owner.post("remind", { id, kind: "last" })).error, /last three hours/); await q("update elections set closes_at = now() + interval '2 hours' where id = $1", [id]); delete process.env.RESEND_API_KEY; process.env.GMAIL_USER = "a@gmail.com"; process.env.GMAIL_APP_PASSWORD = "p"; assert.match((await owner.post("remind", { id, kind: "last" })).error, /248 voters.*domain/);
  } finally { globalThis.fetch = real; delete process.env.RESEND_API_KEY; delete process.env.GMAIL_USER; delete process.env.GMAIL_APP_PASSWORD; }
});

test("translations need the owner's approval, and any change takes it away", async () => {
  assert.deepEqual(await pub.get("words"), { status: 200 }); assert.equal((await pub.post("words", { lang: "bem", data: { signin: "x" } })).status, 401); assert.match((await m2.post("words", { lang: "bem", data: { position: "no marks" } })).error, /Keep/);
  assert.equal((await m2.post("words", { lang: "bem", data: { signin: "Ingileni <b>", BAD: "x" } })).ok, true); assert.equal((await m2.post("words", { lang: "bem", data: { signin: "x" }, approve: true, checked_by: "Me Too" })).status, 403); assert.deepEqual((await pub.get("words")).bem.data, { signin: "Ingileni <b>" });
  assert.match((await owner.post("words", { lang: "bem", data: { signin: "y" }, approve: true })).error, /fluent/); await owner.post("words", { lang: "bem", data: { signin: "y" }, approve: true, checked_by: "B. Mwansa" }); assert.equal((await pub.get("words")).bem.approved, true); await m2.post("words", { lang: "bem", data: { signin: "z" } }); assert.equal((await pub.get("words")).bem.approved, false);
});

test("a backup can rebuild everything in an empty database", async () => {
  const B = await import("../lib/backup.js"), phrase = "maize lantern copper river nine"; await q("delete from rate_limits"); assert.equal((await m2.post("backupset", { password: PW, phrase })).status, 403); assert.match((await owner.post("backupset", { password: PW, phrase: "short" })).error, /16/); assert.equal((await owner.post("backupnow")).status, 400); assert.equal((await owner.post("backupset", { password: PW, phrase })).ok, true);
  process.env.RESEND_API_KEY = "k"; const real = globalThis.fetch, mail = []; globalThis.fetch = async (u, o) => { mail.push(JSON.parse(o.body)); return new Response("{}"); }; let file;
  try { assert.deepEqual([(await pub.get("cron")).made, (await pub.get("cron")).made], [true, false], "once a day, whoever calls it"); assert.deepEqual([mail.length, mail[0].to], [1, ["owner@x.zm"]]); file = Buffer.from(mail[0].attachments[0].content, "base64"); } finally { globalThis.fetch = real; delete process.env.RESEND_API_KEY; }
  assert.equal(file.includes("owner@x.zm"), false); assert.throws(() => B.unlock(file, phrase + "x"), /Wrong backup phrase/); const d = B.unlock(file, phrase), open = new Set(d.tables.elections.filter((e) => e.status === "open").map((e) => e.id)); assert.ok(open.size && d.tables.ballots.length && d.tables.ballots.every((b) => !open.has(b.election_id)), "open ballots are left out");
  const count = async () => Object.fromEntries(await Promise.all(B.TABLES.filter((t) => !["ballots", "receipts"].includes(t)).map(async (t) => [t, (await q(`select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from ${t} x`))[0]]))); await q("update backup_cfg set last_at = null, last_bytes = null, last_note = ''"); d.tables.backup_cfg[0] = { ...d.tables.backup_cfg[0], last_at: null, last_bytes: null, last_note: "" };
  await assert.rejects(B.restore(d), /not empty/); const before = await count(), done = (await q("select id from elections where status = 'published' limit 1"))[0].id, res = await owner.get("manage&id=" + done);
  await q(`truncate ${B.TABLES.join(", ")}, codes, approvals, rate_limits cascade`); await B.restore(d); assert.deepEqual(await count(), before); const a = await owner.get("manage&id=" + done); assert.deepEqual([a.results, a.fingerprint, a.log.intact], [res.results, res.fingerprint, res.log.intact]); assert.ok((await owner.get("manage&id=" + id)).log.intact);
  assert.ok((await owner.post("create", { institution: "T", title: "After", is_test: true, union_name: "A" })).id, "new records still work");
});

test("accreditation fees: set by the commission, paid after approval, card valid only once paid", async () => {
  await q("delete from rate_limits"); const real = globalThis.fetch, links = {}; let n = 0;
  globalThis.fetch = async (url, o) => { const u = new URL(url), J = (d, status = 200) => new Response(JSON.stringify(d), { status });
    if (o.method === "POST") { const b = JSON.parse(o.body); const k = "acc-link-" + ++n; links[k] = { id: k, amount: b.amount, currency: "ZMW", status: "ACTIVE", reference: null, url: "https://moneywise.blueopus.cloud/pl/a" + n }; return J(links[k], 201); }
    const l = links[decodeURIComponent(u.pathname.split("/").pop())]; return l ? J(l) : J({ error: "Not found" }, 404); };
  const make = async (is_test) => { const e = (await owner.post("create", { institution: "T", title: "Fees", is_test, union_name: "AF" })).id; await owner.post("voters", { id: e, rows: [{ student_no: "F-1", name: "Fee Payer" }] }); await owner.post("saveballot", { id: e, posts: true, positions: [{ title: "P" }] }); await owner.post("stage", { id: e, listed: true, noms_open: true }); return [e, (await owner.get("manage&id=" + e)).slug]; };
  const apply = async (s, cat, idno) => (await pub.post("apply", { e: s, cat, name: "Applicant " + idno, org: "Org", id_type: "NRC", id_no: idno, phone: "0977000000", photo: PHOTO, agree: true })).code;
  const approve = async (e, code) => { const a = (await owner.get("manage&id=" + e)).accs.find((x) => x.code === code); await owner.post("decideacc", { acc: a.id, to: "approved" }); return a.id; };
  try {
    const [e, s] = await make(false);
    assert.equal((await m2.post("accfees", { id: e, AG: 50 })).status, 403); assert.match((await owner.post("accfees", { id: e, AG: -1 })).error, /whole kwacha/);
    assert.equal((await owner.post("accfees", { id: e, AG: 50, OB: 20, MD: 0, EC: 99 })).ok, true); assert.deepEqual((await pub.get("election&e=" + s)).election?.acc_fees ?? (await owner.get("manage&id=" + e)).acc_fees, { AG: 50, OB: 20 });
    const agent = await apply(s, "AG", "FEE/1"), press = await apply(s, "MD", "FEE/2"), cop = await apply(s, "SC", "FEE/3");
    assert.equal((await pub.post("accpay", { code: agent, method: "Airtel Money", phone: "0977000000", reference: "X1" })).error, "There is no fee to pay.", "nothing to pay before approval");
    const ag = await approve(e, agent); await approve(e, press); await approve(e, cop);
    let me = await pub.get("acc&code=" + agent); assert.deepEqual([me.valid, me.unpaid, me.due], [false, true, 50], "approved but not paid is not valid");
    assert.equal((await pub.get("acc&code=" + press)).valid, true, "media is free here"); assert.equal((await pub.get("acc&code=" + cop)).valid, true, "security never pays");
    const k = (await owner.get("manage&id=" + e)).accs.find((x) => x.id === ag); assert.equal((await pub.get("acc&ver=" + k.ver)).valid, false); assert.equal((await pub.get("acc&ver=" + k.ver)).pay_info, undefined);
    assert.equal((await pub.get("watch&code=" + agent)).status, 403, "an unpaid agent cannot watch");
    // Paid another way: the commission checks the reference.
    assert.equal((await pub.post("accpay", { code: agent, method: "Airtel Money", phone: "0977000000", reference: "AF-REF-1" })).ok, true); assert.equal((await pub.get("acc&code=" + agent)).claim.reference, "AF-REF-1");
    assert.equal((await m3.post("confirmaccfee", { acc: ag })).status, 400);
    const { receipt_no } = await owner.post("confirmaccfee", { acc: ag }); assert.match(receipt_no, /^AF\/AF\/\d{4}\/0001$/);
    me = await pub.get("acc&code=" + agent); assert.deepEqual([me.valid, me.unpaid, me.payment.amount], [true, false, 50]); assert.equal((await pub.get("acc&ver=" + k.ver)).valid, true);
    assert.match((await owner.post("confirmaccfee", { acc: ag })).error, /already paid/);
    // A second observer reuses the same reference: refused.
    const ob = await apply(s, "OB", "FEE/4"), obId = await approve(e, ob); await pub.post("accpay", { code: ob, method: "MTN MoMo", phone: "0966000000", reference: "af-ref-1" });
    assert.match((await owner.post("confirmaccfee", { acc: obId })).error, /already used/); assert.equal((await owner.post("refuseaccfee", { acc: obId })).ok, true); assert.equal((await pub.get("acc&code=" + ob)).claim, null);
    // Online through MoneyWise.
    process.env.MONEYWISE_API_KEY = "mwp_live_test"; process.env.MONEYWISE_PRODUCT_ID = "prod-1"; await owner.post("payonline", { id: e, on: true });
    assert.equal((await pub.get("acc&code=" + ob)).election.pay_now, true);
    const r = await pub.post("accpaynow", { code: ob, method: "Airtel Money", phone: "0977 123 456" }); assert.match(r.url, /^https:\/\/moneywise/);
    const dep = (await q("select * from deposits where acc_id = $1", [obId]))[0]; assert.deepEqual([dep.amount, dep.nom_id, dep.status], [20, null, "pending"]);
    links[dep.ext_id].status = "PAID"; links[dep.ext_id].reference = "MW-9"; await q("update deposits set checked_at = null");
    me = await pub.get("acc&code=" + ob); assert.deepEqual([me.valid, me.payment.reference, me.payment.confirmed_by], [true, "MW-9", "MoneyWise, automatically"]);
    // Practice elections record a practice payment straight away.
    const [e2, s2] = await make(true); await owner.post("accfees", { id: e2, AG: 10 }); const pc = await apply(s2, "AG", "FEE/5"); await approve(e2, pc);
    await pub.post("accpay", { code: pc, method: "Airtel Money", phone: "0970000000" }); me = await pub.get("acc&code=" + pc); assert.deepEqual([me.valid, me.payment.practice], [true, true]);
    const rec = await owner.get("archive&id=" + e); assert.equal(rec.acc_payments.length, 2);
  } finally { globalThis.fetch = real; delete process.env.MONEYWISE_API_KEY; delete process.env.MONEYWISE_PRODUCT_ID; }
});

test("deleting an election: owner only, record first, never while voting, a note is kept", async () => {
  const list = async () => (await owner.get("me")).elections, all = await list(), pick = (st) => all.find((e) => e.status === st && !e.voting);
  const done = pick("published"), live = all.find((e) => e.voting); assert.ok(done && live, "the earlier tests left a published and an open election");
  assert.equal((await m2.get("archive&id=" + done.id)).status, 403); assert.equal((await m2.post("delelection", { id: done.id, password: PW, word: "DELETE" })).status, 403);
  assert.match((await owner.post("delelection", { id: done.id, password: PW, word: "DELETE" })).error, /Download the election record first/);
  const rec = await owner.get("archive&id=" + done.id), before = await owner.get("manage&id=" + done.id);
  assert.deepEqual([rec.results, rec.fingerprint, rec.log.intact], [before.results, before.fingerprint, true]); assert.ok(rec.log.entries.length > 5 && rec.log.head && rec.register.total > 0);
  assert.match(rec.log.entries.at(-1).message, /record downloaded/);
  assert.equal((await owner.post("delelection", { id: done.id, password: "wrong wrong wrong", word: "DELETE" })).status, 403);
  assert.match((await owner.post("delelection", { id: done.id, password: PW, word: "delete" })).error, /DELETE/);
  await owner.get("archive&id=" + live.id); assert.match((await owner.post("delelection", { id: live.id, password: PW, word: "DELETE" })).error, /Voting has started/);
  const slug2 = (await owner.get("manage&id=" + done.id)).slug;
  assert.equal((await owner.post("delelection", { id: done.id, password: PW, word: "DELETE" })).ok, true);
  assert.equal((await list()).some((e) => e.id === done.id), false); assert.equal((await pub.get("election&e=" + slug2)).status, 404);
  for (const t of ["positions", "voters", "nominations", "payments", "audit", "ballots", "members"]) assert.equal((await q(`select count(*)::int n from ${t} where ${t === "nominations" || t === "payments" ? "election_id" : "election_id"} = $1`, [done.id]))[0].n, 0, t);
  const note = (await owner.get("me")).deleted[0]; assert.deepEqual([note.title, note.deleted_by], [done.title, "Owner"]);
  const kept = (await q("select results, fingerprint, voters from deleted_elections where id = $1", [done.id]))[0]; assert.deepEqual([kept.fingerprint, kept.voters], [rec.fingerprint, rec.register.total]);
  for (const e of (await list()).filter((x) => x.status === "draft")) { await owner.get("archive&id=" + e.id); const r = await owner.post("delelection", { id: e.id, password: PW, word: "DELETE" }); assert.ok(r.ok || /payment/.test(r.error), r.error); }
  assert.equal((await m2.get("me")).deleted, undefined, "only the owner sees deleted elections");
});
