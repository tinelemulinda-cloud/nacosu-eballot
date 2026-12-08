// Nomination fees by mobile money, through pawaPay (docs.pawapay.io, Merchant API v2).
// PAWAPAY_MODE=sandbox: test money, practice elections only. PAWAPAY_MODE=live: real money, official elections only.
import { randomUUID, createHash } from "node:crypto";
import { q, one } from "./db.js";
const env = process.env;
export const NETWORKS = { "Airtel Money": "AIRTEL_OAPI_ZMB", "MTN MoMo": "MTN_MOMO_ZMB", "Zamtel Money": "ZAMTEL_ZMB" };
export const payMode = () => (env.PAWAPAY_TOKEN || "").trim() ? (env.PAWAPAY_MODE === "live" ? "live" : "sandbox") : null;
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

// Sends the request to the candidate's phone. It is written down first, so a lost reply can never lose a payment.
export async function start(m, e, method, phone) {
  if (!canPay(e)) stop("Online payment is not available for this election.");
  const provider = NETWORKS[method], to = msisdn(phone); if (!provider) stop("Choose your mobile money network."); if (!to) stop("Enter a Zambian mobile number, such as 0977 123456.");
  // The phone's owner must not be pestered, whoever is typing the number.
  for (const [k, n] of [["pay:" + m.id, 8], ["payto:" + createHash("sha256").update(to).digest("hex").slice(0, 24), 5]]) if (!(await one("select hit($1,$2,3600) ok", [k, n])).ok) stop("Too many payment requests. Wait an hour and try again.", 429);
  const id = randomUUID(); await q("select open_deposit($1,$2,$3,$4,$5,$6)", [id, m.id, method, to.slice(-3), payMode() === "live", payMode()]);
  const note = `${String(e.union_name || "").replace(/[^a-zA-Z0-9 ]/g, "")} nomination`.trim().slice(0, 22).trim();
  let r; try { r = await call("POST", "/v2/deposits", { depositId: id, amount: String(m.due), currency: "ZMW", payer: { type: "MMO", accountDetails: { phoneNumber: to, provider } }, clientReferenceId: m.code, customerMessage: note }); }
  catch (x) { console.error("payment request unsure", x.name); return id; } // it may have arrived, so it stays pending and is checked
  if (r.data.status === "ACCEPTED" || r.data.status === "DUPLICATE_IGNORED" || r.http >= 500) return id;
  const f = r.data.failureReason || {}; console.error("payment refused", r.http, f.failureCode || "");
  if (r.data.status === "REJECTED" || (r.http >= 400 && r.http < 500)) { const said = r.http === 200 ? why(f) : "Online payment is not working right now. Tell the Electoral Commission."; await q("select fail_deposit($1,$2)", [id, said]); stop(said, r.http === 200 ? 400 : 502); }
  return id;
}

// Asks pawaPay what happened to one payment and records the answer. Safe to run any number of times.
export async function settle(id, force) {
  const d = await one("select id, amount, live, status, created_at < now() - interval '3 minutes' as old from deposits where id = $1", [id]);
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
export async function settleFor(where, value) { if (!payMode()) return; const l = await q(`select id from deposits where ${where === "nom" ? "nom_id" : "election_id"} = $1 and status = 'pending' order by checked_at nulls first limit 4`, [value]); await Promise.all(l.map((d) => settle(d.id))); }
