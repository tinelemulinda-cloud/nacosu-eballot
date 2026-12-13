// Real PDF documents, made in the browser with a copy of pdf-lib kept on this site.
import { ACC_CATS, PROVINCES, DISTRICTS, level } from "./data.js";
const MM = 72 / 25.4, INK = [17, 17, 17], GREY = [90, 90, 90], GREEN = [47, 95, 47], RED = [184, 38, 44], ORANGE = [229, 138, 43];
export const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Africa/Lusaka", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const day = (t) => new Date(t).toLocaleDateString("en-GB", { timeZone: "Africa/Lusaka", day: "numeric", month: "short", year: "numeric" });
const money = (n) => "K" + n.toLocaleString("en-GB");
export function words(n) {
  const a = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), t = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const w = (x) => x < 20 ? a[x] : x < 100 ? t[Math.floor(x / 10)] + (x % 10 ? "-" + a[x % 10] : "") : x < 1000 ? a[Math.floor(x / 100)] + " hundred" + (x % 100 ? " and " + w(x % 100) : "") : w(Math.floor(x / 1000)) + " thousand" + (x % 1000 ? (x % 1000 < 100 ? " and " : " ") + w(x % 1000) : "");
  const s = w(n); return s[0].toUpperCase() + s.slice(1) + " kwacha only";
}
// The built-in PDF fonts only know Western letters, so anything else becomes its nearest plain form.
const plain = (s) => String(s ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF–—•\n]/g, (c) => c.normalize("NFKD").replace(/[^\x20-\x7E]/g, "") || "?");

class Doc {
  static async make(w = 210, h = 297) {
    const L = await import("./vendor/pdf-lib.js"), d = new Doc(); d.L = L; d.W = w; d.H = h; d.pdf = await L.PDFDocument.create();
    d.f = await d.pdf.embedFont(L.StandardFonts.Helvetica); d.b = await d.pdf.embedFont(L.StandardFonts.HelveticaBold); d.page(); return d;
  }
  page() { this.p = this.pdf.addPage([this.W * MM, this.H * MM]); this.y = 16; }
  c(a) { return this.L.rgb(a[0] / 255, a[1] / 255, a[2] / 255); }
  width(s, size, bold) { return (bold ? this.b : this.f).widthOfTextAtSize(s, size) / MM; }
  wrap(s, w, size, bold) {
    const out = [];
    for (const para of plain(s).split("\n")) {
      let l = "";
      for (let word of para.split(" ")) {
        while (this.width(word, size, bold) > w && word.length > 1) { let k = word.length - 1; while (k > 1 && this.width(word.slice(0, k), size, bold) > w) k--; if (l) { out.push(l); l = ""; } out.push(word.slice(0, k)); word = word.slice(k); }
        const t = l ? l + " " + word : word; if (l && this.width(t, size, bold) > w) { out.push(l); l = word; } else l = t;
      }
      out.push(l);
    }
    return out;
  }
  // Text at x,y in millimetres from the top left. Returns the height used.
  text(s, x, y, size = 10, { bold, color = INK, align = "left", w } = {}) {
    const lines = w ? this.wrap(s, w, size, bold) : [plain(s)], lh = size * 0.3528 * 1.25;
    lines.forEach((l, i) => { const tw = align === "left" ? 0 : this.width(l, size, bold); this.p.drawText(l, { x: (x - (align === "center" ? tw / 2 : tw)) * MM, y: (this.H - y - i * lh) * MM, size, font: bold ? this.b : this.f, color: this.c(color) }); });
    return lines.length * lh;
  }
  rect(x, y, w, h, fill, border, bw = 0.3) { this.p.drawRectangle({ x: x * MM, y: (this.H - y - h) * MM, width: w * MM, height: h * MM, ...(fill ? { color: this.c(fill) } : {}), ...(border ? { borderColor: this.c(border), borderWidth: bw * MM } : {}) }); }
  line(x1, y1, x2, y2, color = INK, w = 0.3, dash) { this.p.drawLine({ start: { x: x1 * MM, y: (this.H - y1) * MM }, end: { x: x2 * MM, y: (this.H - y2) * MM }, thickness: w * MM, color: this.c(color), ...(dash ? { dashArray: [4, 4] } : {}) }); }
  async img(uri, x, y, w, h) {
    if (!uri) return; this.cache ||= new Map();
    try {
      if (!this.cache.has(uri)) this.cache.set(uri, await (uri.startsWith("data:image/png") ? this.pdf.embedPng(uri) : this.pdf.embedJpg(uri)));
      const i = this.cache.get(uri), k = Math.min(w / i.width, h / i.height), iw = i.width * k, ih = i.height * k; this.p.drawImage(i, { x: (x + (w - iw) / 2) * MM, y: (this.H - y - (h + ih) / 2) * MM, width: iw * MM, height: ih * MM });
    } catch { /* a picture that cannot be read is left out */ }
  }
  mark(x, y, s) { // the eBallot mark, drawn as shapes
    const k = s / 200, dot = (cx, cy, r, c) => this.p.drawCircle({ x: (x + cx * k) * MM, y: (this.H - y - cy * k) * MM, size: r * k * MM, color: this.c(c) }), bar = (a, b, c, d, col) => this.rect(x + a * k, y + b * k, c * k, d * k, col);
    dot(60, 40, 12, RED); dot(100, 27, 14, [62, 155, 58]); dot(140, 40, 12, ORANGE); bar(44, 62, 32, 40, RED); bar(84, 52, 32, 50, [62, 155, 58]); bar(124, 62, 32, 40, ORANGE); bar(34, 106, 132, 10, INK); bar(26, 122, 148, 66, [62, 155, 58]);
    this.line(x + 74 * k, y + 155 * k, x + 93 * k, y + 172 * k, [255, 255, 255], 13 * k); this.line(x + 93 * k, y + 172 * k, x + 128 * k, y + 137 * k, [255, 255, 255], 13 * k);
  }
  async qr(text, x, y, s) { const { default: qr } = await import("./vendor/qr.js"), m = qr(text), c = s / m.length; m.forEach((r, i) => { for (let j = 0; j < r.length; j++) if (r[j]) { let k = j; while (r[k + 1]) k++; this.rect(x + j * c, y + i * c, (k - j + 1) * c, c + 0.02, INK); j = k; } }); }
  async head(e, title, sub) {
    const m = 15, r = this.W - m; this.mark(m, 10, 20); await this.img(e.logo, r - 20, 10, 20, 20);
    this.text("NACOSU eBallot", m + 24, 16, 13, { bold: true }); this.text(`${e.union_name} Electoral Commission`, m + 24, 21.5, 9, { color: GREY }); this.text(`${e.title}, ${e.institution}`, m + 24, 26, 9, { color: GREY, w: r - m - 48 });
    this.line(m, 34, r, 34, ORANGE, 1); this.text(title, m, 45, 18, { bold: true }); this.y = 51;
    if (sub) this.y += this.text(sub, m, 51, 9.5, { color: GREY, w: r - m }) - 1;
    if (e.is_test) { this.rect(m, this.y, r - m, 8, [251, 233, 233]); this.text("PRACTICE ELECTION: this document is not valid for any official use.", this.W / 2, this.y + 5.3, 9, { bold: true, color: RED, align: "center" }); this.y += 12; } else this.y += 3;
  }
  band(t) { if (this.y > this.H - 50) this.page(); this.rect(15, this.y, this.W - 30, 8, GREEN); this.text(t.toUpperCase(), 18, this.y + 5.5, 10, { bold: true, color: [255, 255, 255] }); this.y += 8; }
  // cols: [heading, width share, bold?]. pics: one picture per row, shown in the first column.
  async table(cols, rows, { size = 8.5, pics } = {}) {
    const T = this.W - 30, sum = cols.reduce((t, c) => t + c[1], 0), w = cols.map((c) => c[1] / sum * T), lh = size * 0.3528 * 1.25;
    const draw = async (cells, head, pic) => {
      const L = cells.map((c, i) => this.wrap(c, w[i] - 3, size, head || cols[i][2])), h = Math.max(pic ? 17 : 0, Math.max(...L.map((l) => l.length)) * lh + 3);
      if (this.y + h > this.H - 18) { this.page(); if (!head) await draw(cols.map((c) => c[0]), true); }
      let x = 15; for (let i = 0; i < cells.length; i++) { this.rect(x, this.y, w[i], h, head ? [232, 240, 229] : null, [200, 200, 194], 0.15); L[i].forEach((t, k) => this.text(t, x + 1.5, this.y + 1.4 + (k + 0.75) * lh, size, { bold: head || cols[i][2] })); x += w[i]; }
      if (pic) await this.img(pic, 16, this.y + 1, w[0] - 2, 15);
      this.y += h;
    };
    await draw(cols.map((c) => c[0]), true); for (const [i, r] of rows.entries()) await draw(r.map(String), false, pics && pics[i]); this.y += 6;
  }
  sign(names) { if (this.y > this.H - 42) this.page(); const n = names.length, w = (this.W - 30 - (n - 1) * 8) / n; this.y += 16; names.forEach((t, i) => { const x = 15 + i * (w + 8); this.line(x, this.y, x + w, this.y); this.text(t, x, this.y + 4.5, 8.5); this.text("Date:", x, this.y + 10, 8.5, { color: GREY }); }); this.y += 16; }
  async save(name) {
    const ps = this.pdf.getPages(); if (!this.nofoot) ps.forEach((p, i) => { this.p = p; this.text(`Made by NACOSU eBallot on ${when(Date.now())}`, 15, this.H - 8, 7.5, { color: GREY }); this.text(`Page ${i + 1} of ${ps.length}`, this.W - 15, this.H - 8, 7.5, { color: GREY, align: "right" }); });
    const u = URL.createObjectURL(new Blob([await this.pdf.save()], { type: "application/pdf" })), a = document.createElement("a"); a.href = u; a.download = name.replace(/[^A-Za-z0-9._-]+/g, "-"); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
}
const who = (n) => n.union_name || `${n.group_name}${n.year ? `, year ${n.year}` : ""}`;

export async function receipt(n, e) {
  const d = await Doc.make(148, 210), f = n.payment; await d.head(e, "Nomination Fee Receipt", "Receipt no. " + f.receipt_no);
  if (e.is_test) { d.text("Practice payment. No money was paid.", 15, d.y, 9.5, { bold: true, color: RED }); d.y += 7; } d.y += 3;
  for (const [l, v] of [["Received from", n.name], ["Student number", n.student_no], ["School or union", who(n)], ["Nominated for", n.title], ["Nomination code", n.code], ["Paid by", `${f.method}${f.payer_end ? `, number ending ${f.payer_end}` : ""}`], ["Transaction reference", f.reference], ["Date and time", when(f.at)], ["Confirmed by", f.confirmed_by]]) { d.text(l, 15, d.y, 9, { color: GREY }); d.y += d.text(v, 56, d.y, 9.5, { bold: true, w: 77 }) + 1; d.line(15, d.y - 2.6, 133, d.y - 2.6, [218, 218, 210], 0.2); d.y += 2; }
  d.rect(15, d.y, 118, 20, [240, 240, 235]); d.text("Amount received", 19, d.y + 7, 9, { color: GREY }); d.text(money(f.amount) + ".00", 129, d.y + 9.5, 19, { bold: true, align: "right" }); d.text(words(f.amount), 19, d.y + 15.5, 9); d.y += 27;
  await d.qr(`${location.origin}/#/e/${e.slug}/noms NF ${f.receipt_no} ${n.code} K${f.amount} ${f.reference}`, 113, d.y - 3, 20); d.text("This receipt covers the nomination fee only. It does not mean the nomination has been approved.", 15, d.y, 8.5, { w: 90 }); d.text("Issued by computer. No signature needed.", 15, d.y + 10, 8, { color: GREY });
  await d.save(`Nomination-Fee-Receipt-${f.receipt_no}.pdf`);
}
export async function certificate(n, e) {
  const d = await Doc.make(), C = { align: "center" }; await d.head(e, "Certificate of Nomination"); d.y += 8; const ph = await picture(n.id, n.pic); if (ph) { await d.img(ph, 91, d.y - 6, 28, 33.6); d.y += 35; }
  d.text("The Electoral Commission certifies that", 105, d.y, 11, C); d.text(n.name, 105, d.y + 12, 23, { ...C, bold: true }); d.text("has been declared duly nominated as a candidate for the office of", 105, d.y + 22, 11, C); d.y += 33; d.y += d.text(n.title.toUpperCase(), 105, d.y, 17, { ...C, bold: true, color: [178, 95, 15], w: 170 }) + 4;
  await d.table([["Detail", 2, true], ["Record", 4]], [["Student number", n.student_no], ["School or union", who(n)], ["Nomination code", n.code], ["Supporters", e.kind === "council" ? `Own union, and ${n.signed} other unions` : `${n.signed} (${n.need_support} required)`], ["Nomination fee", n.payment ? `${money(n.payment.amount)}, receipt ${n.payment.receipt_no}` : "No fee"], ["Declared duly nominated", when(n.decided_at)], ["Petitions close", when(new Date(n.decided_at).getTime() + e.petition_days * 864e5)], ["Manifesto", n.manifesto]], { size: 10 });
  d.sign(["Chairperson, Electoral Commission", "Returning Officer"]); await d.save(`Nomination-Certificate-${n.name}-${n.code}.pdf`);
}
const ST = { collecting: "Collecting supporters", submitted: "Awaiting decision", approved: "Duly nominated", rejected: "Rejected", withdrawn: "Withdrawn" };
export async function nominations(e) {
  const d = await Doc.make(297, 210), l = e.noms.filter((n) => n.status !== "collecting"), c = (s) => l.filter((n) => n.status === s).length;
  await d.head(e, "Register of Nominations", `Received ${l.length}. Duly nominated ${c("approved")}. Rejected ${c("rejected")}. Awaiting decision ${c("submitted")}. Withdrawn ${c("withdrawn")}.`);
  await d.table([["Position", 3, true], ["Candidate", 3, true], ["Student no.", 1.8], ["School or union", 3], ["Code", 2.2], ["Support", 1.6], ["Fee receipt", 2.6], ["Status", 1.8], ["Reason", 4]], l.map((n) => [n.title, n.name, n.student_no, who(n), n.code, n.signed, n.payment ? n.payment.receipt_no : n.due ? "Not paid" : "No fee", ST[n.status], n.reason]));
  const pt = e.petitions.map((t) => [(e.noms.find((n) => n.id === t.nom_id) || {}).name, t.student_no, when(t.at), t.grounds, t.outcome ? `${t.outcome[0].toUpperCase() + t.outcome.slice(1)}. ${t.note}` : "Not decided"]);
  if (pt.length) { d.band("Petitions"); await d.table([["Against", 2, true], ["Filed by", 1.4], ["Date", 2], ["Grounds", 5], ["Decision", 4]], pt); }
  d.sign(["Chairperson, Electoral Commission", "Returning Officer", "NACOSU Observer"]); await d.save(`Register-of-Nominations-${e.union_name}.pdf`);
}
export async function idCard(a, e) {
  const d = await Doc.make(85.6, 54), cat = ACC_CATS.find((c) => c.id === a.cat), col = [1, 3, 5].map((i) => parseInt(cat.c.slice(i, i + 2), 16)); d.nofoot = true;
  await d.img(e.logo, 3, 2.5, 8, 8); d.text(e.institution, e.logo ? 13 : 4, 5.6, 6.2, { bold: true, w: 58 }); d.text(`${e.union_name} elections, Electoral Commission`, e.logo ? 13 : 4, 10.4, 5, { color: GREY }); d.mark(74.5, 2, 8.5); d.line(0, 12, 85.6, 12, [218, 218, 210], 0.2);
  await d.img(a.photo, 3.5, 14.5, 19, 22.8); const h = d.text(a.name, 25, 18, 9, { bold: true, w: 37 }); d.text(cat.t, 25, 18 + h, 6.3, { w: 37 }); d.text(a.org, 25, 18 + h + 3.2, 6.3, { w: 37 }); d.text(a.acc_no, 25, 34.2, 6.3, { bold: true }); d.text("Valid until " + day(a.valid_until), 25, 37.4, 5.8);
  await d.qr(`${location.origin}/#/a/${a.ver}`, 64, 14.5, 18.5); d.text("Scan to check", 73.2, 36, 5, { color: GREY, align: "center" });
  if (e.is_test) d.text("PRACTICE ELECTION: NOT VALID", 42.8, 43.6, 7, { bold: true, color: RED, align: "center" });
  d.rect(0, 46, 85.6, 8, a.valid ? col : [119, 119, 119]); d.text(a.valid ? "ACCREDITED: " + cat.t.toUpperCase() : "NOT VALID", 42.8, 51, 7, { bold: true, color: [255, 255, 255], align: "center" });
  d.page(); d.text("Conditions of accreditation", 4, 6, 7.5, { bold: true }); let y = 10.5;
  for (const t of ["1. Wear this card where it can be seen inside polling and counting areas.", "2. It is personal and may not be lent to anyone.", "3. Follow the Electoral Code of Conduct and the instructions of the Electoral Commission.", "4. The Commission may revoke this accreditation at any time.", "5. Scan the QR code on the front to check that this card is genuine."]) y += d.text(t, 4, y, 6, { w: 77 }) + 0.8;
  d.line(4, 42, 40, 42); d.text("Chairperson, Electoral Commission", 4, 45, 5.4); d.text(`If found, return to the ${e.union_name} Electoral Commission.`, 4, 50, 5.4); await d.save(`Accreditation-${a.acc_no}.pdf`);
}
export async function accreditations(e, photos) {
  const d = await Doc.make(297, 210), l = e.accs.filter((a) => a.acc_no); await d.head(e, "Register of Accredited Persons", ACC_CATS.map((c) => `${c.t}: ${l.filter((a) => a.cat === c.id && a.status === "approved").length}`).join(". ") + ".");
  await d.table([["", 1.2], ["Number", 3, true], ["Name", 3, true], ["Category", 2.4], ["Represents", 3], ["ID", 2], ["Phone", 2], ["Valid until", 1.8], ["Status", 1.4]], l.map((a) => ["", a.acc_no, a.name, ACC_CATS.find((c) => c.id === a.cat).t, a.org, `${a.id_type} ending ${a.id_end}`, a.phone, day(a.valid_until), a.valid ? "Valid" : a.status === "revoked" ? "Revoked" : "Expired"]), { pics: l.map((a) => photos[a.id]) });
  d.sign(["Chairperson, Electoral Commission", "Returning Officer"]); await d.save(`Register-of-Accreditation-${e.union_name}.pdf`);
}
export async function register(e, rows) {
  const d = await Doc.make(); await d.head(e, "Voters' Register", `${rows.length} registered voters`);
  await d.table([["#", 0.8], ["Student no.", 2], ["Name", 3.6, true], [e.kind === "council" ? "Province, district, union" : "School", 3.6], ["Year", 0.9], ["Signature on voting day", 3]], rows.map((r, i) => [i + 1, r.student_no, r.name, [r.group_name, r.subgroup, r.union_name].filter(Boolean).join(", "), r.year || "", ""]));
  d.sign(["Chairperson, Electoral Commission", "Registrar or Dean of Students"]); await d.save(`Voters-Register-${e.union_name}.pdf`);
}
// start = 0 makes one specimen. Council papers are printed for one area at a time.
async function picture(id, pic) { // a candidate's photo, ready to place on a page
  if (!pic) return null; const { picUrl } = await import("./ui.js"), r = await fetch(picUrl(id, pic)); if (!r.ok) throw new Error("A candidate's photo could not be loaded. Try again.");
  const b = await r.blob(); return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
}
export async function ballots(e, posts, start, n, area) {
  const pics = {}; for (const c of posts.flatMap((p) => p.candidates)) if (c.pic) pics[c.id] = await picture(c.nom, c.pic);
  const d = await Doc.make(); d.nofoot = true; const L = 44, W = 210, H = 297;
  for (let k = 0; k < (start ? n : 1); k++) {
    if (k) d.page(); const serial = start ? `${e.union_name}-${String(start + k).padStart(6, "0")}` : "SPECIMEN"; let y;
    const top = async (first) => {
      d.line(38, 8, 38, H - 8, [130, 130, 130], 0.3, true);
      if (first) { d.text("COUNTERFOIL", 8, 18, 9, { bold: true }); d.text(e.title, 8, 25, 8, { w: 27 }); d.text(serial, 8, 46, 8.5, { bold: true }); d.text("Student no.", 8, 58, 8); d.line(8, 67, 34, 67); d.text("Issued by", 8, 76, 8); d.line(8, 85, 34, 85); }
      await d.img(e.logo, L, 10, 18, 18); d.mark(W - 30, 10, 18); d.text(e.institution, 121, 14, 10, { bold: true, align: "center", w: 105 }); d.text("BALLOT PAPER", 121, 31, 19, { bold: true, align: "center" }); d.text(`Serial no. ${serial}`, W - 12, 39, 9, { bold: true, align: "right" }); if (area) d.text(area, L, 39, 9, { bold: true });
      d.rect(L, 42, W - 12 - L, 15, [243, 243, 238]); d.text("Mark an X in the box next to your choice for each post. A paper with too many marks for a post, or any mark that identifies you, is rejected for that post. Fold it so your marks cannot be seen.", L + 3, 47, 8.5, { w: W - 18 - L });
      if (!start || e.is_test) d.text(start ? "PRACTICE: not valid for voting" : "SPECIMEN: for voter education only, not valid for voting", 121, H - 6, 8, { bold: true, color: RED, align: "center" }); y = 62;
    };
    await top(true);
    for (const p of posts) {
      const any = p.candidates.some((c) => pics[c.id]), h = any ? 21 : 12, tx = L + (any ? 29 : 12), m = h / 2;
      if (y + 8 + p.candidates.length * h > H - 42 && y > 62) { d.page(); await top(false); }
      d.rect(L, y, W - 12 - L, 7, INK); d.text(`${p.title.toUpperCase()}: VOTE FOR ${p.seats > 1 ? "UP TO " + p.seats : "ONE"}`, L + 3, y + 4.9, 9, { bold: true, color: [255, 255, 255] }); y += 7;
      for (const [i, c] of p.candidates.entries()) {
        if (y + h > H - 38) { d.page(); await top(false); } // a very long list carries on to the next page
        d.rect(L, y, W - 12 - L, h, null, [170, 170, 165], 0.2); d.text(String(i + 1), L + 5, y + m + 1.3, 11, { bold: true, align: "center" }); if (pics[c.id]) await d.img(pics[c.id], L + 10, y + 1.2, 15.5, 18.6);
        d.text(c.name, tx, y + m - 0.7, 11, { bold: true }); d.text(c.detail || "", tx, y + m + 3.6, 8, { color: GREY }); d.rect(W - 25, y + m - 4.3, 8.6, 8.6, null, INK, 0.6); y += h;
      } y += 4;
    }
    d.p.drawCircle({ x: (L + 16) * MM, y: 24 * MM, size: 12 * MM, borderColor: d.c([150, 150, 150]), borderWidth: 0.8 }); d.text("Official stamp", L + 16, H - 24 * 1 + 15.5, 7, { color: GREY, align: "center" }); d.text("A ballot paper without the official stamp is invalid.", L + 34, H - 9 - 1, 8, { color: GREY });
  }
  await d.save(start ? `Ballot-Papers-${e.union_name}-${String(start).padStart(6, "0")}-${String(start + n - 1).padStart(6, "0")}.pdf` : `Specimen-Ballot-${e.union_name}.pdf`);
}
export function elected(p) {
  if (!p) return "No nominee"; const v = p.candidates.map((c) => c.votes), cut = [...v].sort((a, b) => b - a)[p.seats - 1] || 0, above = v.filter((x) => x > cut).length, at = v.filter((x) => x === cut).length, tie = cut > 0 && above + at > p.seats;
  const win = p.candidates.filter((c) => c.votes && (c.votes > cut || (c.votes === cut && !tie))).map((c) => c.name); if (tie) win.push("Tie: " + p.candidates.filter((c) => c.votes === cut).map((c) => c.name).join(" / ")); return win.join(" and ") || "No votes";
}
export async function results(e) {
  const d = await Doc.make(), reg = e.turnout.reduce((t, g) => t + g.registered, 0), v = e.turnout.reduce((t, g) => t + g.voted, 0), R = e.results, votes = (p) => p ? p.candidates.map((c) => `${c.name}: ${c.votes}`).join("; ") + `; Abstained: ${p.abstain}` : "";
  await d.head(e, "Declaration of Results", `Online votes: ${v} of ${reg} registered voters (${reg ? Math.round(v / reg * 100) : 0}%). Voting closed ${when(e.ended_at || e.closes_at)}.${e.paper ? ` Paper ballots issued: ${e.paper}. They are NOT included in these counts.` : ""}`);
  const T = [["Position", 3, true], ["Elected", 3, true], ["Votes", 5]], short = (t) => t.replace(/, [^,]+$/, "");
  if (e.kind !== "council") await d.table(T, [...R.map((p) => [p.title, elected(p), votes(p)]), ...(e.empty || []).map((t) => [t, "No nominee", "A new election must be held for this post"])], { size: 9.5 });
  else {
    d.band("National Executive"); await d.table(T, R.filter((p) => level(p) === "national").map((p) => [p.title, elected(p), votes(p)]), { size: 9 });
    for (const pr of PROVINCES) {
      const a = R.filter((p) => p.only_group === pr), b = R.filter((p) => (p.only_group || "").startsWith(pr + " / ")); if (!a.length && !b.length) continue; d.page();
      if (a.length) { d.band(`A. ${pr} provincial administration`); await d.table(T, a.map((p) => [short(p.title), elected(p), votes(p)]), { size: 9 }); }
      if (b.length) { const cell = (p) => p ? `${elected(p)}\n(${votes(p)})` : "No nominee"; d.band(`B. ${pr} district coordinators`); await d.table([["District", 2, true], ["Coordinator", 4], ["Vice Coordinator", 4]], DISTRICTS[pr].map((x) => { const q = b.filter((p) => p.only_group === `${pr} / ${x}`); return [x, cell(q.find((p) => !p.title.startsWith("Vice"))), cell(q.find((p) => p.title.startsWith("Vice")))]; }), { size: 9 }); }
    }
  }
  if (d.y > d.H - 70) d.page(); d.text("Results fingerprint", 15, d.y, 9.5, { bold: true }); d.text(e.fingerprint, 15, d.y + 5, 8.5, { w: 180 }); d.y += 12; d.sign(["Returning Officer", "Dean of Students", "NACOSU Observer"]); await d.save(`Declaration-of-Results-${e.union_name}.pdf`);
}

// A poster with a large QR code, then a one-page guide to hand out.
export async function poster(e, url) {
  const d = await Doc.make(); d.nofoot = true; const W = [255, 255, 255], C = { align: "center" }, by = `${e.status === "draft" ? "Voting is planned to close" : "Voting closes"} ${when(e.closes_at)}`;
  d.rect(0, 0, 210, 92, INK); if (e.logo) { d.rect(90, 9, 30, 30, W); await d.img(e.logo, 92, 11, 26, 26); } else { d.rect(90, 9, 30, 30, W); d.mark(92, 11, 26); }
  d.text(e.title, 105, 56, 30, { ...C, bold: true, color: W, w: 185 }); d.text(e.institution, 105, 86, 13, { ...C, color: W });
  d.text("Vote on your phone", 105, 112, 34, { ...C, bold: true }); d.text("Scan this with your camera", 105, 123, 14, { ...C, color: GREY }); await d.qr(url, 60, 130, 90);
  ["Type your student number", "Enter the code from your email", "Choose, then submit"].forEach((t, i) => { const x = 37 + i * 68; d.p.drawCircle({ x: x * MM, y: (297 - 238) * MM, size: 7.5 * MM, color: d.c(ORANGE) }); d.text(String(i + 1), x, 240.6, 20, { ...C, bold: true }); d.text(t, x, 253, 13, { ...C, bold: true, w: 56 }); });
  d.rect(0, 270, 210, 27, [47, 95, 47]); d.text(by, 105, 281, 15, { ...C, bold: true, color: W }); d.text("Never share your code. Nobody from the commission will ask for it.", 105, 289, 11, { ...C, color: W }); if (e.is_test) d.text("PRACTICE ELECTION", 105, 266, 13, { ...C, bold: true, color: RED });
  d.page(); await d.head(e, "How to vote", by); d.y += 6; const part = (t, l) => { d.text(t, 15, d.y + 4, 14, { bold: true }); d.y += 11; l.forEach((x, i) => { d.text(`${i + 1}`, 18, d.y, 11, { bold: true, color: [178, 95, 15] }); d.y += d.text(x, 25, d.y, 11, { w: 168 }) + 2; }); d.y += 4; };
  part("Before voting day", ["Check that you are on the register: open the link, then tap Am I registered.", "Make sure you can open the email address on the register.", "If anything is wrong, tell the Electoral Commission before voting opens. The register is locked after that."]);
  part("To vote", ["Scan the QR code, or type the address below. Tap Vote now.", "Type your student number. Open the email we send and enter the 6-digit code. It works for 10 minutes.", "Choose one post at a time, or abstain. Check your choices, then tap Submit my vote. You cannot change it afterwards.", "Keep your receipt code. Use it on the receipt board to check that your ballot was recorded. It never shows who you voted for."]);
  part("Stay safe", ["Vote alone. Never give your code or your receipt to anyone.", "Each student votes once, on any phone. You can share a phone with a friend, one after the other.", "Report anyone who offers to vote for you or asks for your code."]);
  await d.qr(url, 15, d.y + 2, 32); d.text("Address", 53, d.y + 8, 9, { color: GREY }); d.text(url, 53, d.y + 13, 10, { bold: true, w: 140 }); d.text("Electoral Commission contact", 53, d.y + 26, 9, { color: GREY }); d.line(53, d.y + 34, 195, d.y + 34);
  await d.save(`Voting-Poster-and-Guide-${e.union_name}.pdf`);
}

// A NACOSU leader's ID card, the size of a bank card. Front: name, NRC, position, post, photo and QR code.
export async function leaderCard(l) {
  const { position } = await import("./ids.js"), d = await Doc.make(85.6, 54), navy = [17, 17, 17]; d.nofoot = true;
  d.mark(3, 2, 8.5); d.text("National Council of Students' Unions", 13, 5.6, 6.6, { bold: true, w: 60 }); d.text("NACOSU LEADER'S ID", 13, 10.2, 5.4, { color: GREY }); d.line(0, 12, 85.6, 12, [218, 218, 210], 0.2);
  await d.img(l.photo, 3.5, 14.5, 19, 22.8);
  let y = 17.4; const row = (k, v, big) => { d.text(k, 25, y, 4.6, { color: GREY }); y += 2.3; y += d.text(v, 25, y, big ? 8.2 : 6, { bold: !!big, w: 38 }) + 0.6; };
  row("Name", l.name, true); row("Position", position(l)); row("Post", l.post); row("NRC", l.nrc);
  await d.qr(`${location.origin}/#/l/${l.ver}`, 65, 14.5, 18); d.text("Scan to check", 74, 35.6, 4.8, { color: GREY, align: "center" });
  d.text(l.card_no, 74, 39.6, 5, { bold: true, align: "center" }); d.text("Valid until " + day(l.valid_until), 74, 42.6, 4.8, { align: "center" });
  d.rect(0, 46, 85.6, 8, l.valid ? navy : [119, 119, 119]); d.text(l.valid ? "NACOSU LEADER" : "NOT VALID", 42.8, 51, 7, { bold: true, color: [255, 255, 255], align: "center" });
  d.page(); d.text("Conditions", 4, 6, 7.5, { bold: true }); let t = 10.5;
  for (const c of ["1. This card shows that the holder serves NACOSU in the position and post on the front.", "2. It is personal and may not be lent to anyone.", "3. It ends on the date shown, or earlier if the holder leaves the post.", "4. NACOSU may revoke it at any time.", "5. Scan the QR code on the front to check that it is genuine and still valid."]) t += d.text(c, 4, t, 5.6, { w: 77 }) + 1;
  d.line(4, 44, 40, 44); d.text("Secretary General, NACOSU", 4, 47, 5.4); d.text("If found, return to NACOSU.", 4, 51, 5.4); await d.save(`NACOSU-Leader-ID-${l.card_no.split("/").slice(-2).join("-")}-${l.name}.pdf`);
}

// Everything about an election, downloaded before it is deleted.
export async function record(e) {
  const d = await Doc.make(), S = { draft: "Being set up", open: "Voting open", closed: "Voting closed, results not published", published: "Results published" }, voted = e.turnout.reduce((t, g) => t + g.voted, 0);
  await d.head(e, "Election Record", `Downloaded on ${when(e.made_at)} before the election was deleted from eBallot. Keep it with the Commission's papers.`);
  d.band("Summary");
  await d.table([["Detail", 2, true], ["Record", 4]], [["Type", e.is_test ? "Practice" : "Official"], ["Status", S[e.status]], [e.status === "draft" ? "Voting was set to close" : "Voting closed", when(e.ended_at || e.closes_at)],
    ["Registered voters", e.register.total], ["Voted online", `${voted}${e.register.total ? ` (${Math.round(voted / e.register.total * 100)}%)` : ""}`], ["Paper ballots issued", e.paper],
    ["Commission members", e.members.map((m) => m.name + (m.accepted ? "" : " (invited)")).join(", ") || "None"], ["Audit log", e.log.intact ? `Intact, ${e.log.entries.length} entries` : "CHANGED outside the system"],
    ["Last audit entry fingerprint", e.log.head || "None"], ["Results fingerprint", e.fingerprint || "Results were not published"]], { size: 9.5 });
  if (e.results) { d.band("Results"); await d.table([["Position", 3, true], ["Elected", 3, true], ["Votes", 5]], [...e.results.map((p) => [p.title, elected(p), p.candidates.map((c) => `${c.name}: ${c.votes}`).join("; ") + `; Abstained: ${p.abstain}`]), ...e.empty.map((t) => [t, "No nominee", ""])], { size: 9 }); }
  else { d.band("Results"); d.y += 2; d.y += d.text(e.status === "draft" ? "Voting never opened, so there are no results." : "The results were not published. Votes are not shown in this record.", 15, d.y + 3, 9.5, { w: 180 }) + 6; }
  if (voted) { d.band("Turnout"); await d.table([["Group", 4, true], ["Registered", 1.5], ["Voted", 1.5]], e.turnout.map((g) => [g.name, g.registered, g.voted])); }
  if (e.noms.length) { d.band("Nominations"); await d.table([["Position", 3, true], ["Candidate", 3, true], ["Student no.", 1.8], ["Code", 2], ["Fee", 2], ["Status", 2], ["Reason", 3]], e.noms.map((n) => [n.title, n.name, n.student_no, n.code, n.payment ? `${money(n.payment.amount)}, ${n.payment.receipt_no}` : n.due ? "Not paid" : "No fee", ST[n.status], n.reason || ""]), { size: 8 }); }
  if (e.petitions.length) { d.band("Petitions"); await d.table([["Against", 2, true], ["Filed by", 1.4], ["Date", 2], ["Grounds", 4], ["Decision", 4]], e.petitions.map((t) => [(e.noms.find((n) => n.id === t.nom_id) || {}).name, t.student_no, when(t.at), t.grounds, t.outcome ? `${t.outcome}. ${t.note}` : "Not decided"]), { size: 8 }); }
  if (e.payments.length) { const nm = (k) => (e.noms.find((n) => n.id === k) || {}).name || ""; d.band(`Fees paid: ${money(e.payments.filter((y) => !y.practice).reduce((t, y) => t + y.amount, 0))}`); await d.table([["Receipt", 2.4, true], ["Candidate", 3], ["Amount", 1.3], ["Paid by", 2.6], ["Reference", 2.6], ["Date", 2.2], ["Confirmed by", 2]], e.payments.map((y) => [y.receipt_no, nm(y.nom_id), money(y.amount) + (y.practice ? " (practice)" : ""), y.method + (y.payer_end ? `, ending ${y.payer_end}` : ""), y.reference, when(y.at), y.confirmed_by]), { size: 8 }); }
  d.band("Audit log"); await d.table([["Time", 2.2], ["By", 2], ["What happened", 6]], e.log.entries.map((l) => [when(l.at), l.actor, l.message]), { size: 7.5 });
  d.sign(["System owner", "Chairperson, Electoral Commission"]); await d.save(`Election-Record-${e.union_name}-${e.title}.pdf`);
}
