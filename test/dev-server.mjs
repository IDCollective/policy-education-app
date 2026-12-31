// Local stand-in for the web app: the real backend code against the fakes, plus the static page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createFakes, loadBackend, tab, setCell } from './fakes.mjs';

const SITE = fileURLToPath(new URL('../site/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
  '.webp': 'image/webp', '.webmanifest': 'application/manifest+json'
};

export function startServer(port = 8787, options = {}) {
  const fakes = createFakes(options);
  // Made-up values so turning texts_live on works here. Nothing leaves this machine.
  fakes.properties.set('TWILIO_SID', 'AC_fake').set('TWILIO_TOKEN', 'fake').set('TWILIO_FROM', '+15125550100');
  const app = loadBackend(fakes);
  app.setup();

  const sendJson = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };

  const readBody = async (req) => {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      // Keep just enough for the backend to see it is too big.
      if (size <= 64 * 1024) chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/exec') {
        const parameter = Object.fromEntries(url.searchParams);
        const out = req.method === 'POST'
          ? app.doPost({ parameter, postData: { contents: await readBody(req), type: req.headers['content-type'] } })
          : app.doGet({ parameter });
        return sendJson(res, 200, out.getContent());
      }
      if (url.pathname === '/__state') {
        return sendJson(res, 200, {
          tabs: Object.fromEntries(fakes.ss.sheets.map((s) => [s.name, tab(fakes, s.name)])),
          events: fakes.events,
          mail: fakes.mail,
          texts: fakes.fetches.map((f) => f.options.payload)
        });
      }
      if (url.pathname === '/__set' && req.method === 'POST') {
        // Body: {"texts_live":"yes"} or {"key":"texts_live","value":"yes"}.
        const data = JSON.parse(await readBody(req));
        const pairs = data.key ? [[data.key, data.value]] : Object.entries(data);
        for (const [key, value] of pairs) setCell(fakes, 'Settings', { key }, 'value', String(value));
        return sendJson(res, 200, { ok: true });
      }
      let name = decodeURIComponent(url.pathname);
      if (name.endsWith('/')) name += 'index.html';
      const file = path.join(SITE, name);
      if (!file.startsWith(SITE)) throw new Error('outside site');
      let body = await readFile(file);
      if (name === '/config.js') body = body.toString('utf8').replace(/ENDPOINT:\s*(['"]).*?\1/, "ENDPOINT: '/exec'");
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch (err) {
      res.writeHead(url404(err) ? 404 : 400, { 'Content-Type': 'text/plain' });
      res.end(url404(err) ? 'Not found' : 'Bad request');
    }
  });
  const url404 = (err) => err.code === 'ENOENT' || err.code === 'EISDIR' || err.message === 'outside site';

  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, fakes, app })));
}

// `node --test test/` loads every file here, so only start when run by hand.
if (process.argv[1] === fileURLToPath(import.meta.url) && !process.env.NODE_TEST_CONTEXT) {
  const { server } = await startServer(Number(process.argv[2]) || 8787);
  console.log(`http://127.0.0.1:${server.address().port}/`);
}
