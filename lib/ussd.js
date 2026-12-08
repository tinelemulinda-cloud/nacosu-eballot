// Voting by USSD. Works with Africa's Talking's format: the whole reply history arrives as "a*b*c" every time.
// The same code answers the on-screen phone in practice elections.
import { q, one } from "./db.js";
import * as sec from "./security.js";
const END = (t) => "END " + t, CON = (t) => "CON " + t;

export async function ussd(text, practiceOnly) {
  const a = String(text || "").split("*").map((s) => s.trim()).filter((s, i, l) => s || l.length > 1);
  if (!a[0]) return CON("NACOSU eBallot\nEnter the election number:");
  const e = /^\d{1,9}$/.test(a[0]) && await one("select id, title, is_test, (status = 'open' and now() < closes_at) as voting from elections where ussd_code = $1", [a[0]]);
  if (!e || (practiceOnly && !e.is_test)) return END("No election has that number.");
  if (!e.voting) return END("Voting is closed for this election.");
  if (!a[1]) return CON(`${e.title}\nEnter your student number:`);
  const v = await one("select * from voters where election_id = $1 and student_no = $2", [e.id, a[1].toUpperCase().slice(0, 30)]);
  if (!v) return END("That number is not on the voters' register.");
  if (!v.ussd_pin) return END("You have no voting PIN, or you have already voted. Set a PIN on the eBallot website first.");
  if (!a[2]) return CON("Enter your voting PIN:");
  if (!sec.same(v.ussd_pin, sec.mac(`ussd:${v.id}:${a[2]}`))) {
    const ok = (await one("select hit($1,5,3600) ok", ["pin:" + v.id])).ok;
    if (!ok) await q("update voters set ussd_pin = null where id = $1", [v.id]);
    return END(ok ? "Wrong PIN. Dial again." : "Too many wrong PINs. Set a new PIN on the website.");
  }
  const posts = await q(`select p.id, p.title, p.seats, (select json_agg(json_build_object('id', c.id, 'name', c.name) order by c.ord) from candidates c where c.position_id = p.id) c
    from positions p, voters v where v.id = $1 and p.election_id = v.election_id and p.active and in_scope(p.only_group, v) order by p.ord`, [v.id]);
  const choices = {}, lines = [], said = a.slice(3);
  for (const [i, p] of posts.entries()) {
    const menu = `${i + 1}/${posts.length} ${p.title}\n${p.c.map((c, k) => `${k + 1}. ${c.name}`).join("\n")}\n0. Abstain${p.seats > 1 ? `\nUp to ${p.seats}, e.g. 1,2` : ""}`;
    if (said[i] === undefined || said[i] === "") return CON(menu);
    const n = said[i] === "0" ? [] : said[i].split(/[ ,]+/).map(Number);
    if (n.length > p.seats || new Set(n).size !== n.length || n.some((k) => !Number.isInteger(k) || k < 1 || k > p.c.length)) return END(`"${said[i].slice(0, 10)}" is not a choice for ${p.title}. Nothing was recorded. Dial again.`);
    choices[p.id] = n.map((k) => p.c[k - 1].id).sort(); lines.push(`${p.title}: ${n.map((k) => p.c[k - 1].name).join(" & ") || "Abstain"}`);
  }
  const last = said[posts.length];
  if (last === undefined || last === "") return CON((posts.length > 5 ? `You have chosen for all ${posts.length} posts.` : lines.join("\n")) + "\n1. Submit my vote\n2. Cancel");
  if (last !== "1") return END("Cancelled. Nothing was recorded.");
  const receipt = sec.receiptCode();
  try { await q("select cast_vote($1,$2::jsonb,$3)", [v.id, JSON.stringify(choices), receipt]); }
  catch (x) { if (String(x.message).startsWith("RULE:")) return END(x.message.slice(5)); throw x; }
  return END(`Your vote is in.\nReceipt: ${receipt}\nKeep it to check your ballot was recorded.`);
}
