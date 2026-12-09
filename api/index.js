// The only server function. Every call is /api?r=<route>.
import { q, one } from "../lib/db.js";
import { ussd } from "../lib/ussd.js";
import { sendCode, sendTest, sendReset, sendBackup, sendReminders, bulkReady, mailReady } from "../lib/mail.js";
import * as backup from "../lib/backup.js";
import * as sec from "../lib/security.js";
import * as money from "../lib/pay.js";

const fail = (message, status = 400, more) => { throw Object.assign(new Error(message), { status, more }); };
const text = (v, label, max = 120, min = 1) => {
  const s = String(v ?? "").trim().replace(/\s+/g, " ");
  if (s.length < min) fail(`Enter ${label}.`);
  if (s.length > max) fail(`${label[0].toUpperCase() + label.slice(1)} is too long.`);
  return s;
};
const email = (v) => { const s = text(v, "an email address", 200).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail("Enter a valid email address."); return s; };
const password = (v) => { const s = String(v ?? ""); if (s.length < 10) fail("Use a password of at least 10 characters."); if (s.length > 200) fail("That password is too long."); return s; };
const studentNo = (v) => { const s = String(v ?? "").trim().toUpperCase(); if (!/^[A-Z0-9/-]{3,30}$/.test(s)) fail("Enter a valid student number."); return s; };
const uuid = (v) => { if (!/^[0-9a-f-]{36}$/i.test(String(v))) fail("Not found.", 404); return v; };
// With OWNER_EMAIL and OWNER_PASSWORD (and optionally OWNER_NAME) in the settings, the owner account is created
// automatically on first use, so nobody needs the set-up screen. Once an owner exists these settings are ignored,
// so a password changed in the app is never overwritten. Without them, the set-up screen and SETUP_KEY work as before.
let ownerReady = false;
async function ensureOwner() {
  const { OWNER_EMAIL: em, OWNER_PASSWORD: pw, OWNER_NAME: nm } = process.env;
  if (ownerReady || !em || !pw) return;
  if (!(await one("select 1 from admins where is_owner"))) {
    let row;
    try { row = [email(em), text(nm || "Owner", "the owner's name"), await sec.hashPassword(password(pw))]; }
    catch (e) { fail("The OWNER_ settings are not valid: " + e.message, 503); }
    await q("insert into admins (email, name, pass, is_owner) values ($1,$2,$3,true) on conflict do nothing", row);
  }
  ownerReady = true;
}
const limit = async (key, n, seconds) => { if (!(await one("select hit($1,$2,$3) ok", [key, n, seconds])).ok) fail("Too many tries. Wait a while and try again.", 429); };

// A whole campus, or one mobile network, can share a single internet address. So the limit per address grows with the register.
const crowds = new Map();
async function crowd(key, e, x) {
  let c = crowds.get(e.id); if (!c || c.at < Date.now() - 60000) crowds.set(e.id, c = { at: Date.now(), n: (await one("select count(*)::int n from voters where election_id = $1", [e.id])).n });
  await limit(`${key}:${e.id}:${x.ip}`, Math.max(600, c.n * 3), 600);
}
const int = (v, label, max) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > max) fail(`${label} must be a whole number from 0 to ${max}.`); return n; };
const image = (v, max, label) => { const s = String(v || ""); if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s)) fail(`Add ${label}.`); if (s.length > max) fail("That picture is too large."); return s; };
const CATS = ["AG", "OB", "MD", "EC", "SC", "UM"], PAY = ["Airtel Money", "MTN MoMo", "Zamtel Money", "Bank deposit"];
const VOTER = 15 * 60, STUDENT = 30 * 60, ADMIN = 8 * 3600;
const cookie = (name, value, age) => `${name}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.VERCEL ? "; Secure" : ""}`;

// An approved accreditation with a fee still to pay, found by the applicant's reference.
async function accToPay(code) {
  return await one("select c.id, c.due, c.code, c.name, c.election_id, e.is_test, true as acc from accreditations c join elections e on e.id = c.election_id where c.code = $1 and c.status = 'approved' and c.due > 0 and e.status in ('draft','open') and not exists (select 1 from acc_payments where acc_id = c.id)", [String(code || "").trim().toUpperCase()]) || fail("There is no fee to pay.");
}
async function findElection(slug) {
  const e = await one(`select id, slug, institution, title, is_test, status, closes_at, ended_at, published_at, results, fingerprint, kind, union_name, logo, listed, noms_open, petition_days, pay_info, ussd_code, acc_fees,
    (status = 'open' and now() < closes_at) as voting from elections where slug = $1 and (status <> 'draft' or listed)`, [String(slug || "")]);
  return e || fail("Election not found.", 404);
}
const ballotFor = (electionId, group, sub = "", all = false) => q(`select p.id, p.title, p.seats, p.only_group, p.fee, p.need_support, p.min_year, p.active,
   (select json_agg(json_build_object('id', c.id, 'name', c.name, 'detail', c.detail, 'nom', m.id, 'pic', m.pic) order by c.ord) from candidates c left join nominations m on m.id = c.nom_id where c.position_id = p.id) as candidates
   from positions p where p.election_id = $1 and (p.active or $4) and ($2::text is null or p.only_group is null or p.only_group in ($2, $2 || ' / ' || $3::text)) order by p.ord`, [electionId, group, sub, all]);
// A group of one or two people would show who has voted, so those are added together.
const turnout = (id) => q(`select case when n < 3 then 'Smaller groups' else g end as name, sum(n)::int as registered, sum(v)::int as voted
   from (select group_name g, count(*) n, count(*) filter (where has_voted) v from voters where election_id = $1 group by 1) t group by 1, (n < 3) order by (n < 3), 1`, [id]);
// What an observer may read in the log: every action, without email addresses, student numbers or secret codes.
const veil = (l) => ({ at: l.at, actor: /^Nomination (opened|withdrawn)/.test(l.message) ? "A candidate" : l.actor, message: l.message.replace(/([^\s@]{1,2})[^\s@]*@(\S+)/g, "$1•••@$2").replace(/\bACC-[A-Z0-9]+/g, "ACC-•••").replace(/\bNOM-[A-Z0-9]*([A-Z0-9]{2})\b/g, "NOM-•••$1").replace(/((?:issued to|PIN reset for|Register: removed) )\S*?(\S{0,2})$/, "$1•••$2") });
const WATCH = ["OB", "AG", "EC", "UM"];
async function runBackup() {
  const o = await one("select email from admins where is_owner"), b = await backup.build(), note = `${b.elections} elections, ${b.voters} registered voters.${b.photos ? "" : " Photos were left out because the file was too large."} Ballots of an election that is still open are never included.`;
  await sendBackup(o.email, { name: b.name, data: b.file }, note); await q("update backup_cfg set last_at = now(), last_bytes = $1, last_note = $2", [b.file.length, note]); return b;
}

async function admin(x) {
  const t = sec.open("admin", x.cookies.eb_admin);
  const a = t && await one("select id, name, email, is_owner, pass from admins where id = $1 and pass is not null", [t.id]);
  if (!a || t.v !== stamp(a.pass)) fail("Please sign in.", 401); // a new password signs out every other device
  return { id: a.id, name: a.name, email: a.email, is_owner: a.is_owner };
}
async function member(x, id) {
  const a = await admin(x);
  const m = await one("select 1 from members where election_id = $1 and admin_id = $2", [uuid(id), a.id]);
  if (!m && !a.is_owner) fail("You are not on this commission.", 403);
  return { ...a, is_member: !!m };
}
async function student(x) {
  const t = sec.open("student", x.cookies.eb_student) || fail("Please sign in with your student number.", 401);
  const v = await one("select * from voters where id = $1", [t.id]) || fail("You are not on the register.", 401);
  return { ...v, strong: t.strong === true }; // strong = signed in with a code, not just the nomination PIN
}
const NOM = `select m.id, m.pic, m.about, m.code, m.status, m.reason, m.manifesto, m.due, m.claim, m.created_at, m.submitted_at, m.decided_at, p.title, p.only_group, p.need_support, p.min_year,
  v.name, v.student_no, v.group_name, v.subgroup, v.year, v.union_name, (support_of(m.id)).own, (support_of(m.id)).n as signed,
  (select row_to_json(y) from (select receipt_no, amount, method, reference, payer_end, practice, confirmed_by, at from payments where nom_id = m.id) y) as payment
  from nominations m join positions p on p.id = m.position_id join voters v on v.id = m.voter_id`;
// A card is valid once approved, in date and, where there is a fee, paid.
const ACCVALID = "(status = 'approved' and valid_until > now() and (due = 0 or exists (select 1 from acc_payments y where y.acc_id = accreditations.id)))";
const ACC = "id, code, cat, name, org, status, acc_no, ver, valid_until, created_at, decided_at, due, " + ACCVALID + " as valid, (status = 'approved' and due > 0 and not exists (select 1 from acc_payments y where y.acc_id = accreditations.id)) as unpaid";
const about = (v) => { const t = String(v || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(); if (t.length > 1500) fail("Keep your message under 1,500 characters."); return t; };
const savePhoto = (id, photo) => q("update nominations set photo = $1, pic = $2 where id = $3", [photo, sec.receiptCode().slice(0, 9), id]);
// A candidate's photo, as a picture. Public once the nomination is submitted. Before that, only its owner and the commission.
async function photo(x) {
  const m = await one("select m.photo, m.pic, m.status, m.voter_id, m.election_id, (e.status <> 'draft' or e.listed) as seen from nominations m join elections e on e.id = m.election_id where m.id = $1", [uuid(x.p.get("n"))]);
  if (!m || !m.photo) fail("Not found.", 404);
  const open = m.seen && (m.status === "submitted" || m.status === "approved"), me = sec.open("student", x.cookies.eb_student);
  if (!open && !(me && me.id === m.voter_id)) await member(x, m.election_id);
  const [, type, data] = m.photo.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/);
  return new Response(Buffer.from(data, "base64"), { headers: { "content-type": type, "x-content-type-options": "nosniff", "cache-control": open && m.pic === x.p.get("v") ? "public, max-age=86400, s-maxage=300" : "private, no-store" } });
}
const setup = (id, a, kind, data) => one("select save_setup($1,$2,$3,$4::jsonb) r", [id, a.id, kind, JSON.stringify(data)]).then((r) => r.r);
const stamp = (pass) => sec.mac("stamp:" + pass).slice(0, 12);
const signIn = async (x, a) => x.set.push(cookie("eb_admin", sec.sign("admin", { id: a.id, v: stamp((await one("select pass from admins where id = $1", [a.id])).pass) }, ADMIN), ADMIN));

// What is waiting for this commission member ($1).
const TODO = `case when not exists (select 1 from members m where m.election_id = e.id and m.admin_id = $1) then null else json_build_object(
  'noms', (select count(*) from nominations n where n.election_id = e.id and n.status = 'submitted' and e.status = 'draft'),
  'fees', (select count(*) from nominations n where n.election_id = e.id and n.status = 'collecting' and n.claim is not null and not exists (select 1 from payments y where y.nom_id = n.id)),
  'money', (select count(*) from deposits d where d.election_id = e.id and d.status = 'review'),
  'petitions', (select count(*) from petitions t join nominations n on n.id = t.nom_id where n.election_id = e.id and n.status = 'approved' and t.outcome is null and e.status = 'draft'),
  'accs', (select count(*) from accreditations c where c.election_id = e.id and c.status = 'pending' and e.status in ('draft','open')),
  'approve', (select coalesce(json_agg(distinct p.action), '[]') from approvals p where p.election_id = e.id and p.at > now() - interval '1 hour' and p.admin_id <> $1 and not exists (select 1 from approvals z where z.election_id = e.id and z.action = p.action and z.admin_id = $1 and z.at > now() - interval '1 hour'))) end as todo`;
const pages = new Map();
async function publicPage(x) {
  const e = await findElection(x.p.get("e"));
  return { ...e, ballot: e.status === "draft" ? [] : await ballotFor(e.id, null), empty: (await q("select title from positions where election_id = $1 and not active order by ord", [e.id])).map((p) => p.title), turnout: await turnout(e.id),
      paper: (await one("select count(*)::int n from voters where election_id = $1 and paper", [e.id])).n };
}
const GET = {
  async elections() {
    if (!(await one("select 1 from admins where is_owner"))) fail("This system has not been set up yet.", 503, { setup: true });
    return q(`select slug, institution, title, is_test, status, closes_at, kind, noms_open, union_name, (status = 'open' and now() < closes_at) as voting
      from elections where status <> 'draft' or listed order by (status = 'open' and now() < closes_at) desc, created_at desc limit 500`);
  },
  // Public list of nominations. Reasons for rejection stay with the candidate and the commission.
  async noms(x) {
    const e = await findElection(x.p.get("e"));
    const list = await q(`select m.id, m.pic, m.code, m.status, m.manifesto, m.decided_at, p.title, p.only_group, v.name, v.group_name, v.year, v.union_name,
      (select count(*)::int from petitions t where t.nom_id = m.id) petitions, (m.status = 'approved' and now() < m.decided_at + make_interval(days => $2)) can_petition
      from nominations m join positions p on p.id = m.position_id join voters v on v.id = m.voter_id where m.election_id = $1 and m.status in ('submitted','approved','rejected') order by p.ord, v.name`, [e.id, e.petition_days]);
    return { title: e.title, institution: e.institution, is_test: e.is_test, draft: e.status === "draft", days: e.petition_days, list };
  },
  // The signed-in student's own page: what they can stand for, and their nomination.
  async mine(x) {
    const v = await student(x), e = await one("select id, slug, kind, institution, title, union_name, logo, is_test, status, noms_open, petition_days, pay_info, ussd_code, pay_online, (status = 'open' and now() < closes_at) as voting from elections where id = $1", [v.election_id]);
    const mineq = NOM + " where m.voter_id = $1 order by m.created_at desc limit 1"; let nom = await one(mineq, [v.id]);
    if (nom && nom.due && !nom.payment) { await money.settleFor("nom", nom.id); nom = await one(mineq, [v.id]); nom.deposit = await one("select method, payer_end, amount, status, reason, provider, ext_url, created_at from deposits where nom_id = $1 order by created_at desc limit 1", [nom.id]); }
    e.pay_now = money.canPay(e); e.pay_provider = money.provider();
    return { election: e, me: { name: v.name, student_no: v.student_no, group: v.group_name, subgroup: v.subgroup, year: v.year, union: v.union_name, strong: v.strong, has_pin: !!v.ussd_pin, can_pin: !v.has_voted && !v.paper },
      posts: e.noms_open ? (await ballotFor(e.id, v.group_name, v.subgroup, true)).map(({ candidates, ...p }) => p) : [], nom };
  },
  // A card opened from its QR code (secret part in the link), or checked by its printed number (name only).
  async acc(x) {
    await limit("acc:" + x.ip, 120, 600);
    const ver = x.p.get("ver"), no = x.p.get("no"), code = x.p.get("code");
    const a = ver ? await one(`select ${ACC}, photo, election_id from accreditations where ver = $1`, [ver.toUpperCase()])
      : code ? await one(`select ${ACC}, photo, election_id from accreditations where code = $1`, [code.trim().toUpperCase()])
      : no ? await one(`select cat, name, org, status, acc_no, valid_until, ${ACCVALID} as valid, (status = 'approved' and due > 0 and not exists (select 1 from acc_payments y where y.acc_id = accreditations.id)) as unpaid, election_id from accreditations where upper(acc_no) = $1 and election_id = $2`, [no.trim().toUpperCase(), (await findElection(x.p.get("e"))).id]) : null;
    if (!a) fail("No accreditation matches. The ID may be fake.", 404);
    const { election_id, ...card } = a, election = await one("select slug, institution, title, union_name, logo, is_test, pay_online, pay_info from elections where id = $1", [election_id]);
    if (!code) { delete election.pay_info; delete election.pay_online; return { ...card, election }; }
    if (card.unpaid) { await money.settleFor("acc", card.id); Object.assign(card, await one(`select ${ACCVALID} as valid, (due > 0 and not exists (select 1 from acc_payments y where y.acc_id = accreditations.id)) as unpaid from accreditations where id = $1`, [card.id])); }
    const [payment, deposit, claim] = await Promise.all([one("select receipt_no, amount, method, reference, payer_end, practice, confirmed_by, at from acc_payments where acc_id = $1", [card.id]),
      one("select method, payer_end, amount, status, reason, provider, ext_url, created_at from deposits where acc_id = $1 order by created_at desc limit 1", [card.id]), one("select claim from accreditations where id = $1", [card.id]).then((r) => r.claim)]);
    election.pay_now = money.canPay(election); election.pay_provider = money.provider(); delete election.pay_online;
    return { ...card, payment, deposit, claim, election };
  },
  async election(x) {
    // Everyone sees the same page, so on a busy day it is worked out once every few seconds, not for every visitor.
    const key = String(x.p.get("e")), c = pages.get(key); if (process.env.VERCEL && c && c.at > Date.now() - 4000) return c.data;
    const data = publicPage(x); if (process.env.VERCEL) { if (pages.size > 200) pages.clear(); pages.set(key, { at: Date.now(), data }); data.catch(() => pages.delete(key)); } return data;
  },
  // For accredited observers, agents and officials. The reference on their application is their key.
  async watch(x) {
    await limit("watch:" + x.ip, 600, 600); const a = await one(`select name, cat, election_id, ${ACCVALID} as valid from accreditations where code = $1`, [String(x.p.get("code") || "").trim().toUpperCase()]);
    if (!a || !a.valid || !WATCH.includes(a.cat)) fail("This reference cannot open the observer page. It must be an approved observer, agent or official.", 403);
    const id = a.election_id, [e, groups, members, c, log, steps] = await Promise.all([one("select slug, title, institution, union_name, logo, is_test, status, closes_at, ended_at, quorum, fingerprint, (status = 'open' and now() < closes_at) as voting from elections where id = $1", [id]), turnout(id), q("select a.name, (a.pass is not null) joined from members m join admins a on a.id = m.admin_id where m.election_id = $1 order by 1", [id]),
      one("select (select count(*)::int from voters where election_id = $1) registered, (select count(*)::int from voters where election_id = $1 and has_voted) voted, (select count(*)::int from voters where election_id = $1 and paper) paper, (select count(*)::int from ballots where election_id = $1) ballots, (select count(*)::int from receipts where election_id = $1) receipts", [id]),
      one("select log_intact($1) intact, (select coalesce(json_agg(l), '[]') from (select at, actor, message from audit where election_id = $1 order by id desc limit 150) l) entries", [id]), q("select p.action, count(*)::int n from approvals p where p.election_id = $1 and p.at > now() - interval '1 hour' group by 1", [id])]);
    return { me: { name: a.name, cat: a.cat }, election: e, turnout: groups, members, counts: c, steps, log: { intact: log.intact, entries: log.entries.map(veil) }, at: new Date().toISOString() };
  },
  async words() { return Object.fromEntries((await q("select lang, data, checked_by, edited_by, approved_at is not null as approved from words")).map(({ lang, ...w }) => [lang, w])); },
  // Vercel calls this once a day. It does nothing if a backup was made recently, so it needs no secret.
  async cron() {
    if (!mailReady()) return { ok: true, made: false };
    await limit("cron", 3, 3600);
    const c = await one("update backup_cfg set last_note = 'Started' where last_at is null or last_at < now() - interval '20 hours' returning 1"); if (!c) return { ok: true, made: false };
    try { await runBackup(); return { ok: true, made: true }; } catch (e) { console.error("backup failed", e.message); await q("update backup_cfg set last_note = 'The last automatic backup failed'"); return { ok: false, made: false }; }
  },
  // One candidate's public profile.
  async cand(x) {
    const m = await one(`select m.id, m.pic, m.status, m.manifesto, m.about, p.title, v.name, v.group_name, v.year, v.union_name, m.election_id from nominations m join positions p on p.id = m.position_id join voters v on v.id = m.voter_id join elections e on e.id = m.election_id
      where m.id = $1 and m.status in ('submitted','approved') and (e.status <> 'draft' or e.listed)`, [uuid(x.p.get("n"))]) || fail("This candidate's page is not available.", 404);
    const { election_id, ...c } = m; return { ...c, election: await one("select slug, title, institution, logo, is_test, kind, (status = 'open' and now() < closes_at) as voting from elections where id = $1", [election_id]) };
  },
  async board(x) {
    const e = await findElection(x.p.get("e"));
    const [codes, v] = await Promise.all([
      q("select code from receipts where election_id = $1 order by code", [e.id]),
      one(`select (select count(*)::int from voters where election_id = $1 and has_voted) voted, (select count(*)::int from ballots where election_id = $1) ballots`, [e.id])]);
    return { title: e.title, institution: e.institution, is_test: e.is_test, receipts: codes.map((c) => c.code), voted: v.voted, ballots: v.ballots };
  },
  async ballot(x) {
    const t = sec.open("voter", x.cookies.eb_voter) || fail("Your sign-in has expired. Ask for a new code.", 401);
    const v = await one("select id, election_id, group_name, subgroup from voters where id = $1", [t.id]) || fail("You are not on the register.", 401);
    return { group: v.group_name, positions: await ballotFor(v.election_id, v.group_name, v.subgroup) };
  },
  async me(x) {
    const a = await admin(x);
    const list = await q(`select e.id, e.institution, e.title, e.status, e.is_test, e.kind, (e.status = 'open' and now() < e.closes_at) as voting, ${TODO} from elections e
      where $2 or exists (select 1 from members m where m.election_id = e.id and m.admin_id = $1) order by e.created_at desc`, [a.id, a.is_owner]);
    return { name: a.name, is_owner: a.is_owner, elections: list, mail: mailReady(), deleted: a.is_owner ? await q("select title, institution, status, deleted_at, deleted_by from deleted_elections order by deleted_at desc limit 50") : undefined, backup: a.is_owner ? await one("select set_at, last_at, last_bytes, last_note, (last_at is null or last_at < now() - interval '3 days') as stale from backup_cfg") : undefined };
  },
  async manage(x) {
    const id = x.p.get("id"), a = await member(x, id); await money.settleFor("election", id);
    const e = await one(`select id, slug, institution, title, is_test, quorum, status, closes_at, (status = 'open' and now() < closes_at) as voting, results, fingerprint, ended_at, kind, union_name, logo, listed, noms_open, petition_days, pay_info, pay_online, ballot_serial, ussd_code, acc_fees, ${TODO} from elections e where id = $2`, [a.id, id]) || fail("Not found.", 404);
    const [ballot, groups, members, approvals, reg, log, noms, petitions, accs, signers] = await Promise.all([
      ballotFor(id, null, "", true), turnout(id),
      q(`select a.name, a.email, (a.pass is not null) as accepted from members m join admins a on a.id = m.admin_id where m.election_id = $1 order by a.name`, [id]),
      q(`select p.action, a.name, (p.admin_id = $2) as mine from approvals p join admins a on a.id = p.admin_id where p.election_id = $1 and p.at > now() - interval '1 hour'`, [id, a.id]),
      one(`select count(*)::int as total, count(*) filter (where email is null)::int as no_email,
        (select coalesce(sum(n), 0)::int from (select count(*) n from voters where election_id = $1 and email is not null group by email having count(*) > 1) s) as shared from voters where election_id = $1`, [id]),
      one(`select log_intact($1) as intact, (select coalesce(json_agg(l), '[]') from (select at, actor, message from audit where election_id = $1 order by id desc limit 200) l) as entries`, [id]),
      q(NOM + " where m.election_id = $1 order by p.ord, v.name", [id]),
      q(`select t.id, t.nom_id, t.grounds, t.at, t.outcome, t.note, v.student_no from petitions t join nominations m on m.id = t.nom_id join voters v on v.id = t.voter_id where m.election_id = $1 order by t.at`, [id]),
      q(`select ${ACC}, id_type, right(id_no, 4) as id_end, phone, claim, (select row_to_json(y) from (select receipt_no, amount, method, reference, payer_end, practice, confirmed_by, at from acc_payments where acc_id = accreditations.id) y) as payment from accreditations where election_id = $1 order by created_at desc`, [id]),
      q("select s.nom_id, v.name, v.student_no, v.union_name from supporters s join nominations m on m.id = s.nom_id join voters v on v.id = s.voter_id where m.election_id = $1 order by v.name", [id])]);
    return { ...e, ballot, turnout: groups, members, approvals, register: reg, log, noms, petitions, accs, signers, pay_mode: money.payMode(), pay_provider: money.provider(), bulk: bulkReady(), deposits: await q("select d.id, d.nom_id, d.acc_id, d.amount, d.method, d.payer_end, d.status, d.reason, d.txid, d.created_at from deposits d where d.election_id = $1 and d.status in ('pending','review') order by d.created_at", [id]), is_member: a.is_member, is_owner: a.is_owner, mail: mailReady() };
  },
  // Everything about an election, for its record before it is deleted. Owner only.
  async archive(x) {
    const id = x.p.get("id"), a = await admin(x); if (!a.is_owner) fail("Only the system owner can do this.", 403);
    await one("select 1 from elections where id = $1", [uuid(id)]) || fail("Not found.", 404);
    await q("select add_log($1, $2, 'Election record downloaded by the system owner')", [id, a.name]);
    const e = await GET.manage(x);
    const [log, payments, empty, paper, acc_payments] = await Promise.all([
      one("select log_intact($1) as intact, (select hash from audit where election_id = $1 order by id desc limit 1) as head, (select coalesce(json_agg(l), '[]') from (select at, actor, message from audit where election_id = $1 order by id) l) as entries", [id]),
      q("select y.nom_id, y.receipt_no, y.amount, y.method, y.reference, y.payer_end, y.practice, y.confirmed_by, y.at from payments y where y.election_id = $1 order by y.at", [id]),
      q("select title from positions where election_id = $1 and not active order by ord", [id]).then((l) => l.map((p) => p.title)),
      one("select count(*)::int n from voters where election_id = $1 and paper", [id]).then((r) => r.n),
      q("select c.acc_no, c.name, c.cat, y.receipt_no, y.amount, y.method, y.reference, y.payer_end, y.practice, y.confirmed_by, y.at from acc_payments y join accreditations c on c.id = y.acc_id where y.election_id = $1 order by y.at", [id])]);
    await q("update elections set archived_at = now() where id = $1", [id]);
    return { ...e, log, payments, empty, paper, acc_payments, made_at: new Date().toISOString() };
  },
  async accphoto(x) { // commission only
    const a = await one("select election_id, photo from accreditations where id = $1", [uuid(x.p.get("id"))]) || fail("Not found.", 404);
    await member(x, a.election_id); return { photo: a.photo };
  },
  async registerlist(x) {
    const id = x.p.get("id"); await member(x, id);
    const s = String(x.p.get("s") || "").trim(), all = x.p.get("all") === "1";
    return q(`select student_no, name, group_name, subgroup, year, union_name, has_voted, paper, (email is not null) as has_email from voters
      where election_id = $1 and ($2 = '' or student_no ilike '%' || $2 || '%' or name ilike '%' || $2 || '%') order by ${all ? "group_name, name" : "student_no"} limit ${all ? 20000 : 40}`, [id, s.replace(/[%_\\]/g, "")]);
  },
};

const POST = {
  // First visit after deploying: creates the tables and the owner account. Works once.
  async setup(x, b) {
    const key = process.env.SETUP_KEY || "";
    if (key.length < 16) fail("SETUP_KEY is missing or shorter than 16 characters.", 503);
    if (!sec.same(b.key, key)) { await new Promise((r) => setTimeout(r, 1000)); fail("That set-up key is wrong.", 403); }
    const n = text(b.name, "your name"), em = email(b.email), pw = await sec.hashPassword(password(b.password));
    const a = await one("insert into admins (email, name, pass, is_owner) values ($1,$2,$3,true) on conflict do nothing returning id", [em, n, pw]);
    if (!a) fail("This system is already set up. Sign in instead.", 409);
    await signIn(x, a); return { ok: true };
  },
  async login(x, b) {
    const em = email(b.email);
    await limit("login:" + em, 8, 900); await limit("loginip:" + x.ip, 60, 900);
    const a = await one("select id, pass from admins where email = $1", [em]);
    if (!(await sec.checkPassword(b.password, a && a.pass))) fail("Wrong email or password.", 401);
    await signIn(x, a); return { ok: true };
  },
  async logout(x) { x.set.push(cookie("eb_admin", "", 0)); return { ok: true }; },
  async accept(x, b) {
    await limit("accept:" + x.ip, 30, 900);
    const pw = await sec.hashPassword(password(b.password));
    const a = await one(`update admins set pass = $1, invite_hash = null, invite_expires = null
      where invite_hash = $2 and invite_expires > now() and pass is null returning id`, [pw, sec.mac("invite:" + String(b.token || ""))]);
    if (!a) fail("This invitation has expired or was already used. Ask for a new one.", 410);
    await q("select add_log(m.election_id, a.name, 'Accepted commission invitation') from members m join admins a on a.id = m.admin_id join elections e on e.id = m.election_id where a.id = $1 and e.status = 'draft'", [a.id]);
    await signIn(x, a); return { ok: true };
  },
  async create(x, b) {
    const a = await admin(x); if (!a.is_owner) fail("Only the system owner can create elections.", 403);
    const inst = text(b.institution, "the institution"), title = text(b.title, "the election title");
    const slug = (title + " " + inst).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) + "-" + sec.receiptCode().slice(0, 4).toLowerCase();
    const kind = b.kind === "council" ? "council" : "union";
    const e = await one("insert into elections (slug, institution, title, is_test, kind, union_name, closes_at) values ($1,$2,$3,$4,$5,$6, now() + interval '14 days') returning id", [slug, inst, title, b.is_test !== false, kind, text(b.union_name, "the union's short name", 16).toUpperCase().replace(/[^A-Z0-9]/g, "")]);
    if (b.join !== false) await q("insert into members values ($1,$2)", [e.id, a.id]);
    await q("select add_log($1,$2,$3)", [e.id, a.name, `Election created (${b.is_test !== false ? "practice" : "official"})`]);
    return { id: e.id };
  },
  async settings(x, b) {
    const a = await member(x, b.id), t = new Date(b.closes_at), n = Number(b.quorum);
    if (isNaN(t) || t < Date.now()) fail("Set a closing time in the future.");
    if (![2, 3, 4, 5].includes(n)) fail("Approvals needed must be 2 to 5.");
    return setup(b.id, a, "settings", { closes_at: t.toISOString(), quorum: n });
  },
  async details(x, b) {
    const a = await member(x, b.id), d = { union_name: text(b.union_name, "the union's short name", 16).toUpperCase().replace(/[^A-Z0-9]/g, ""), pay_info: String(b.pay_info || "").trim().slice(0, 600), petition_days: int(b.petition_days, "Petition days", 60) };
    if (b.logo) d.logo = image(b.logo, 90000, "a logo");
    return setup(b.id, a, "details", d);
  },
  async testmail(x) { const a = await admin(x); await limit("testmail:" + a.id, 5, 900); await sendTest(a.email); return { sent_to: a.email }; },
  async stage(x, b) {
    const a = await member(x, b.id);
    return setup(b.id, a, "stage", { listed: !!b.listed, noms_open: !!b.noms_open });
  },
  async rules(x, b) {
    const a = await member(x, b.id); if (!Array.isArray(b.rows) || !b.rows.length) fail("No posts to save.");
    return setup(b.id, a, "rules", b.rows.map((r) => ({ id: uuid(r.id), fee: int(r.fee, "The fee", 999999), need_support: int(r.need_support, "Supporters", 5000), min_year: int(r.min_year, "Year of study", 9) })));
  },
  async build(x, b) { return setup(b.id, await member(x, b.id), "build", {}); },
  async password(x, b) {
    const a = await admin(x); await limit("pw:" + a.id, 8, 900);
    if (!(await sec.checkPassword(b.old, (await one("select pass from admins where id = $1", [a.id])).pass))) fail("Your current password is wrong.", 403);
    await q("update admins set pass = $1 where id = $2", [await sec.hashPassword(password(b.password)), a.id]); await signIn(x, a); return { ok: true };
  },
  async backupset(x, b) {
    const a = await admin(x); if (!a.is_owner) fail("Only the system owner can do this.", 403); await limit("backup:" + a.id, 10, 900);
    if (!(await sec.checkPassword(b.password, (await one("select pass from admins where id = $1", [a.id])).pass))) fail("Wrong password.", 403);
    const p = String(b.phrase || ""); if (p.length < 16 || new Set(p).size < 7) fail("Use a backup phrase of at least 16 characters, such as five unrelated words."); if (p === b.password) fail("Do not use your password as the backup phrase.");
    const k = backup.makeKey(p); await q("insert into backup_cfg (salt, pub) values ($1,$2) on conflict (one) do update set salt = excluded.salt, pub = excluded.pub, set_at = now()", [k.salt, k.pub]); return { ok: true };
  },
  async backupnow(x, b) {
    const a = await admin(x); if (!a.is_owner) fail("Only the system owner can do this.", 403); await limit("backup:" + a.id, 10, 900);
    if (b.email) { const r = await runBackup(); return { sent_to: a.email, bytes: r.file.length }; }
    const r = await backup.build(); if (r.file.length > 3e6) fail("This backup is too large to download here. Email it to yourself instead."); return { name: r.name, data: r.file.toString("base64") };
  },
  // Reminder emails, a part at a time. Nobody gets the same one twice.
  async remind(x, b) {
    const a = await member(x, b.id); if (!a.is_member) fail("Only commission members can do this.", 403); const last = b.kind === "last", col = last ? "rem_last" : "rem_open";
    const e = await one("select id, slug, title, institution, is_test, closes_at, (status = 'open' and now() < closes_at) as voting, closes_at < now() + interval '3 hours' as soon from elections where id = $1", [b.id]); if (e.is_test) fail("Practice elections do not send emails."); if (!e.voting) fail("Voting is not open."); if (last && !e.soon) fail("Send this one in the last three hours.");
    const who = `election_id = $1 and email is not null and not ${col} and not has_voted and not paper`, n = (await one(`select count(*)::int n from voters where ${who}`, [e.id])).n; if (!mailReady()) fail("Email is not set up."); if (!bulkReady() && n > 40) fail(`There are ${n} voters to email. Gmail would stop part way and block voting codes too. Connect a domain first.`);
    if (!n) return { sent: 0, left: 0 }; const first = !(await one(`select 1 from voters where election_id = $1 and ${col} limit 1`, [e.id]));
    const take = await q(`update voters set ${col} = true where id in (select id from voters where ${who} limit ${bulkReady() ? 100 : 8} for update skip locked) returning id, email`, [e.id]);
    try { await sendReminders(take.map((v) => v.email), { kind: last ? "last" : "open", title: e.title, institution: e.institution, link: `${x.origin}/#/e/${e.slug}`, closes: new Date(e.closes_at).toLocaleString("en-GB", { timeZone: "Africa/Lusaka", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) }); }
    catch (z) { if (bulkReady()) await q(`update voters set ${col} = false where id in (select (j#>>'{}')::uuid from jsonb_array_elements($1::jsonb) j)`, [JSON.stringify(take.map((v) => v.id))]); throw z; }
    if (first) await q("select add_log($1,$2,$3)", [e.id, a.name, `Reminder emails sent: ${last ? "voting closes soon" : "voting is open"}`]); return { sent: take.length, left: n - take.length };
  },
  // Translations: any commission member can correct the words. Only the owner can approve, and any change needs approval again.
  async words(x, b) {
    const a = await admin(x); if (!["bem", "nya", "toi", "loz"].includes(b.lang)) fail("Choose a language."); if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) fail("Nothing to save.");
    const d = {}; for (const [k, v] of Object.entries(b.data).slice(0, 80)) { if (!/^[a-z0-9]{2,12}$/.test(k)) continue; const t = String(v || "").replace(/\s+/g, " ").trim().slice(0, 300); if (t) d[k] = t; }
    const marks = { sentto: ["{x}"], position: ["{a}", "{b}"], upto: ["{n}"] }; for (const [k, m] of Object.entries(marks)) if (d[k] && m.some((t) => !d[k].includes(t))) fail(`Keep ${m.join(" and ")} in the line that has ${m.length > 1 ? "them" : "it"}.`);
    const ok = b.approve === true; if (ok && !a.is_owner) fail("Only the system owner can approve a language.", 403); const by = ok ? text(b.checked_by, "the name of the fluent speaker who checked it", 80, 3) : "";
    await q("insert into words values ($1,$2::jsonb,$3,$4, case when $5 then now() end) on conflict (lang) do update set data = excluded.data, edited_by = excluded.edited_by, checked_by = excluded.checked_by, approved_at = excluded.approved_at", [b.lang, JSON.stringify(d), a.name, by, ok]); return { ok: true };
  },
  // Forgotten password. The answer is the same whether or not the account exists.
  async forgot(x, b) {
    const em = email(b.email); await limit("forgotip:" + x.ip, 20, 3600); await limit("forgot:" + em, 4, 3600);
    if (!mailReady()) fail("Email is not set up, so passwords cannot be reset this way.", 503);
    const work = async () => {
      const token = sec.inviteToken(), a = await one("update admins set reset_hash = $1, reset_expires = now() + interval '1 hour' where email = $2 and pass is not null returning id", [sec.mac("reset:" + token), em]);
      if (a) await sendReset(em, `${x.origin}/#/reset/${token}`).catch(() => {});
    };
    await Promise.all([work(), new Promise((r) => setTimeout(r, process.env.VERCEL ? 3000 : 0))]); return { ok: true };
  },
  async reset(x, b) {
    await limit("reset:" + x.ip, 30, 900); const pw = await sec.hashPassword(password(b.password));
    const a = await one("update admins set pass = $1, reset_hash = null, reset_expires = null where reset_hash = $2 and reset_expires > now() and pass is not null returning id, name, email", [pw, sec.mac("reset:" + String(b.token || ""))]) || fail("This link has expired or was already used. Ask for a new one.", 410);
    // Other members can see it, and any approval given with the old password is cancelled.
    await q("delete from approvals where admin_id = $1", [a.id]); await q("select add_log(m.election_id, $2, 'Password reset by email. Pending approvals by this member were cancelled') from members m join elections e on e.id = m.election_id where m.admin_id = $1 and e.status <> 'published'", [a.id, a.name]);
    await q("delete from rate_limits where key = $1", ["login:" + a.email]); await signIn(x, a); return { ok: true };
  },
  async confirmfee(x, b) { const a = await admin(x); return { receipt_no: (await one("select confirm_fee($1,$2) r", [uuid(b.nom), a.id])).r }; },
  async refusefee(x, b) {
    const a = await admin(x), n = await one("select election_id, code from nominations where id = $1", [uuid(b.nom)]) || fail("Not found.", 404);
    if (!(await member(x, n.election_id)).is_member) fail("Only commission members can do this.", 403);
    await q("update nominations set claim = null where id = $1 and not exists (select 1 from payments where nom_id = $1)", [b.nom]);
    await q("select add_log($1,$2,$3)", [n.election_id, a.name, "Payment details not accepted for " + n.code]); return { ok: true };
  },
  async decidenom(x, b) { const a = await admin(x); await q("select decide_nom($1,$2,$3,$4)", [a.id, uuid(b.nom), !!b.ok, b.ok ? "" : text(b.reason, "a reason", 400, 5)]); return { ok: true }; },
  async decidepetition(x, b) { const a = await admin(x); await q("select decide_petition($1,$2,$3,$4)", [a.id, uuid(b.petition), !!b.uphold, text(b.note, "a short reason", 400, 5)]); return { ok: true }; },
  // Accreditation fees: amounts set by the commission, paid after approval, by the applicant's reference.
  async accfees(x, b) {
    const a = await member(x, b.id); if (!a.is_member) fail("Only commission members can do this.", 403);
    const f = {}; for (const k of ["AG", "OB", "MD"]) { const n = Number(b[k] ?? 0); if (!Number.isInteger(n) || n < 0 || n > 100000) fail("Enter each fee in whole kwacha."); if (n) f[k] = n; }
    const e = await one("update elections set acc_fees = $2 where id = $1 and status in ('draft','open') returning id", [b.id, JSON.stringify(f)]) || fail("Voting has closed, so fees can no longer change.");
    await q("select add_log($1,$2,$3)", [e.id, a.name, "Accreditation fees set: " + (Object.entries(f).map(([k, v]) => `${k} K${v}`).join(", ") || "none")]); return { ok: true };
  },
  async confirmaccfee(x, b) { const a = await admin(x); return { receipt_no: (await one("select confirm_acc_fee($1,$2) r", [uuid(b.acc), a.id])).r }; },
  async refuseaccfee(x, b) {
    const a = await admin(x), c = await one("select id, election_id, code from accreditations where id = $1 and claim is not null and not exists (select 1 from acc_payments where acc_id = accreditations.id)", [uuid(b.acc)]) || fail("Not found.", 404);
    if (!(await member(x, c.election_id)).is_member) fail("Only commission members can do this.", 403);
    await q("update accreditations set claim = null where id = $1", [c.id]); await q("select add_log($1,$2,$3)", [c.election_id, a.name, "Accreditation payment details not accepted for " + c.code]); return { ok: true };
  },
  async decideacc(x, b) { const a = await admin(x); await q("select decide_acc($1,$2,$3,$4)", [a.id, uuid(b.acc), String(b.to), sec.receiptCode().replace(/-/g, "")]); return { ok: true }; },
  async paper(x, b) { const a = await admin(x); await q("select issue_paper($1,$2,$3)", [a.id, uuid(b.id), studentNo(b.student_no)]); return { ok: true }; },
  async printballots(x, b) { const a = await admin(x), n = int(b.n, "The number of papers", 500); if (!n) fail("Enter how many papers to print."); return { start: (await one("select print_ballots($1,$2,$3) r", [a.id, uuid(b.id), n])).r }; },

  /* students, for nominations: number, name and a PIN they choose the first time. Nothing is sent. */
  async enter(x, b) {
    const e = await findElection(b.e), pin = String(b.pin || "").trim(), bad = "That student number and name do not match the register. Type your name as it is on your student ID.";
    await crowd("enter", e, x);
    const v = await one("select id, name, nom_pin from voters where election_id = $1 and student_no = $2", [e.id, studentNo(b.student_no)]) || fail(bad), key = "nompin:" + v.id;
    if (await one("select 1 from rate_limits where key = $1 and n >= 10 and started > now() - interval '1 hour'", [key])) fail("Too many wrong tries for this student number. Try again in an hour.", 429);
    const wrong = async (m) => { await q("select hit($1,10,3600)", [key]); fail(m); };
    if (!sec.nameMatches(b.name, v.name)) await wrong(bad);
    if (!/^\d{4,8}$/.test(pin)) fail("Your PIN must be 4 to 8 digits.");
    const h = await sec.nomPin(v.id, pin);
    if (!v.nom_pin) {
      if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin)) fail("Choose a PIN that is harder to guess.");
      if (!(await one("update voters set nom_pin = $1 where id = $2 and nom_pin is null returning id", [h, v.id]))) fail("A PIN was just set for this student number. Try again.");
    } else if (!sec.same(v.nom_pin, h)) await wrong("Wrong PIN. If you never set one, or have forgotten it, ask the Electoral Commission to reset it.");
    x.set.push(cookie("eb_student", sec.sign("student", { id: v.id }, STUDENT), STUDENT)); return { ok: true, first: !v.nom_pin };
  },
  async resetpin(x, b) {
    const a = await member(x, b.id); if (!a.is_member) fail("Only commission members can do this.", 403);
    const v = await one("update voters set nom_pin = null where election_id = $1 and student_no = $2 returning id, student_no, name", [uuid(b.id), studentNo(b.student_no)]) || fail("That number is not on the register.");
    await q("delete from rate_limits where key = $1", ["nompin:" + v.id]); await q("select add_log($1,$2,$3)", [b.id, a.name, "Nomination PIN reset for " + v.student_no]); return { name: v.name };
  },
  async nominate(x, b) {
    const v = await student(x); if (!Array.isArray(b.declare) || b.declare.length !== 4 || !b.declare.every((d) => d === true)) fail("All four declarations are required.");
    const photo = image(b.photo, 60000, "your photo"), msg = about(b.about), r = await one("select file_nom($1,$2,$3,$4) id", [v.id, uuid(b.position), text(b.manifesto, "your manifesto in one line", 140), "NOM-" + sec.receiptCode().replace(/-/g, "").slice(0, 6)]);
    await savePhoto(r.id, photo); if (msg) await q("update nominations set about = $1 where id = $2", [msg, r.id]); return { ok: true };
  },
  async myabout(x, b) {
    const v = await student(x); await one("update nominations m set about = $1 from elections e where e.id = m.election_id and m.voter_id = $2 and m.status = 'collecting' and e.status = 'draft' returning m.id", [about(b.about), v.id]) || fail("Your profile can no longer be changed."); return { ok: true };
  },
  async myphoto(x, b) { // a candidate can change it until they submit
    const v = await student(x), m = await one("select m.id from nominations m join elections e on e.id = m.election_id where m.voter_id = $1 and e.status = 'draft' and (m.status = 'collecting' or (m.status = 'submitted' and m.photo is null))", [v.id]) || fail("Your photo can no longer be changed. Ask the Electoral Commission.");
    await savePhoto(m.id, image(b.photo, 60000, "your photo")); return { ok: true };
  },
  async nomphoto(x, b) { // the commission can add or replace one until voting opens
    const m = await one("select m.id, m.code, m.election_id, e.status from nominations m join elections e on e.id = m.election_id where m.id = $1", [uuid(b.nom)]) || fail("Not found.", 404), a = await member(x, m.election_id);
    if (!a.is_member) fail("Only commission members can do this.", 403); if (m.status !== "draft") fail("Voting has opened, so the ballot is locked.");
    await savePhoto(m.id, image(b.photo, 60000, "a photo")); await q("select add_log($1,$2,$3)", [m.election_id, a.name, "Candidate photo changed: " + m.code]); return { ok: true };
  },
  async sign(x, b) { const v = await student(x); await q("select sign_nom($1,$2)", [v.id, String(b.code || "").trim().toUpperCase()]); return { ok: true }; },
  // Sends a mobile money request to the candidate's phone.
  async paynow(x, b) {
    const v = await student(x), m = await one("select id, due, code, election_id from nominations where voter_id = $1 and status = 'collecting' and not exists (select 1 from payments where nom_id = nominations.id)", [v.id]) || fail("There is no fee to pay.");
    await money.settleFor("nom", m.id); const r = await money.start(m, await one("select is_test, pay_online, union_name from elections where id = $1", [m.election_id]), b.method, b.phone, { name: v.name, email: v.email });
    return { ok: true, url: r && r.url ? r.url : undefined }; // MoneyWise: the checkout page to open
  },
  // MoneyWise: the candidate gives up on a checkout page and wants a new one. Money paid on the old page still counts.
  async payrestart(x) {
    const v = await student(x), m = await one("select id from nominations where voter_id = $1 and status = 'collecting'", [v.id]) || fail("There is no fee to pay.");
    await money.restart(m.id); return { ok: true };
  },
  // MoneyWise may call this when a payment link is paid. As with pawaPay, nothing in the message is believed: we ask MoneyWise.
  async mwcb(x, b) {
    await limit("mwcb:" + x.ip, 120, 3600); const ext = String(b.id || b.payment_link_id || (b.data && b.data.id) || "").slice(0, 80);
    const d = ext && await one("select id from deposits where ext_id = $1 and provider = 'moneywise'", [ext]); if (d) await money.settle(d.id, true); return { ok: true };
  },
  // pawaPay calls this when a payment finishes. Nothing in the message is believed: it only makes us ask pawaPay ourselves.
  async paycb(x, b) { const id = String(b.depositId || ""); if (/^[0-9a-f-]{36}$/i.test(id)) await money.settle(id, true); return { ok: true }; },
  async payonline(x, b) {
    const a = await member(x, b.id); if (!a.is_member) fail("Only commission members can do this.", 403); if (b.on === true && money.payMode() !== "live") fail("Online payment is not connected yet.");
    const e = await one("update elections set pay_online = $2 where id = $1 and status = 'draft' and not is_test and pay_online <> $2 returning id", [b.id, b.on === true]);
    if (e) await q("select add_log($1,$2,$3)", [b.id, a.name, b.on === true ? "Online fee payment turned on" : "Online fee payment turned off"]); return { ok: true };
  },
  // Money that arrived but could not be used, once the commission has dealt with it.
  async payhandled(x, b) {
    const d = await one("select d.id, d.election_id, d.amount, coalesce(m.code, c.code) as code from deposits d left join nominations m on m.id = d.nom_id left join accreditations c on c.id = d.acc_id where d.id = $1 and d.status = 'review'", [uuid(b.deposit)]) || fail("Not found.", 404), a = await member(x, d.election_id); if (!a.is_member) fail("Only commission members can do this.", 403);
    const note = text(b.note, "what was done, such as refunded", 200, 4); await q("update deposits set status = 'handled', reason = reason || ' ' || $2 where id = $1 and status = 'review'", [d.id, note]);
    await q("select add_log($1,$2,$3)", [d.election_id, a.name, `Mobile money K${d.amount} for ${d.code} dealt with: ${note}`]); return { ok: true };
  },
  async pay(x, b) {
    const v = await student(x), m = await one("select m.id, m.due, e.is_test from nominations m join elections e on e.id = m.election_id where m.voter_id = $1 and m.status = 'collecting' and not exists (select 1 from payments where nom_id = m.id)", [v.id]) || fail("There is no fee to pay.");
    if (!PAY.includes(b.method)) fail("Choose how you paid.");
    if (await one("select 1 from deposits where nom_id = $1 and status in ('pending','review')", [m.id])) fail("A mobile money payment for you is still being checked. Wait for it to finish first.");
    const phone = String(b.phone || "").replace(/\D/g, ""), ref = m.is_test ? "PRACTICE-" + sec.receiptCode().slice(0, 9) : text(b.reference, "the transaction reference", 60, 4);
    if (phone.length < 9) fail("Enter the phone or account number you paid from.");
    await q("update nominations set claim = $1::jsonb where id = $2", [JSON.stringify({ method: b.method, reference: ref, payer_end: phone.slice(-3) }), m.id]);
    if (m.is_test) await q("select confirm_fee($1, null)", [m.id]); // practice only: no money moves
    return { ok: true };
  },
  async submitnom(x) {
    const v = await student(x); if (await one("select 1 from nominations where voter_id = $1 and status = 'collecting' and photo is null", [v.id])) fail("Add your photo first.");
    await q("select submit_nom($1)", [v.id]); return { ok: true };
  },
  async withdraw(x) {
    const v = await student(x); if (await one("select 1 from deposits d join nominations m on m.id = d.nom_id where m.voter_id = $1 and d.status = 'pending'", [v.id])) fail("A payment is still waiting. Let it finish or expire before you withdraw.");
    const m = await one("update nominations set status = 'withdrawn', decided_at = now() where voter_id = $1 and status in ('collecting','submitted') returning election_id, code", [v.id]) || fail("There is no nomination you can withdraw.");
    await q("select add_log($1,$2,$3)", [m.election_id, v.name, "Nomination withdrawn: " + m.code]); return { ok: true };
  },
  async petition(x, b) { await q("select file_petition($1,$2,$3)", [(await student(x)).id, uuid(b.nom), text(b.grounds, "the grounds in a sentence or two", 600, 20)]); return { ok: true }; },
  async pin(x, b) { // the USSD voting PIN, so a code is needed first
    const v = await student(x); if (!v.strong) fail("Sign in with a code first.", 403); const p = String(b.pin || "").trim(); if (!/^\d{4,6}$/.test(p)) fail("Use a PIN of 4 to 6 digits."); if (/^(\d)\1+$/.test(p) || "0123456789".includes(p)) fail("Choose a PIN that is harder to guess.");
    if (!(await one("update voters set ussd_pin = $1 where id = $2 and not has_voted and not paper returning id", [sec.mac(`ussd:${v.id}:${p}`), v.id]))) fail("You have already voted.");
    return { ok: true };
  },
  async studentout(x) { x.set.push(cookie("eb_student", "", 0)); return { ok: true }; },
  async accpaynow(x, b) {
    await limit("accpay:" + x.ip, 60, 3600); const m = await accToPay(b.code);
    await money.settleFor("acc", m.id); const r = await money.start(m, await one("select is_test, pay_online, union_name from elections where id = $1", [m.election_id]), b.method, b.phone, { name: m.name });
    return { ok: true, url: r && r.url ? r.url : undefined };
  },
  async accpayrestart(x, b) { const m = await accToPay(b.code); await money.restart(m.id, true); return { ok: true }; },
  async accpay(x, b) {
    await limit("accpay:" + x.ip, 60, 3600); const m = await accToPay(b.code);
    if (!PAY.includes(b.method)) fail("Choose how you paid.");
    if (await one("select 1 from deposits where acc_id = $1 and status in ('pending','review')", [m.id])) fail("An online payment for you is still being checked. Wait for it to finish first.");
    const phone = String(b.phone || "").replace(/\D/g, ""), ref = m.is_test ? "PRACTICE-" + sec.receiptCode().slice(0, 9) : text(b.reference, "the transaction reference", 60, 4);
    if (phone.length < 9) fail("Enter the phone or account number you paid from.");
    await q("update accreditations set claim = $1::jsonb where id = $2", [JSON.stringify({ method: b.method, reference: ref, payer_end: phone.slice(-3) }), m.id]);
    if (m.is_test) await q("select confirm_acc_fee($1, null)", [m.id]);
    return { ok: true };
  },
  async apply(x, b) {
    await limit("apply:" + x.ip, 60, 3600);
    const e = await findElection(b.e); if (e.status === "closed" || e.status === "published") fail("Accreditation has closed.");
    if (!CATS.includes(b.cat)) fail("Choose a category."); if (b.agree !== true) fail("You must agree to the Electoral Code of Conduct.");
    const phone = String(b.phone || "").trim(); if (!/^[0-9+ ]{9,16}$/.test(phone)) fail("Enter a valid phone number.");
    const code = "ACC-" + sec.receiptCode().replace(/-/g, "").slice(0, 8), idno = text(b.id_no, "your ID number", 40, 4).toUpperCase();
    if (await one("select 1 from accreditations where election_id = $1 and id_no = $2 and status in ('pending','approved')", [e.id, idno])) fail("This ID number already has an application.");
    await q("insert into accreditations (code, election_id, cat, name, org, id_type, id_no, phone, photo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [code, e.id, b.cat, text(b.name, "your full name", 120, 3), text(b.org, "who you represent", 120, 2), text(b.id_type, "the ID type", 40), idno, phone, image(b.photo, 90000, "a passport-style photo")]);
    await q("select add_log($1,'System',$2)", [e.id, "Accreditation application " + code]); return { code };
  },
  async ussd(x, b) { await limit("ussd:" + x.ip, 600, 600); return { text: await ussd(String(b.text || "").slice(0, 2000), true) }; }, // on-screen phone, practice only

  async saveballot(x, b) {
    const a = await member(x, b.id), posts = b.posts === true;
    if (!Array.isArray(b.positions) || !b.positions.length || b.positions.length > 500) fail("Add at least one position.");
    return setup(b.id, a, posts ? "posts" : "ballot", b.positions.map((p) => {
      const title = text(p.title, "a title for every position");
      if (posts) p.candidates = [];
      else if (!Array.isArray(p.candidates) || !p.candidates.length) fail(`Add a candidate for ${title}.`);
      if (p.candidates.length > 60) fail(`Too many candidates for ${title}.`);
      const seats = Number(p.seats || 1); if (!Number.isInteger(seats) || seats < 1 || seats > 20) fail(`Set 1 to 20 seats for ${title}.`);
      return { title, seats, only_group: String(p.only_group || "").trim().replace(/\s*\/\s*/, " / ").slice(0, 250), fee: int(p.fee || 0, "The fee", 999999), need_support: int(p.need_support || 0, "Supporters", 5000), min_year: int(p.min_year || 0, "Year of study", 9), candidates: p.candidates.map((c) => ({ name: text(c.name, "a name for every candidate"), detail: String(c.detail || "").trim().slice(0, 200) })) };
    }));
  },
  async voters(x, b) {
    const a = await member(x, b.id);
    if (!Array.isArray(b.rows) || !b.rows.length) fail("No voters found in that file.");
    if (b.rows.length > 2000) fail("Send at most 2,000 voters at a time.");
    const good = new Map(), bad = [];
    for (const r of b.rows) {
      const sn = String(r.student_no || "").trim().toUpperCase(), name = String(r.name || "").trim().slice(0, 120);
      if (!/^[A-Z0-9/-]{3,30}$/.test(sn) || !name) { bad.push(sn || name || "(empty)"); continue; }
      good.set(sn, { student_no: sn, name, group: String(r.group || "").trim().slice(0, 120) || "General", subgroup: String(r.subgroup || "").trim().slice(0, 120), email: sec.cleanEmail(r.email), year: Math.min(9, Math.max(0, parseInt(r.year, 10) || 0)), union: String(r.union || "").trim().slice(0, 120) });
    }
    if (good.size) await setup(b.id, a, "voters", [...good.values()]);
    return { saved: good.size, skipped: bad.slice(0, 20), skippedCount: bad.length };
  },
  async delelection(x, b) {
    const a = await admin(x); if (!a.is_owner) fail("Only the system owner can delete an election.", 403);
    if (String(b.word || "") !== "DELETE") fail("Type DELETE in capital letters.");
    if (!(await sec.checkPassword(b.password, (await one("select pass from admins where id = $1", [a.id])).pass))) fail("Wrong password.", 403);
    await q("select delete_election($1, $2)", [uuid(b.id), a.name]); return { ok: true };
  },
  async removevoter(x, b) { return setup(b.id, await member(x, b.id), "remove_voter", { student_no: studentNo(b.student_no) }); },
  async clearvoters(x, b) { return setup(b.id, await member(x, b.id), "clear_voters", {}); },
  async invite(x, b) {
    const a = await member(x, b.id), token = sec.inviteToken();
    const r = await setup(b.id, a, "member", { email: email(b.email), name: text(b.name, "their name"), invite_hash: sec.mac("invite:" + token) });
    return { token: r.n ? token : null };
  },
  async approve(x, b) {
    const a = await member(x, b.id);
    await limit("approve:" + a.id, 12, 900);
    if (!(await sec.checkPassword(b.password, (await one("select pass from admins where id = $1", [a.id])).pass))) fail("Wrong password.", 403);
    const done = (await one("select approve($1,$2,$3,$4) r", [b.id, a.id, String(b.action), mailReady()])).r;
    // A copy is kept as soon as voting closes.
    if (done.done && b.action === "close" && mailReady() && (await one("select 1 from backup_cfg"))) await runBackup().catch((e) => console.error("backup failed", e.message));
    return done;
  },

  async check(x, b) {
    const e = await findElection(b.e);
    await crowd("check", e, x);
    const v = await one("select group_name, subgroup, email from voters where election_id = $1 and student_no = $2", [e.id, studentNo(b.student_no)]);
    return v ? { registered: true, group: v.group_name + (v.subgroup ? " / " + v.subgroup : ""), sent_to: v.email ? sec.maskEmail(v.email) : null } : { registered: false };
  },
  async code(x, b) {
    const e = await findElection(b.e), purpose = b.purpose === "sign" ? "sign" : "vote";
    await crowd("code", e, x);
    if (purpose === "vote" && !e.voting) fail("Voting is closed.");
    const v = await one("select id, email from voters where election_id = $1 and student_no = $2", [e.id, studentNo(b.student_no)]);
    if (!v) fail("That number is not on the voters' register. Contact the Electoral Commission.");
    if (!e.is_test && !v.email) fail("There is no email address for you on the register. Contact the Electoral Commission.");
    if (!e.is_test && !mailReady()) fail("Email is not set up yet. Contact the Electoral Commission.", 503);
    await limit(`code:${purpose}:${v.id}`, 5, 3600);
    const otp = sec.otpCode();
    await q(`insert into codes values ($1,$3,$2, now() + interval '10 minutes', 0)
      on conflict (voter_id, purpose) do update set hash = excluded.hash, expires_at = excluded.expires_at, attempts = 0`, [v.id, sec.mac(`${purpose}:${v.id}:${otp}`), purpose]);
    if (e.is_test) return { test_code: otp }; // practice elections only: no email is sent
    await sendCode(v.email, otp, e.institution);
    return { sent_to: sec.maskEmail(v.email) };
  },
  async verify(x, b) {
    const e = await findElection(b.e), purpose = b.purpose === "sign" ? "sign" : "vote";
    await crowd("verify", e, x);
    const v = await one("select id, has_voted, paper from voters where election_id = $1 and student_no = $2", [e.id, studentNo(b.student_no)]) || fail("Wrong or expired code.");
    const o = await one("update codes set attempts = attempts + 1 where voter_id = $1 and purpose = $2 and expires_at > now() and attempts < 5 returning hash", [v.id, purpose]);
    if (!o || !sec.same(o.hash, sec.mac(`${purpose}:${v.id}:${String(b.code || "").trim()}`))) fail("Wrong or expired code. After five wrong tries you need a new one.");
    await q("delete from codes where voter_id = $1 and purpose = $2", [v.id, purpose]);
    if (purpose === "sign") { x.set.push(cookie("eb_student", sec.sign("student", { id: v.id, strong: true }, STUDENT), STUDENT)); return { ok: true }; }
    if (v.paper) fail("You were given a paper ballot, so you cannot vote online.");
    if (v.has_voted) fail("You have already voted. Each student votes once.");
    x.set.push(cookie("eb_voter", sec.sign("voter", { id: v.id }, VOTER), VOTER));
    return { ok: true };
  },
  async vote(x, b) {
    const t = sec.open("voter", x.cookies.eb_voter) || fail("Your sign-in has expired. Ask for a new code. Your vote was not sent.", 401);
    if (!b.choices || typeof b.choices !== "object" || Array.isArray(b.choices)) fail("Choose your candidates first.");
    const clean = {};
    for (const [k, v] of Object.entries(b.choices)) {
      const list = v === null ? [] : [].concat(v);
      if (list.length > 20 || list.some((c) => typeof c !== "string") || new Set(list).size !== list.length) fail("That ballot is not valid.");
      clean[uuid(k)] = list.sort(); // sorted, so the order of tapping is not kept
    }
    const receipt = sec.receiptCode();
    await q("select cast_vote($1,$2::jsonb,$3)", [t.id, JSON.stringify(clean), receipt]);
    x.set.push(cookie("eb_voter", "", 0));
    return { receipt };
  },
};

export async function handle(request) {
  const url = new URL(request.url, "http://localhost"), name = url.searchParams.get("r") || "";
  const h = request.headers, x = { origin: `${process.env.VERCEL ? "https" : "http"}://${h.get("host")}`, p: url.searchParams, set: [], cookies: {}, ip: h.get("x-real-ip") || (h.get("x-forwarded-for") || "local").split(",")[0].trim() };
  for (const c of (h.get("cookie") || "").split(";")) { const i = c.indexOf("="); if (i > 0) x.cookies[c.slice(0, i).trim()] = c.slice(i + 1).trim(); }
  let status = 200, out;
  // Africa's Talking calls /api?r=ussdgw&key=USSD_KEY with a form, and wants plain text back.
  if (name === "ussdgw" && request.method === "POST") {
    const key = process.env.USSD_KEY || "";
    if (key.length < 16 || !sec.same(url.searchParams.get("key") || "", key)) return new Response("END Not available.", { status: 403 });
    let t; try { t = await ussd(new URLSearchParams(await request.text()).get("text"), false); } catch (e) { console.error("ussd", e.code || "", e.message); t = "END Something went wrong. Dial again."; }
    return new Response(t, { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  try {
    if (name === "photo" && request.method === "GET") return await photo(x);
    const table = request.method === "GET" ? GET : request.method === "POST" ? POST : {};
    if (!Object.hasOwn(table, name)) fail("Not found.", 404);
    await ensureOwner();
    if (request.method === "POST") {
      const origin = h.get("origin");
      if (!(h.get("content-type") || "").startsWith("application/json") || (origin && new URL(origin).host !== h.get("host"))) fail("Request refused.", 403);
      let body; try { body = await request.json(); } catch { fail("Request not understood."); }
      out = await table[name](x, body && typeof body === "object" ? body : {});
    } else out = await table[name](x);
  } catch (e) {
    if (String(e.message).startsWith("RULE:")) { status = 400; out = { error: e.message.slice(5) }; }
    else if (e.status) { status = e.status; out = { error: e.message, ...e.more }; }
    else if (e.code === "23505") { status = 409; out = { error: "That has already been recorded." }; }
    else { console.error(name, e.code || "", e.message); status = 500; out = { error: "Something went wrong. Try again." }; }
  }
  const res = new Response(JSON.stringify(out), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  for (const c of x.set) res.headers.append("set-cookie", c);
  return res;
}
export default { fetch: handle };
