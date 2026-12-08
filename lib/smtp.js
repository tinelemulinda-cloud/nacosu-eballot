// A small sender for mail accounts such as Gmail, over an encrypted connection.
import tls from "node:tls";
const b64 = (s) => Buffer.from(s, "utf8").toString("base64"), clean = (s) => String(s).replace(/[\r\n]/g, " ");

export function sendSmtp({ host, port = 465, user, pass, name, to, subject, text, html, file }) {
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(to)) return Promise.reject(new Error("bad address"));
  const mark = "eb" + Date.now().toString(36) + Math.random().toString(36).slice(2), part = (type, s) => `--${mark}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(s).replace(/.{76}/g, "$&\r\n")}\r\n`;
  const inner = part("text/plain", text) + part("text/html", html) + `--${mark}--\r\n`, out = "f" + mark;
  const message = [`From: ${clean(name)} <${user}>`, `To: <${to}>`, `Subject: =?utf-8?B?${b64(clean(subject))}?=`, `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`, `Message-ID: <${mark}@${user.split("@")[1]}>`, "Auto-Submitted: auto-generated", "MIME-Version: 1.0", ...(file ? [`Content-Type: multipart/mixed; boundary="${out}"`, "", `--${out}`] : []), `Content-Type: multipart/alternative; boundary="${mark}"`, "", ""].join("\r\n") + inner
    + (file ? `--${out}\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="${file.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${file.data.toString("base64").replace(/.{76}/g, "$&\r\n")}\r\n--${out}--\r\n` : "");
  // Each step: what to send, and the reply code that means yes.
  const steps = [[null, 220], ["EHLO eballot", 250], ["AUTH PLAIN " + b64(`\0${user}\0${pass}`), 235], [`MAIL FROM:<${user}>`, 250], [`RCPT TO:<${to}>`, 250], ["DATA", 354], [message + ".", 250]];
  return new Promise((ok, no) => {
    let i = 0, buf = "", done = false;
    const s = tls.connect({ host, port, servername: host }), end = (e) => { if (done) return; done = true; clearTimeout(t); if (e) { s.destroy(); no(e); } else { s.end("QUIT\r\n"); ok(); } };
    const t = setTimeout(() => end(new Error("timeout")), file ? 25000 : 15000);
    s.setEncoding("utf8"); s.on("error", end); s.on("close", () => end(new Error("closed")));
    s.on("data", (d) => {
      buf += d; const m = buf.match(/^(?:\d{3}-.*\r?\n)*(\d{3})(?: .*)?\r?\n$/); if (!m || done) return; buf = "";
      // Only the code numbers are kept: the server's own words can repeat the address.
      if (+m[1] !== steps[i][1]) return end(Object.assign(new Error("refused"), { code: +m[1], step: i }));
      if (++i === steps.length) end(); else s.write(steps[i][0] + "\r\n");
    });
  });
}
