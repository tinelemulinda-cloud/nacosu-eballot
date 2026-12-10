// Nomination fees paid online, through one of two payment companies:
// - MoneyWise Pro (moneywise.blueopus.cloud/docs/api): MONEYWISE_API_KEY and MONEYWISE_PRODUCT_ID. The candidate pays on
//   MoneyWise's own checkout page (a "payment link"), by mobile money or card. Real money only, so official elections only.
// - pawaPay (docs.pawapay.io, Merchant API v2): PAWAPAY_TOKEN. A request goes straight to the candidate's phone.
//   PAWAPAY_MODE=sandbox: test money, practice elections only. PAWAPAY_MODE=live: real money, official elections only.
// If both are set, MoneyWise is used.
import { randomUUID, createHash } from "node:crypto";
import { q, one } from "./db.js";
const env = process.env;
export const NETWORKS = { "Airtel Money": "AIRTEL_OAPI_ZMB", "MTN MoMo": "MTN_MOMO_ZMB", "Zamtel Money": "ZAMTEL_ZMB" };
export const CHECKOUT = ["Airtel Money", "MTN MoMo", "Visa or Mastercard"]; // the choices offered before the MoneyWise page
export const provider = () => (env.MONEYWISE_API_KEY || "").trim() && (env.MONEYWISE_PRODUCT_ID || "").trim() ? "moneywise" : (env.PAWAPAY_TOKEN || "").trim() ? "pawapay" : null;
export const payMode = () => ({ moneywise: "live", pawapay: env.PAWAPAY_MODE === "live" ? "live" : "sandbox" })[provider()] || null;
// Can this election take payments online?
export const canPay = (e) => (e.is_test ? payMode() === "sandbox" : payMode() === "live" && e.pay_online === true);
const base = () => (!env.VERCEL && env.PAWAPAY_URL) || (payMode() === "live" ? "https://api.pawapay.io" : "https://api.sandbox.pawapay.io");
const stop = (m, status = 400) => { throw Object.assign(new Error(m), { status }); };
const SAY = { INSUFFICIENT_BALANCE: "There was not enough money in that account.", PAYMENT_NOT_APPROVED: "The payment was not approved on the phone in time.", PAYER_LIMIT_REACHED: "That account has reached its daily or monthly limit.", WALLET_LIMIT_REACHED: "That account has reached its limit.", PAYER_NOT_FOUND: "That number does not have a mobile money account on the network you chose.", INVALID_PHONE_NUMBER: "That number is not right for the network you chose.", PAYMENT_IN_PROGRESS: "Another payment is already waiting on that phone. Finish or cancel it first.", PROVIDER_TEMPORARILY_UNAVAILABLE: "That network is not available right now. Try again later.", AMOUNT_OUT_OF_BOUNDS: "The network does not allow a payment of this amount.", NEVER_SENT: "The request did not reach the network. No money was taken." };
const why = (f) => SAY[f && f.failureCode] || "The payment did not go through. No fee was recorded.";

async function call(method, path, body) {
  const r = await fetch(base() + path, { method, signal: AbortSignal.timeout(method === "GET" ? 5000 : 12000), headers: { authorization: "Bearer " + env.PAWAPAY_TOKEN.trim(), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  return { http: r.status, data: await r.json().catch(() => ({})) };
}
// 0977 123456, +260 977 123456 and 977123456 are all the same number.
export function msisdn(v) { const d = String(v || "").replace(/\D/g, "").replace(/^(00)?260/, "").replace(/^0/, ""); return /^[579]\d{8}$/.test(d) ? "260" + d : null; }

/* ---------- MoneyWise Pro ---------- */
const mwBase = () => ((!env.VERCEL && env.MONEYWISE_URL) || "https://moneywise.blueopus.cloud/api").replace(/\/$/, "");
async function mwCall(method, path, body) {
  const r = await fetch(mwBase() + path, { method, signal: AbortSignal.timeout(method === "GET" ? 6000 : 12000), headers: { authorization: "Bearer " + env.MONEYWISE_API_KEY.trim(), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  return { http: r.status, data: await r.json().catch(() => ({})) };
}
// Where MoneyWise should send the candidate after paying, and the address it should call when a link is paid.
// Both are only hints: a payment still counts only once we have asked MoneyWise for the link and it says PAID.
// MoneyWise refuses addresses it has not been told about (and localhost); the link is then made without them.
const returnUrls = (who) => who.origin && who.slug ? { redirect_url: `${who.origin}/#/e/${who.slug}/me`, callback_url: `${who.origin}/api?r=mwcb` } : null;
// Makes a payment link for the fee and returns the checkout page to send the candidate to.
async function startMoneywise(m, e, method, to, who) {
  if (!CHECKOUT.includes(method)) stop("Choose how you will pay.");
  const id = randomUUID(); await q("select open_deposit($1,$2,$3,$4,$5,$6)", [id, m.id, method, to.slice(-3), true, "live"]);
  await q("update deposits set provider = 'moneywise' where id = $1", [id]);
  const said = "The payment page could not be opened. No money was taken. Try again in a minute.";
  const link = { product_id: env.MONEYWISE_PRODUCT_ID.trim(), customer_name: String(who.name || "Candidate").slice(0, 120), customer_phone: "+" + to, ...(who.email ? { customer_email: who.email } : {}), amount: m.due }, back = returnUrls(who);
  let r; try {
    r = await mwCall("POST", "/v1/payment-links", { ...link, ...back });
    // A 400 means no link was made, so asking again cannot make two.
    if (r.http === 400 && back) { console.error("moneywise return address refused", r.data.error || ""); r = await mwCall("POST", "/v1/payment-links", link); }
  }
  catch (x) { console.error("moneywise link failed", x.name); await q("select fail_deposit($1,$2)", [id, said]); stop(said, 502); }
  let url = null; try { const u = new URL(r.data.url); if (u.protocol === "https:" || !env.VERCEL) url = u.href; } catch { /* checked below */ }
  if (r.http !== 201 && r.http !== 200 || !r.data.id || !url) {
    console.error("moneywise link refused", r.http, r.data.error || "");
    const why = r.http >= 400 && r.http < 500 ? "Online payment is not working right now. Tell the Electoral Commission." : said;
    await q("select fail_deposit($1,$2)", [id, why]); stop(why, 502);
  }
  // If this cannot be saved (the same link id twice, say), the candidate was never given the page, so nothing can be paid.
  // End it cleanly: a payment left pending without its link could never finish, and would block another try.
  try { await q("update deposits set ext_id = $2, ext_url = $3 where id = $1", [id, String(r.data.id).slice(0, 80), url]); }
  catch (x) { console.error("moneywise link not saved", x.code || x.message); await q("select fail_deposit($1,$2)", [id, said]); stop(said, 502); }
  return { id, url };
}
// Asks MoneyWise whether the link was paid. Never trusts anything else.
async function settleMoneywise(d) {
  let r; try { r = await mwCall("GET", "/v1/payment-links/" + encodeURIComponent(d.ext_id)); } catch (x) { console.error("moneywise check failed", x.name); return; }
  if (r.http !== 200 || String(r.data.id) !== d.ext_id) return void console.error("moneywise check refused", r.http);
  if (r.data.status === "PAID") await q("select complete_deposit($1,$2,$3)", [d.id, r.data.currency === "ZMW" && Number(r.data.amount) === d.amount, String(r.data.reference || d.ext_id).slice(0, 60)]);
  else if (r.data.status === "CANCELLED") await q("select fail_deposit($1,$2)", [d.id, "The payment page was cancelled. No fee was recorded."]);
}
// The candidate wants a new payment page. The old one is checked first, so money paid on it still counts.
export async function restart(nomId) {
  const d = await one("select id from deposits where nom_id = $1 and status = 'pending' and provider = 'moneywise'", [nomId]); if (!d) return;
  await settle(d.id, true); await q("select fail_deposit($1,$2)", [d.id, "You started again. If you did pay on the old page, it still counts."]);
}

// Starts an online payment. It is written down first, so a lost reply can never lose a payment.
// MoneyWise returns { url } for the checkout page; pawaPay sends a request to the phone and returns nothing.
export async function start(m, e, method, phone, who = {}) {
  if (!canPay(e)) stop("Online payment is not available for this election.");
  if (provider() === "moneywise") { const to = msisdn(phone); if (!CHECKOUT.includes(method)) stop("Choose how you will pay."); if (!to) stop("Enter a Zambian mobile number, such as 0977 123456.");
    for (const [k, n] of [["pay:" + m.id, 8], ["payto:" + createHash("sha256").update(to).digest("hex").slice(0, 24), 5]]) if (!(await one("select hit($1,$2,3600) ok", [k, n])).ok) stop("Too many payment requests. Wait an hour and try again.", 429);
    return startMoneywise(m, e, method, to, who); }
  const net = NETWORKS[method], to = msisdn(phone); if (!net) stop("Choose your mobile money network."); if (!to) stop("Enter a Zambian mobile number, such as 0977 123456.");
  // The phone's owner must not be pestered, whoever is typing the number.
  for (const [k, n] of [["pay:" + m.id, 8], ["payto:" + createHash("sha256").update(to).digest("hex").slice(0, 24), 5]]) if (!(await one("select hit($1,$2,3600) ok", [k, n])).ok) stop("Too many payment requests. Wait an hour and try again.", 429);
  const id = randomUUID(); await q("select open_deposit($1,$2,$3,$4,$5,$6)", [id, m.id, method, to.slice(-3), payMode() === "live", payMode()]);
  const note = `${String(e.union_name || "").replace(/[^a-zA-Z0-9 ]/g, "")} nomination`.trim().slice(0, 22).trim();
  let r; try { r = await call("POST", "/v2/deposits", { depositId: id, amount: String(m.due), currency: "ZMW", payer: { type: "MMO", accountDetails: { phoneNumber: to, provider: net } }, clientReferenceId: m.code, customerMessage: note }); }
  catch (x) { console.error("payment request unsure", x.name); return id; } // it may have arrived, so it stays pending and is checked
  if (r.data.status === "ACCEPTED" || r.data.status === "DUPLICATE_IGNORED" || r.http >= 500) return id;
  const f = r.data.failureReason || {}; console.error("payment refused", r.http, f.failureCode || "");
  if (r.data.status === "REJECTED" || (r.http >= 400 && r.http < 500)) { const said = r.http === 200 ? why(f) : "Online payment is not working right now. Tell the Electoral Commission."; await q("select fail_deposit($1,$2)", [id, said]); stop(said, r.http === 200 ? 400 : 502); }
  return id;
}

// Asks pawaPay what happened to one payment and records the answer. Safe to run any number of times.
export async function settle(id, force) {
  const d = await one("select id, amount, live, status, provider, ext_id, created_at < now() - interval '3 minutes' as old, created_at > now() - interval '3 days' as recent from deposits where id = $1", [id]);
  // MoneyWise links stay payable after the candidate moves on, so recently failed ones are checked too.
  if (d && d.provider === "moneywise") {
    if (!d.ext_id || provider() !== "moneywise" || !(d.status === "pending" || (d.status === "failed" && d.recent))) return;
    if (!(await one("update deposits set checked_at = now() where id = $1 and (checked_at is null or checked_at < now() - make_interval(secs => $2)) returning id", [id, force ? 1 : 4]))) return;
    return settleMoneywise(d);
  }
  if (!d || d.status === "completed" || d.status === "review" || d.status === "handled" || (d.status === "failed" && !force) || !payMode() || d.live !== (payMode() === "live")) return;
  // One check at a time for each payment, and not more than one every few seconds.
  if (!(await one("update deposits set checked_at = now() where id = $1 and (checked_at is null or checked_at < now() - make_interval(secs => $2)) returning id", [id, force ? 1 : 4]))) return;
  let r; try { r = await call("GET", "/v2/deposits/" + id); } catch (x) { console.error("payment check failed", x.name); return; }
  const s = r.data.status, p = r.data.data || {};
  if (r.http !== 200) return void console.error("payment check refused", r.http);
  if (s === "NOT_FOUND") { if (d.old) await q("select fail_deposit($1,$2)", [id, SAY.NEVER_SENT]); return; }
  if (s !== "FOUND" || String(p.depositId).toLowerCase() !== String(id).toLowerCase()) return;
  if (p.status === "FAILED") await q("select fail_deposit($1,$2)", [id, why(p.failureReason)]);
  else if (p.status === "COMPLETED") await q("select complete_deposit($1,$2,$3)", [id, p.currency === "ZMW" && Number(p.amount) === d.amount, String(p.providerTransactionId || "").slice(0, 60)]);
}
// Anything still waiting, when somebody opens a page that depends on it.
export async function settleFor(where, value) { if (!payMode()) return; const l = await q(`select id from deposits where ${where === "nom" ? "nom_id" : "election_id"} = $1 and (status = 'pending' or (status = 'failed' and provider = 'moneywise' and ext_id is not null and created_at > now() - interval '3 days')) order by status = 'pending' desc, checked_at nulls first limit 4`, [value]); await Promise.all(l.map((d) => settle(d.id))); }
