// Sends codes by email, through Resend (needs a domain) or a Gmail account (no domain, but a daily limit).
import { sendSmtp } from "./smtp.js";
const env = process.env, resend = () => !!(env.RESEND_API_KEY && env.MAIL_FROM), gmail = () => !!(env.GMAIL_USER && env.GMAIL_APP_PASSWORD);
export const mailReady = () => resend() || gmail();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const stop = (m) => { throw Object.assign(new Error(m), { status: 502 }); };

export const sendCode = (to, code, institution) => send(to, "Your NACOSU eBallot code",
  `${code} is your code for ${institution}.\n\nIt expires in 10 minutes. Never share it. NACOSU and the Electoral Commission will never ask you for it.\n\nIf you did not ask for a code, tell your Electoral Commission.`,
  `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;color:#111"><p style="font-size:20px;font-weight:bold">NACOSU eBallot</p><p>Your code for ${esc(institution)}:</p><p style="font-size:34px;font-weight:bold;letter-spacing:6px;background:#ECECE6;padding:16px;text-align:center;border-radius:10px">${code}</p><p>It expires in 10 minutes. Never share it. NACOSU and the Electoral Commission will never ask you for it.</p><p style="color:#5C5C57">If you did not ask for a code, tell your Electoral Commission.</p></div>`);
export const sendTest = (to) => send(to, "NACOSU eBallot test email", "Email is working. Students can now receive their codes.", '<p style="font-family:Arial,sans-serif">Email is working. Students can now receive their codes.</p>');

export const sendReset = (to, link) => send(to, "Reset your NACOSU eBallot password", `Someone asked to reset the password for your Electoral Commission account.\n\nTo choose a new one, open this link within 1 hour:\n${link}\n\nIf it was not you, ignore this email. Your password has not changed.`,
  `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;color:#111"><p style="font-size:20px;font-weight:bold">NACOSU eBallot</p><p>Someone asked to reset the password for your Electoral Commission account.</p><p><a href="${esc(link)}" style="display:inline-block;background:#111;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none">Choose a new password</a></p><p>The link works once, for 1 hour. If it was not you, ignore this email. Your password has not changed.</p></div>`);

export const sendBackup = (to, file, note) => send(to, `NACOSU eBallot backup, ${file.name.slice(15, 25)}`, `Your eBallot backup is attached.\n\n${note}\n\nIt is locked with your backup phrase. Keep this email. Do not forward it.`, `<div style="font-family:Arial,sans-serif;color:#111"><p>Your eBallot backup is attached.</p><p>${esc(note)}</p><p>It is locked with your backup phrase. Keep this email. Do not forward it.</p></div>`, file);
// Reminders. Resend can send 100 at once. A Gmail account is only used for a very small register.
export const bulkReady = () => resend();
export async function sendReminders(list, r) {
  const subject = r.kind === "open" ? `Voting is open: ${r.title}` : `Voting closes soon: ${r.title}`, text = `${r.kind === "open" ? "Voting is now open" : "Voting closes soon"} for ${r.title}, ${r.institution}.\n\nVote here: ${r.link}\nVoting closes: ${r.closes}\n\nYou need your student number. A code is emailed to you when you sign in. Never share it.${r.kind === "open" ? "" : "\n\nIf you have just voted, ignore this email."}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;color:#111"><p style="font-size:20px;font-weight:bold">${r.kind === "open" ? "Voting is open" : "Voting closes soon"}</p><p>${esc(r.title)}, ${esc(r.institution)}</p><p><a href="${esc(r.link)}" style="display:inline-block;background:#111;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none">Go to the election</a></p><p>Voting closes ${esc(r.closes)}.</p><p style="color:#5C5C57">You need your student number. A code is emailed to you when you sign in. Never share it.${r.kind === "open" ? "" : " If you have just voted, ignore this email."}</p></div>`;
  if (!resend()) { for (const to of list) await send(to, subject, text, html); return; }
  const x = await fetch("https://api.resend.com/emails/batch", { method: "POST", signal: AbortSignal.timeout(20000), headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" }, body: JSON.stringify(list.map((to) => ({ from: env.MAIL_FROM, to: [to], subject, text, html }))) }).catch(() => null);
  if (!x || !x.ok) { console.error("reminders failed", x && x.status); stop("The reminder emails could not all be sent. Try again in a few minutes."); }
}

async function send(to, subject, text, html, file) {
  if (!mailReady()) stop("Email is not set up yet. Contact the Electoral Commission.");
  if (!resend()) {
    for (let i = 0; ; i++) try { return await sendSmtp({ host: env.SMTP_HOST || "smtp.gmail.com", port: +(env.SMTP_PORT || 465), user: env.GMAIL_USER.trim(), pass: env.GMAIL_APP_PASSWORD.replace(/\s/g, ""), name: "NACOSU eBallot", to, subject, text, html, file }); }
    catch (e) {
      // Gmail turns some connections away when many arrive together. Those are worth another try.
      if (i < 3 && ((e.code >= 400 && e.code < 500) || e.step === undefined) && e.message !== "bad address") { await new Promise((d) => setTimeout(d, 600 * 2 ** i + Math.random() * 600)); continue; }
      console.error("email failed", e.code || e.message, "step", e.step ?? "-");
      if (e.step === 2) stop("Gmail did not accept the sign-in. The commission must check the Gmail address and app password.");
      if (e.step > 2 && e.code >= 500) stop("The email could not be sent. The address may be wrong, or today's Gmail limit may have been reached. Contact the Electoral Commission.");
      stop("We couldn't send the email. Try again in a minute.");
    }
  }
  const body = JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html, ...(file ? { attachments: [{ filename: file.name, content: file.data.toString("base64") }] } : {}) });
  for (let i = 0; ; i++) {
    let r;
    try {
      r = await fetch("https://api.resend.com/emails", { method: "POST", body, signal: AbortSignal.timeout(file ? 25000 : 8000),
        headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" } });
    } catch (e) { console.error("email failed", e.name); break; }
    if (r.ok) return;
    // Busy moment: wait a little and try again. Never log the message itself, because it holds the code.
    if (r.status === 429 && i < 3) { await new Promise((d) => setTimeout(d, 500 * 2 ** i + Math.random() * 500)); continue; }
    console.error("email failed", r.status); break;
  }
  stop("We couldn't send the email. Try again in a minute.");
}
