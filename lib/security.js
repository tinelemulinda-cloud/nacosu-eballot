import { createHmac, createHash, randomBytes, randomInt, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(_scrypt);

function secret() {
  // Optional. Without it, the key comes from the database address, which is already secret.
  const s = process.env.SESSION_SECRET || process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  if (s.length < 32) throw Object.assign(new Error("No database is connected. Add one under Storage in Vercel, then redeploy."), { status: 503 });
  return "eballot-session:" + s;
}
export const mac = (text) => createHmac("sha256", secret()).update(text).digest("base64url");
export function same(a, b) {
  const x = createHash("sha256").update(String(a)).digest(), y = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(x, y);
}

// Signed, expiring tokens kept in HttpOnly cookies.
export function sign(kind, data, seconds) {
  const body = Buffer.from(JSON.stringify({ ...data, kind, exp: Date.now() + seconds * 1000 })).toString("base64url");
  return body + "." + mac(body);
}
export function open(kind, token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig || !same(sig, mac(body))) return null;
  const d = JSON.parse(Buffer.from(body, "base64url"));
  return d.kind === kind && d.exp > Date.now() ? d : null;
}

export async function hashPassword(p) {
  const salt = randomBytes(16).toString("base64url");
  return salt + "." + (await scrypt(p, salt, 32)).toString("base64url");
}
export async function checkPassword(p, stored) {
  const [salt, h] = String(stored || "x.x").split(".");
  const got = (await scrypt(String(p), salt, 32)).toString("base64url");
  return same(got, h) && !!stored;
}

export const otpCode = () => String(randomInt(0, 1000000)).padStart(6, "0");
// The PIN a student chooses for nominations, stored scrambled.
export const nomPin = async (id, pin) => (await scrypt(String(pin), "nom:" + id, 32)).toString("base64url");
// At least two of the names on the register, in any order. One is enough if the register has only one.
export function nameMatches(typed, real) {
  const w = (s) => [...new Set(String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ,.-]/g, "").split(/[ ,.-]+/).filter(Boolean))], a = w(typed), b = w(real);
  return a.length >= Math.min(2, b.length) && a.length > 0 && a.every((x) => b.includes(x));
}
export const inviteToken = () => randomBytes(24).toString("base64url");
const CH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function receiptCode() {
  let s = "";
  for (let i = 0; i < 12; i++) s += (i && i % 4 === 0 ? "-" : "") + CH[randomInt(CH.length)];
  return s;
}

// Returns "" if it is not a usable email address.
export function cleanEmail(raw) {
  const s = String(raw || "").trim().toLowerCase();
  return s.length <= 200 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(s) ? s : "";
}
// s•••@students.example, enough to recognise your own address
export const maskEmail = (s) => s[0] + "•••" + s.slice(s.lastIndexOf("@"));
