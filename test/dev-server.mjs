// Local stand-in for the web app: the real backend code against the fakes, plus the static page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createFakes, loadBackend, tab, setCell } from './fakes.mjs';

// Made-up bills, so the page can be tried here. None of these are real, and neither are their words.
export function sampleBills() {
  const rows = [
    {
      id: 'HB 9001', topics: ['data-centers'], title: 'Water reports from large data centers',
      summary: 'Large data centers would tell the state how much water they use each year.',
      affects: 'People who share a water supply with a large data center.',
      quote: 'A large data center shall report to the board the total volume of water used during the preceding calendar year.', section: 'Section 9001.051',
      plain: 'Once a year, a big data center has to tell the state how much water it used the year before.',
      asks: ['Who checks that the numbers are right?', 'Will neighbors be able to read the reports?', 'What happens if a company does not send one?']
    },
    {
      id: 'HB 9002', topics: ['education'], title: 'Telling families about AI in class',
      summary: 'Schools would tell families which AI tools students use in class.',
      affects: 'Students, parents and teachers in public schools.',
      quote: 'Each school district shall provide to parents a list of artificial intelligence tools used for instruction.', section: 'Section 9002.002',
      plain: 'Your school district has to give parents a list of the AI tools used to teach.',
      asks: ['How often is the list updated?', 'Who tests a tool before students use it?', 'Can a family say no?']
    },
    {
      id: 'SB 9003', topics: ['data-centers'], title: 'Who pays for new power lines',
      summary: 'Large data centers would pay more of the cost of the power lines built for them.',
      affects: 'Households and small businesses that pay an electric bill.',
      quote: 'The commission shall require a large load customer to pay the cost of facilities built primarily to serve that customer.', section: 'Section 9003.101',
      plain: 'If a power line is built mostly for one very big customer, that customer pays for it.',
      asks: ['What counts as mostly for one customer?', 'Will household bills change?', 'Who decides the cost?']
    },
    {
      id: 'HB 9004', topics: ['pricing'], title: 'Rent set by computer programs',
      summary: 'Landlords would say when a computer program helps set the rent.',
      affects: 'People who rent their homes.',
      quote: 'A landlord who uses an algorithm to set rent shall disclose that use to a tenant before the lease is signed.', section: 'Section 9004.003',
      plain: 'If a program helps pick your rent, the landlord tells you before you sign.',
      asks: ['Can a renter ask how the program works?', 'Does it cover renewals?', 'Where can a renter report a problem?']
    },
    {
      id: 'SB 9005', topics: ['data-centers'], title: 'Notice before a data center is built',
      summary: 'Neighbors would hear about a large data center before building starts.',
      affects: 'People who live near a planned site.',
      quote: 'Before construction begins, the developer shall give written notice to each residence within one mile of the site.', section: 'Section 9005.010',
      plain: 'Before building starts, homes within a mile get a letter.',
      asks: ['Is a mile far enough?', 'How early must the letter come?', 'Can neighbors speak at a meeting?']
    },
    {
      id: 'HB 9006', topics: ['education', 'checking-ai'], title: 'A person reviews AI grading',
      summary: 'A teacher would check any grade that an AI tool suggests.',
      affects: 'Students and teachers.',
      quote: 'A grade suggested by an artificial intelligence system may not be final until a teacher reviews it.', section: 'Section 9006.004',
      plain: 'A grade from an AI tool does not count until a teacher has looked at it.',
      asks: ['How closely must the teacher look?', 'Can a student ask for a second look?', 'Is anyone testing the tool for mistakes?']
    },
    {
      id: 'HB 9007', topics: ['data-centers'], title: 'Backup generator noise',
      summary: 'Cities could set noise limits for data center generators.',
      affects: 'People who live near a data center.',
      quote: 'A municipality may adopt limits on the noise produced by backup power generators at a data center.', section: 'Section 9007.001',
      plain: 'A city may limit how loud the backup engines at a data center can be.',
      asks: ['Who measures the noise?', 'What about homes outside city limits?', 'When may the engines be tested?']
    }
  ];
  return rows.map((b, i) => {
    const [kind, number] = b.id.split(' ');
    const url = `https://capitol.texas.gov/tlodocs/90R/billtext/html/${kind}${String(number).padStart(5, '0')}I.htm`;
    const history = `https://capitol.texas.gov/BillLookup/History.aspx?LegSess=90R&Bill=${kind}${number}`;
    const house = kind === 'HB';
    const author = house ? 'Rep. Example, House District 000' : 'Sen. Example, Senate District 00';
    const member = house ? 'https://house.texas.gov/members/example' : 'https://senate.texas.gov/member.php?d=0';
    const status = i % 2 ? 'Waiting for a committee hearing.' : 'Filed.';
    const day = (n, text, headline, paragraphs, extra = {}) => ({
      body: `Intentional Data Collective: ${b.id}, day ${n} of 5. ${text} More: ${'https://aipolicy.intentionaldatacollective.org'}/#bill/${b.id.replace(' ', '-')}/${n} The bill: ${url}`,
      source_url: url, source_excerpt: 'Made-up excerpt for local testing.',
      lesson_headline: headline, lesson_body: paragraphs.join('\n\n'), ...extra
    });
    return {
      bill_id: b.id, topics: b.topics, priority: i + 1, title_plain: b.title, summary_plain: b.summary, who_it_affects_plain: b.affects,
      author_plain: author, status_plain: status, bill_url: url, history_url: history, text_version: '1',
      texts: {
        bill_plain: day(1, `What it would do: ${b.summary} In the bill's words: ${b.plain} ${house ? 'HB means House Bill, so it starts in the Texas House.' : 'SB means Senate Bill, so it starts in the Texas Senate.'} Nothing changes unless it becomes law.`, 'What it would do', [
          b.summary,
          'Nothing changes yet. A bill has to pass the House and the Senate and be signed before it becomes law.',
          'Here is one line from the bill, and what it means.'
        ], { bill_words: b.quote, bill_words_where: b.section, plain_words: b.plain }),
        who_it_affects: day(2, `Who it affects: ${b.affects} Think about your own week. Where might this show up, at home, at work or at school?`, 'Who it affects', [
          b.affects,
          'Think about your own week. Where might this show up?',
          '- At home\n- At work or school\n- On a bill you pay or a form you sign'
        ]),
        who_wrote: { ...day(3, `Who is behind it: ${author} filed this bill. Their official page lists their committees and how to reach their office. Filing is the first step.`, "Who's behind it", [
          `${author} filed this bill. Their official page says which committees they sit on and how to reach their office.`,
          'Filing a bill is the first step. Other lawmakers can sign on as it moves.',
          'If you live in their district, their office wants to hear from you.'
        ]), source_url: member },
        what_to_ask: day(4, `Questions to ask: ${b.asks.join(' ')} You can ask these whether you like the bill or not.`, 'Questions to ask', [
          "Good questions start with what the bill's own words cover, and what they leave out.",
          b.asks.map((q) => `- ${q}`).join('\n'),
          'You do not have to be for or against a bill to ask a fair question about it.'
        ]),
        speak_up: day(5, `Where it stands: ${status} You can call or write the author or your own lawmakers, or come to a hearing when one is set. A few honest sentences are enough.`, 'Where it stands, and how to speak up', [
          `Right now: ${status}`,
          '- Call or write the author\n- Call or write your own representative and senator\n- Come to a hearing when one is set',
          'A few honest sentences about how this touches your life are enough.'
        ])
      }
    };
  });
}

// Two made-up hearings a few weeks ahead: one in the House with two bills, one in the Senate.
export function sampleHearings(now = Date.now()) {
  const day = (ahead) => new Date(now + ahead * 86400000).toISOString().slice(0, 10);
  const row = (bill_id, chamber, committee, ahead, time, place) => ({
    bill_id, chamber, committee, date: day(ahead), time, place, testimony: 'public',
    notice_url: 'https://capitol.texas.gov/tlodocs/90R/schedules/html/example.htm',
    comment_url: chamber === 'House' ? 'https://comments.house.texas.gov/home?c=c000' : '', approval: 'approved'
  });
  return [
    row('HB 9001', 'House', 'Example Committee on Technology', 21, '08:00', 'JHR 120'),
    row('HB 9002', 'House', 'Example Committee on Technology', 21, '08:00', 'JHR 120'),
    row('SB 9003', 'Senate', 'Example Committee on Business', 24, '09:00', 'E1.012')
  ];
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
  app.appendRows_(app.readTable_(fakes.ss, 'Hearings', []), sampleHearings(fakes.clock.now()));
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
      if (name === '/config.js') body = body.toString('utf8').replace(/ENDPOINT:\s*(['"]).*?\1/, "ENDPOINT: '/exec'").replace('SIGNUP_OPEN: false', 'SIGNUP_OPEN: true');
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
