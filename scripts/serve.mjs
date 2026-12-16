// @ts-check
// A small static server for dist/, mounted under a subpath so relative URLs are exercised.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

/** @type {Record<string, string>} */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".sha256": "text/plain; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };

/**
 * @param {string} dir
 * @param {string} base  e.g. "/preview/"
 * @param {number} port  0 for any free port
 * @returns {Promise<{url: string, close: () => void}>}
 */
export function serve(dir, base = "/preview/", port = 0) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url || "/", "http://x").pathname);
    if (!path.startsWith(base)) { res.writeHead(404).end(); return; }
    let rel = normalize(path.slice(base.length));
    if (rel.startsWith("..")) { res.writeHead(403).end(); return; }
    if (rel === "." || rel.endsWith("/")) rel = join(rel, "index.html");
    try {
      const body = await readFile(join(dir, rel));
      res.writeHead(200, { "content-type": TYPES[extname(rel)] || "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end("not found"); }
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => {
    const a = server.address();
    const p = a && typeof a === "object" ? a.port : port;
    ok({ url: `http://127.0.0.1:${p}${base}`, close: () => server.close() });
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dist = new URL("../dist", import.meta.url).pathname;
  const port = Number(process.env.PORT || 4173);
  const { url } = await serve(dist, "/", port);
  console.log(`Serving dist/ at ${url} (Ctrl+C to stop)`);
}
