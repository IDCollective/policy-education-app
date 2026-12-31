// Local stand-in for the web app: the real backend code against the fakes, plus the static page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createFakes, loadBackend, tab, setCell } from './fakes.mjs';

// Made-up bills, so the page can be tried here. None of these are real.
export function sampleBills() {
  const rows = [
    ['HB 9001', ['data-centers'], 1, 'Water reports from large data centers', 'Large data centers would tell the state how much water they use each year.', 'People who share a water supply with a large data center.'],
    ['HB 9002', ['education'], 2, 'Telling families about AI in class', 'Schools would tell families which AI tools students use in class.', 'Students, parents and teachers in public schools.'],
    ['SB 9003', ['data-centers'], 3, 'Who pays for new power lines', 'Large data centers would pay more of the cost of the power lines built for them.', 'Households and small businesses that pay an electric bill.'],
    ['HB 9004', ['pricing'], 4, 'Rent set by computer programs', 'Landlords would say when a computer program helps set the rent.', 'People who rent their homes.'],
    ['SB 9005', ['data-centers'], 5, 'Notice before a data center is built', 'Neighbors would hear about a large data center before building starts.', 'People who live near a planned site.'],
    ['HB 9006', ['education', 'checking-ai'], 6, 'A person reviews AI grading', 'A teacher would check any grade that an AI tool suggests.', 'Students and teachers.'],
    ['HB 9007', ['data-centers'], 7, 'Backup generator noise', 'Cities could set noise limits for data center generators.', 'People who live near a data center.']
  ];
  return rows.map(([id, topics, priority, title, summary, affects], i) => {
    const [kind, number] = id.split(' ');
    const url = `https://capitol.texas.gov/BillLookup/Text.aspx?LegSess=90R&Bill=${kind}${number}`;
    const author = `Rep. Example, House District 000`;
    const text = (body) => ({ body: `Intentional Data Collective: ${body} ${url}`, source_url: url, source_excerpt: 'Made-up excerpt for local testing.' });
    return {
      bill_id: id, topics, priority, title_plain: title, summary_plain: summary, who_it_affects_plain: affects,
      author_plain: author, status_plain: i % 2 ? 'Waiting for a committee hearing.' : 'Filed.',
      bill_url: url, history_url: url.replace('Text.aspx', 'History.aspx'), text_version: '1',
      texts: { bill_plain: text(`${id}. ${summary}`), who_it_affects: text(`${id} matters to this group: ${affects}`), who_wrote: text(`${id} was written by ${author}.`) }
    };
  });
}

// The last one is left unapproved on purpose.
export function loadSampleBills(fakes, app) {
  app.addBills_(sampleBills());
  for (const { bill_id } of sampleBills().slice(0, -1)) {
    for (const name of ['Bills', 'BillTexts']) {
      const rows = tab(fakes, name);
      const sheet = fakes.ss.getSheetByName(name);
      const col = Object.keys(rows[0]).indexOf('approval') + 1;
      rows.forEach((r, i) => { if (r.bill_id === bill_id) sheet.getRange(i + 2, col).setValue('approved'); });
    }
  }
}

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
  loadSampleBills(fakes, app);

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
