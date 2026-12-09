// Backups: every election record, compressed and locked, sent to the owner's email once a day and whenever voting closes.
// The server keeps only a public key made from the owner's backup phrase. It can lock a backup but can never open one.
import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, scryptSync } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { q, one } from "./db.js";
// Parents before children, so a restore can follow the same order. Codes and rate limits are short-lived and left out.
export const TABLES = ["admins", "elections", "members", "positions", "voters", "nominations", "candidates", "ballots", "receipts", "audit", "supporters", "payments", "petitions", "accreditations", "acc_payments", "deposits", "words", "backup_cfg", "deleted_elections"];
const MAGIC = Buffer.from("EBBK1\n"), PRE = Buffer.from("302e020100300506032b656e04220420", "hex"), SPKI = Buffer.from("302a300506032b656e032100", "hex");
const keyOf = (phrase, salt) => createPrivateKey({ key: Buffer.concat([PRE, scryptSync(phrase.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })]), format: "der", type: "pkcs8" });
const raw = (k) => k.export({ format: "der", type: "spki" }).subarray(-32), pubOf = (b) => createPublicKey({ key: Buffer.concat([SPKI, b]), format: "der", type: "spki" });
export function makeKey(phrase) { const salt = randomBytes(16); return { salt: salt.toString("base64"), pub: raw(createPublicKey(keyOf(phrase, salt))).toString("base64") }; }

export function lock(json, cfg) {
  const eph = generateKeyPairSync("x25519"), salt = Buffer.from(cfg.salt, "base64"), e = raw(eph.publicKey), iv = randomBytes(12), key = Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: eph.privateKey, publicKey: pubOf(Buffer.from(cfg.pub, "base64")) }), e, "eballot-backup", 32));
  const c = createCipheriv("aes-256-gcm", key, iv), body = Buffer.concat([c.update(gzipSync(json)), c.final()]); return Buffer.concat([MAGIC, salt, e, iv, c.getAuthTag(), body]);
}
export function unlock(file, phrase) {
  if (!file.subarray(0, 6).equals(MAGIC)) throw new Error("This is not an eBallot backup."); const p = (a, n) => file.subarray(a, a + n), salt = p(6, 16), e = p(22, 32), iv = p(54, 12), tag = p(66, 16);
  const key = Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: keyOf(phrase, salt), publicKey: pubOf(e) }), e, "eballot-backup", 32)), d = createDecipheriv("aes-256-gcm", key, iv); d.setAuthTag(tag);
  try { return JSON.parse(gunzipSync(Buffer.concat([d.update(file.subarray(82)), d.final()]))); } catch { throw new Error("Wrong backup phrase, or the file is damaged."); }
}
// While voting is open, ballots are left out: two copies compared with each other could help show how someone voted.
export async function collect(photos = true) {
  const out = { made: new Date().toISOString(), tables: {} };
  for (const t of TABLES) {
    const hide = t === "ballots" || t === "receipts" ? " where election_id not in (select id from elections where status = 'open')" : "", order = t === "audit" ? " order by x.id" : t === "ballots" ? " order by md5(x.id::text)" : "";
    const no = photos ? "" : t === "nominations" ? " - 'photo'" : t === "accreditations" ? " || '{\"photo\":\"\"}'::jsonb" : "";
    out.tables[t] = (await q(`select to_jsonb(x)${no} j from ${t} x${hide}${order}`)).map((r) => r.j);
  }
  return out;
}
export async function build() {
  const cfg = await one("select salt, pub from backup_cfg"); if (!cfg) throw Object.assign(new Error("Set a backup phrase first."), { status: 400 });
  let d = await collect(), f = lock(JSON.stringify(d), cfg), photos = true; if (f.length > 15e6) { photos = false; d = await collect(false); f = lock(JSON.stringify(d), cfg); }
  return { file: f, photos, name: `eBallot-backup-${d.made.slice(0, 16).replace(/[:T]/g, "-")}.ebk`, elections: d.tables.elections.length, voters: d.tables.voters.length };
}
// Puts a backup into an EMPTY database that already has the tables.
export async function restore(d) {
  if (await one("select 1 from admins limit 1")) throw new Error("This database is not empty. Restore into a new one.");
  for (const t of TABLES) for (let i = 0; i < (d.tables[t] || []).length; i += 500) await q(`insert into ${t} overriding system value select * from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [JSON.stringify(d.tables[t].slice(i, i + 500))]);
  for (const s of await q("select table_name t, column_name c, pg_get_serial_sequence(quote_ident(table_name), column_name) s from information_schema.columns where table_schema = 'public' and pg_get_serial_sequence(quote_ident(table_name), column_name) is not null")) await q(`select setval('${s.s}', greatest((select coalesce(max(${s.c}), 0) from ${s.t}), 1))`);
}
