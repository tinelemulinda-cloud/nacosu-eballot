// Runs the app on your own computer: npm install, then DATABASE_URL=... SESSION_SECRET=... SETUP_KEY=... npm run dev
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { handle } from "../api/index.js";

const root = new URL("../public/", import.meta.url);
const headers = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url))).headers[0].headers;
const types = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json" };

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + req.headers.host);
  if (url.pathname === "/api") {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await handle(new Request(url, { method: req.method, headers: req.headers, body: req.method === "POST" ? Buffer.concat(chunks) : undefined }));
    res.writeHead(r.status, { "content-type": r.headers.get("content-type"), "set-cookie": r.headers.getSetCookie(), "cache-control": r.headers.get("cache-control") || "no-store" });
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const file = new URL("." + (url.pathname === "/" ? "/index.html" : url.pathname), root);
  try {
    if (!file.href.startsWith(root.href)) throw 0;
    const data = await readFile(file);
    for (const h of headers) if (h.key !== "Strict-Transport-Security") res.setHeader(h.key, h.value);
    res.writeHead(200, { "content-type": types[file.pathname.split(".").pop()] || "application/octet-stream" }); res.end(data);
  } catch { res.writeHead(404); res.end("Not found"); }
});
if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(process.env.PORT || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));
