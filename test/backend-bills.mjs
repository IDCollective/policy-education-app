import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { createFakes, loadBackend, tab, setCell, sortRows, formatDate } from './fakes.mjs';
import { sampleBills, startServer } from './dev-server.mjs';
import { buildBills } from '../backend/build.mjs';

const core = createRequire(import.meta.url)('../backend/src/Core.js');

// Monday January 4, 2027, 10:30 in Austin.
const MONDAY = '2027-01-04T16:30:00Z';
let counter = 0;

// Every seeded bill and text is approved unless a test says otherwise.
function start({ now = MONDAY, bills = sampleBills(), approve = true, live = true, keys = true } = {}) {
  const fakes = createFakes({ now });
  const app = loadBackend(fakes);
  app.setup();
  if (keys) fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'tok').set('TWILIO_FROM', '+15125550100');
  app.addBills_(bills);
  if (approve) for (const name of ['Bills', 'BillTexts']) fill(fakes, name, 'approval', 'approved');
  if (live) set(fakes, 'texts_live', 'yes');
  return { fakes, app };
}
function column(fakes, name, header) {
  const sheet = fakes.ss.getSheetByName(name);
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].indexOf(header) + 1;
}
function fill(fakes, name, header, value, match = () => true) {
  const col = column(fakes, name, header);
  tab(fakes, name).forEach((r, i) => { if (match(r)) fakes.ss.getSheetByName(name).getRange(i + 2, col).setValue(value); });
}
// Made-up data-centers bills, each with its own id in the words.
const manyBills = (n) => Array.from({ length: n }, (_, i) => {
  const b = JSON.parse(JSON.stringify(sampleBills()[0]).replaceAll('HB 9001', `HB ${9100 + i}`).replaceAll('HB-9001', `HB-${9100 + i}`));
  b.priority = i + 1;
  return b;
});
const set = (fakes, key, value) => setCell(fakes, 'Settings', { key }, 'value', value);
const body = (extra = {}) => ({
  action: 'signup', requestId: `bills-request-${++counter}`, firstName: 'Maria', lastInitial: 'g',
  phone: '512-555-0199', email: 'maria@example.com', topics: ['data-centers'],
  consent: true, consentVersion: '2026-12-31', source: '', pageUrl: '', website: '', ...extra
});
const post = (app, data) => JSON.parse(app.doPost({ postData: { contents: JSON.stringify(data) } }).getContent());
const getBills = (app) => JSON.parse(app.doGet({ parameter: { action: 'bills' } }).getContent());
// Signs people up with texts off, so only bill texts show in fetches.
function join(fakes, app, ...people) {
  const live = tab(fakes, 'Settings').find((r) => r.key === 'texts_live').value;
  set(fakes, 'texts_live', 'no');
  for (const p of people) assert.equal(post(app, body(p)).ok, true);
  set(fakes, 'texts_live', live);
}
const sent = (fakes) => fakes.fetches.map((f) => f.options.payload.Body);
const what = (fakes) => tab(fakes, 'Sends').map((r) => `${r.bill_id} ${r.kind}`);
const at = (fakes, iso) => { fakes.clock.at = Date.parse(iso); };
// Runs every hour for a number of days.
function runDays(fakes, app, from, days) {
  for (let h = 0; h < days * 24; h++) {
    fakes.clock.at = Date.parse(from) + h * 3600000;
    app.hourlyTick();
  }
}

test('five texts a bill in order, by priority, one each weekday, then one that says they finished', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  runDays(fakes, app, '2027-01-04T06:00:00Z', 42);
  const want = ['HB 9001', 'SB 9003', 'SB 9005'].flatMap((b) => core.TEXT_KINDS.map((k) => `${b} ${k}`)).concat(['HB 9001', 'SB 9003', 'SB 9005'].map((b) => `${b} finished`));
  assert.deepEqual(what(fakes), want);
  assert.equal(fakes.fetches.length, 16);
  assert.equal(new Set(sent(fakes)).size, 16);
  for (const f of fakes.fetches) {
    const day = new Date(formatDate(new Date(f.at), 'America/Chicago', 'yyyy-MM-dd') + 'T12:00:00Z').getUTCDay();
    assert.ok([1, 2, 3, 4, 5].includes(day));
    assert.equal(formatDate(new Date(f.at), 'America/Chicago', 'HH'), '10');
  }
  assert.deepEqual(tab(fakes, 'Sends').map((r) => r.status), Array(18).fill('sent'));
});

test('never more than 20 education texts in a month, so alerts always have room, one each weekday', () => {
  const bills = manyBills(12).map((b, i) => ({ ...b, topics: [i % 2 ? 'education' : 'data-centers'] }));
  const { fakes, app } = start({ bills, now: '2027-03-01T00:00:00Z' });
  join(fakes, app, { topics: ['data-centers', 'education'] });
  runDays(fakes, app, '2027-03-01T06:00:00Z', 28);
  assert.match(app.showNext_(fakes.ss), /start again next month: 1/);
  runDays(fakes, app, '2027-03-29T06:00:00Z', 3);
  assert.equal(fakes.fetches.length, 20);
  runDays(fakes, app, '2027-04-01T06:00:00Z', 2);
  assert.equal(fakes.fetches.length, 22);
});

test('lessons go weekdays 10:00 to 13:59 Austin, through the March clock change', () => {
  const cases = [
    ['2027-03-08T15:59:00Z', 0], ['2027-03-08T16:00:00Z', 1], ['2027-03-08T19:59:00Z', 1], ['2027-03-08T20:00:00Z', 0],
    // Clocks move on March 14, so Austin is one hour closer to UTC.
    ['2027-03-15T14:59:00Z', 0], ['2027-03-15T15:00:00Z', 1], ['2027-03-15T18:59:00Z', 1], ['2027-03-15T19:00:00Z', 0],
    ['2027-03-09T17:00:00Z', 1], ['2027-03-11T17:00:00Z', 1], ['2027-03-13T17:00:00Z', 0], ['2027-03-14T17:00:00Z', 0],
    ['2027-03-20T17:00:00Z', 0], ['2027-03-19T17:00:00Z', 1]
  ];
  for (const [now, n] of cases) {
    const { fakes, app } = start({ now });
    join(fakes, app, {});
    app.hourlyTick();
    assert.equal(fakes.fetches.length, n, now);
  }
});

test('a run that reaches 2 PM stops sending', () => {
  const { fakes, app } = start({ now: '2027-01-04T19:59:00Z' });
  join(fakes, app, {}, { phone: '512-555-0177' });
  fakes.fetchTakesMs = 90000;
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 1);
  assert.equal(tab(fakes, 'Sends').length, 1);
});

test('nothing sends unless live, active, and both bill and exact text are approved', () => {
  const run = (change) => {
    const { fakes, app } = start();
    join(fakes, app, {});
    change(fakes);
    app.hourlyTick();
    return fakes;
  };
  const first = (r) => r.bill_id === 'HB 9001';
  const onlyFirst = { texts: (r) => r.bill_id === 'HB 9001' && r.kind === 'bill_plain' };
  assert.equal(run(() => {}).fetches.length, 1);
  assert.equal(run((f) => set(f, 'texts_live', 'no')).fetches.length, 0);
  for (const status of ['opted_out', 'paused', '']) {
    assert.equal(run((f) => fill(f, 'People', 'status', status)).fetches.length, 0, status);
  }
  for (const approval of ['needs review', 'hold', '']) {
    // The next text waits. A later text of the same bill is never sent instead.
    const f = run((x) => fill(x, 'BillTexts', 'approval', approval, onlyFirst.texts));
    assert.equal(f.fetches.length, 0, approval);
    assert.equal(tab(f, 'Sends').length, 0);
    // A bill that is not approved is passed over for the next approved one.
    assert.match(sent(run((x) => fill(x, 'Bills', 'approval', approval, first)))[0], /^Intentional Data Collective: SB 9003, day 1 of 5\. /);
  }
});

test('a started bill is finished before a newer priority', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  app.hourlyTick();
  fill(fakes, 'Bills', 'priority', 1, (r) => r.bill_id === 'SB 9005');
  fill(fakes, 'Bills', 'priority', 2, (r) => r.bill_id === 'HB 9001');
  at(fakes, '2027-01-06T16:30:00Z');
  app.hourlyTick();
  assert.equal(what(fakes).at(-1), 'HB 9001 who_it_affects');
});

test('a bill under two topics matches either and is sent once', () => {
  const { fakes, app } = start();
  join(fakes, app, { topics: ['checking-ai'] }, { phone: '512-555-0177', topics: ['education', 'checking-ai'] });
  runDays(fakes, app, '2027-01-04T06:00:00Z', 28);
  const ids = tab(fakes, 'People').map((p) => p.person_id);
  const by = (id) => tab(fakes, 'Sends').filter((r) => r.person_id === id && r.kind !== 'finished').map((r) => r.bill_id);
  assert.deepEqual(by(ids[0]), Array(5).fill('HB 9006'));
  assert.deepEqual(by(ids[1]), [...Array(5).fill('HB 9002'), ...Array(5).fill('HB 9006')]);
});

test('ties break by bill id and a blank priority goes last', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  fill(fakes, 'Bills', 'priority', 1);
  fill(fakes, 'Bills', 'priority', '', (r) => r.bill_id === 'HB 9001');
  app.hourlyTick();
  assert.equal(what(fakes)[0], 'HB 9007 bill_plain');
});

test('the row is written and flushed before Twilio, and the lock is free while it sends', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  fakes.onFetch = () => assert.deepEqual(tab(fakes, 'Sends').map((r) => r.status), ['sending']);
  app.hourlyTick();
  assert.deepEqual([fakes.fetches[0].locked, fakes.fetches[0].flushed], [false, true]);
  assert.equal(tab(fakes, 'Sends')[0].status, 'sent');
});

test('a crash after Twilio never sends the same text again', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  const real = app.finishSend_;
  app.finishSend_ = () => { throw new Error('the script died'); };
  app.hourlyTick();
  app.finishSend_ = real;
  assert.equal(tab(fakes, 'Sends')[0].status, 'sending');
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 1);
  at(fakes, '2027-01-06T16:30:00Z');
  app.hourlyTick();
  assert.deepEqual(what(fakes), ['HB 9001 bill_plain', 'HB 9001 who_it_affects']);
});

test('overlapping runs and sign-ups during a run do not double send', () => {
  const { fakes, app } = start();
  join(fakes, app, {}, { phone: '512-555-0177' }, { phone: '512-555-0166' });
  let nested = false;
  fakes.onFetch = () => {
    if (nested) return;
    nested = true;
    app.hourlyTick();
    set(fakes, 'texts_live', 'no');
    assert.equal(post(app, body({ phone: '512-555-0155' })).ok, true);
    set(fakes, 'texts_live', 'yes');
  };
  app.hourlyTick();
  app.hourlyTick();
  const to = fakes.fetches.map((f) => f.options.payload.To);
  assert.equal(new Set(to).size, to.length);
  assert.equal(to.length, 4);
  assert.equal(tab(fakes, 'Sends').length, 4);
});

test('sorting tabs in the middle of a run changes nothing', () => {
  const { fakes, app } = start();
  join(fakes, app, { firstName: 'Ana', phone: '512-555-0111' }, { firstName: 'Bo', phone: '512-555-0122' }, { firstName: 'Cy', phone: '512-555-0133' });
  let n = 0;
  fakes.onFetch = () => {
    n++;
    for (const [name, col] of [['People', 'first_name'], ['Sends', 'person_id'], ['Bills', 'bill_id'], ['BillTexts', 'kind'], ['Consent', 'person_id']]) {
      sortRows(fakes, name, col, n % 2 === 0);
    }
  };
  app.hourlyTick();
  assert.equal(new Set(fakes.fetches.map((f) => f.options.payload.To)).size, 3);
  assert.equal(fakes.fetches.length, 3);
  assert.deepEqual(tab(fakes, 'Sends').map((r) => r.status), ['sent', 'sent', 'sent']);
  at(fakes, '2027-01-06T16:30:00Z');
  app.hourlyTick();
  assert.equal(sent(fakes).slice(3).filter((b) => b.includes(', day 2 of 5. ')).length, 3);
});

test('a doubled person row still gets one text, and one opted-out copy stops it', () => {
  const double = (status) => {
    const { fakes, app } = start();
    join(fakes, app, {});
    const [p] = tab(fakes, 'People');
    app.appendRows_(app.readTable_(fakes.ss, 'People', []), [{ ...p, person_id: 'copy', status }]);
    app.hourlyTick();
    app.hourlyTick();
    return fakes.fetches.length;
  };
  assert.equal(double('active'), 1);
  assert.equal(double('opted_out'), 0);
});

test('21610 opts them out, on a bill text and on the welcome', () => {
  const stop = { code: 400, body: { code: 21610 } };
  const a = start();
  join(a.fakes, a.app, {});
  a.fakes.fetchReply = stop;
  a.app.hourlyTick();
  assert.equal(tab(a.fakes, 'Sends')[0].status, 'stopped');
  assert.equal(tab(a.fakes, 'People')[0].status, 'opted_out');
  assert.ok(tab(a.fakes, 'Consent')[0].opted_out_at);
  at(a.fakes, '2027-01-06T16:30:00Z');
  a.app.hourlyTick();
  assert.equal(a.fakes.fetches.length, 1);

  const b = start();
  b.fakes.fetchReply = stop;
  const answer = post(b.app, body());
  assert.deepEqual([answer.ok, answer.needsStart], [true, true]);
  assert.equal(tab(b.fakes, 'People')[0].status, 'opted_out');
  assert.ok(tab(b.fakes, 'Consent')[0].opted_out_at);
  assert.match(b.fakes.mail[0].body, /text START/);
  b.app.hourlyTick();
  assert.equal(b.fakes.fetches.length, 1);
});

test('a failed text is not retried, and Problems holds no contact details', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  fakes.fail.fetch = true;
  app.hourlyTick();
  app.hourlyTick();
  fakes.fail.fetch = false;
  at(fakes, '2027-01-06T16:30:00Z');
  app.hourlyTick();
  assert.deepEqual(what(fakes), ['HB 9001 bill_plain', 'HB 9001 who_it_affects']);
  assert.deepEqual(tab(fakes, 'Sends').map((r) => r.status), ['failed', 'sent']);
  const problems = tab(fakes, 'Problems');
  assert.equal(problems.length, 1);
  assert.ok(!/Maria|example\.com|555/.test(problems.map((p) => p.what_happened).join()));
});

test('a broken Twilio account does not use up everyone, and missing details use up nobody', () => {
  const people = [1, 2, 3, 4, 5].map((n) => ({ phone: `512-555-012${n}` }));
  for (const [reply, n] of [[{ code: 500, body: {} }, 3], [{ code: 401, body: { code: 20003 } }, 1]]) {
    const { fakes, app } = start();
    join(fakes, app, ...people);
    fakes.fetchReply = reply;
    app.hourlyTick();
    assert.equal(fakes.fetches.length, n);
    assert.equal(tab(fakes, 'Sends').length, n);
  }
  const { fakes, app } = start({ keys: false });
  join(fakes, app, ...people);
  app.hourlyTick();
  app.hourlyTick();
  assert.equal(tab(fakes, 'Sends').length, 0);
  assert.equal(tab(fakes, 'Problems').length, 1);
});

test('a run stops after about four and a half minutes and the next one carries on', () => {
  const { fakes, app } = start();
  join(fakes, app, ...[1, 2, 3, 4, 5].map((n) => ({ phone: `512-555-012${n}` })));
  fakes.fetchTakesMs = 100000;
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 3);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 5);
});

test('a text that breaks a rule does not send and shows in Problems once', () => {
  const url = sampleBills()[0].bill_url;
  const startWith = 'Intentional Data Collective: HB 9001, day 1 of 5. ';
  const more = 'https://aipolicy.intentionaldatacollective.org/#bill/HB-9001/1';
  const sized = (n) => `${startWith}${'x'.repeat(n - startWith.length - url.length - more.length - 2)} ${more} ${url}`;
  const broken = {
    body: [`Hello ${url}`, `Intentional Data Collective: HB 9001, day 2 of 5. ${url}`, `Intentional Data Collective: HB 900, day 1 of 5. ${url}`,
      sized(641), `${startWith}no link`, `${startWith}${url}0`, `${startWith}It\u2019s here ${url}`, `${startWith}\u201cQuoted\u201d ${url}`,
      `${startWith}no lesson link ${url}`, `${startWith}${more}2 ${url}`, `${startWith}${more.replace('/1', '/2')} ${url}`, `${startWith}Hi \u{1F44B} ${more} ${url}`, `${startWith}a \u2014 b ${url}`],
    source_url: ['', 'https://example.com/x', 'https://house.texas.gov/x'], source_excerpt: [''],
    lesson_headline: [''], lesson_body: [''], plain_words: ['']
  };
  for (const [col, values] of Object.entries(broken)) {
    for (const value of values) {
      const { fakes, app } = start();
      join(fakes, app, {});
      fill(fakes, 'BillTexts', col, value, (r) => r.bill_id === 'HB 9001' && r.kind === 'bill_plain');
      app.hourlyTick();
      app.hourlyTick();
      at(fakes, '2027-01-06T16:30:00Z');
      app.hourlyTick();
      assert.equal(fakes.fetches.length, 0, value);
      assert.equal(tab(fakes, 'Sends').length, 0);
      assert.equal(tab(fakes, 'Problems').length, 1, value);
    }
  }
  const text = { count: 1, kind: 'bill_plain', body: sized(640), sourceUrl: url, sourceExcerpt: 'e' };
  assert.equal(core.textProblem(text, url, 'HB 9001'), '');
  assert.equal(core.textProblem({ ...text, body: `${startWith}[a] {b} ~ 5\u20ac\nnext ${more} ${url}.` }, url, 'hb9001'), '');
  const { fakes, app } = start();
  join(fakes, app, {});
  const [row] = tab(fakes, 'BillTexts');
  app.appendRows_(app.readTable_(fakes.ss, 'BillTexts', []), [row]);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 0);
});

test('GET bills lists approved bills only, in order, and survives a broken cache', () => {
  const { fakes, app } = start({ live: false });
  fill(fakes, 'Bills', 'approval', 'needs review', (r) => r.bill_id === 'HB 9007');
  fill(fakes, 'Bills', 'bill_url', 'https://example.com/x', (r) => r.bill_id === 'SB 9005');
  fill(fakes, 'Bills', 'topic', 'nonsense', (r) => r.bill_id === 'SB 9003');
  const answer = getBills(app);
  assert.deepEqual([answer.ok, answer.textsLive, answer.requireEmail, answer.visitsOpen], [true, false, false, false]);
  assert.deepEqual(answer.bills.map((b) => b.id), ['HB 9001', 'HB 9002', 'HB 9004', 'HB 9006']);
  assert.deepEqual(Object.keys(answer.bills[0]), ['id', 'topics', 'priority', 'title', 'summary', 'affects', 'author', 'status', 'url', 'historyUrl', 'matches', 'lessons']);
  assert.deepEqual(answer.bills[3].topics, ['education', 'checking-ai']);

  fill(fakes, 'Bills', 'approval', 'hold');
  set(fakes, 'texts_live', 'yes');
  assert.deepEqual([getBills(app).bills.length, getBills(app).textsLive], [4, true]);
  fakes.clock.at += 301000;
  assert.equal(getBills(app).bills.length, 0);
  fakes.fail.cache = true;
  fill(fakes, 'Bills', 'approval', 'approved');
  assert.equal(getBills(app).bills.length, 5);
});

test('education sign-up saves no dates, touches no calendar, and keeps what was saved before', () => {
  const { fakes, app } = start();
  const answer = post(app, body({ speakMode: 'shout', visitIds: ['nope'], topics: ['data-centers', 'education', 'checking-ai'] }));
  assert.deepEqual(answer, { ok: true, dates: [], full: [], invites: false, textsLive: true, needsStart: false, hello: true });
  let [person] = tab(fakes, 'People');
  assert.deepEqual([person.speak_mode, person.available_dates], ['', '']);
  assert.deepEqual([tab(fakes, 'Roster').length, fakes.events.length, fakes.calendars.length], [0, 0, 0]);
  assert.equal(sent(fakes)[0], "Hi Maria, it's Intentional Data Collective. You signed up for AI policy education, hearing alerts, It's Assembly! invites and Capitol meetups. Topics: Data centers, Education and Checking AI. Read the bills or change your texts: https://aipolicy.intentionaldatacollective.org Reply STOP to opt out, HELP for help.");

  fill(fakes, 'People', 'speak_mode', 'office');
  fill(fakes, 'People', 'available_dates', '2027-01-19');
  assert.equal(post(app, body()).ok, true);
  [person] = tab(fakes, 'People');
  assert.deepEqual([person.speak_mode, person.available_dates], ['office', '2027-01-19']);
  // Signing up again does not add a second welcome to the month.
  assert.equal(fakes.fetches.length, 1);
  fakes.clock.at += 32 * 86400000;
  post(app, body());
  assert.equal(fakes.fetches.length, 2);
});

test('welcome stays under 320 and the email is honest about texts', () => {
  const longest = [...core.TOPICS].sort((a, b) => b.label.length - a.label.length).slice(0, 3).map((t) => t.id);
  const text = core.welcomeBillsText('W'.repeat(40), longest, 'https://aipolicy.intentionaldatacollective.org');
  assert.ok(text.length < 320, `${text.length}`);
  assert.match(text, /Reply STOP to opt out, HELP for help\./);
  for (const live of [true, false]) {
    const mail = core.billsEmail('Ana', ['jobs'], '', live, false);
    assert.equal(mail.body.includes("We'll text you: AI policy education"), live);
    assert.match(mail.body, /visit the Capitol with us/);
    assert.ok(!(mail.subject + mail.body + text).includes('\u2014'));
  }
});

test('setup makes one trigger, no calendar, and counts the bills', () => {
  const { fakes, app } = start({ approve: false, live: false });
  const message = app.setup();
  app.setup();
  assert.deepEqual(fakes.triggers, [{ handler: 'hourlyTick', everyHours: 1 }]);
  assert.equal(fakes.calendars.length, 0);
  assert.match(message, /Bills approved: 0\. Waiting for review: 7\./);
  assert.ok(!/visit dates|Meeting point|\u2014/.test(message), message);
  assert.equal(tab(fakes, 'Settings').find((r) => r.key === 'visits_open').value, 'no');

  set(fakes, 'visits_open', 'yes');
  fakes.fail.calendarDenied = true;
  assert.match(app.setup(), /auth\/calendar" to oauthScopes/);
});

test('loading bills keeps approved words until a newer version arrives', () => {
  const { fakes, app } = start();
  fill(fakes, 'Bills', 'title_plain', 'My own title', (r) => r.bill_id === 'HB 9001');
  const bills = sampleBills();
  bills[0].priority = 9;
  bills[0].title_plain = 'Changed';
  app.addBills_(bills);
  let row = tab(fakes, 'Bills')[0];
  assert.deepEqual([row.title_plain, row.priority, row.approval], ['My own title', 9, 'approved']);
  assert.deepEqual([tab(fakes, 'Bills').length, tab(fakes, 'BillTexts').length], [7, 35]);
  getBills(app);

  bills[0].text_version = '2';
  bills[0].texts.who_wrote.body = `Intentional Data Collective: HB 9001, day 3 of 5. new words ${bills[0].bill_url}`;
  app.addBills_(bills);
  row = tab(fakes, 'Bills')[0];
  assert.deepEqual([row.title_plain, row.approval, row.approved_at, row.text_version], ['Changed', 'needs review', '', '2']);
  const texts = tab(fakes, 'BillTexts').filter((r) => r.bill_id === 'HB 9001');
  assert.deepEqual(texts.map((r) => r.approval), Array(5).fill('needs review'));
  assert.match(texts[2].body, /new words/);
  assert.ok(!getBills(app).bills.some((b) => b.id === 'HB 9001'), 'cache was cleared');
  // An older file never undoes a newer one.
  app.addBills_(sampleBills());
  assert.equal(tab(fakes, 'Bills')[0].title_plain, 'Changed');
});

test('approving shows the words and approves the bill with its five days', () => {
  const { fakes, app } = start({ approve: false });
  fakes.active = { tab: 'BillTexts', row: 3 };
  fakes.confirm = 'NO';
  app.menuApproveBill();
  assert.ok(tab(fakes, 'Bills').every((r) => r.approval === 'needs review'));
  for (const t of tab(fakes, 'BillTexts').slice(0, 5)) {
    for (const words of [t.body, t.lesson_headline, t.lesson_body, t.source_url]) assert.ok(fakes.alerts.at(-2).includes(words));
  }

  // Words edited while the question is open are not approved.
  fakes.confirm = 'YES';
  fakes.onConfirm = () => fill(fakes, 'BillTexts', 'source_excerpt', 'edited', (r) => r.bill_id === 'HB 9001');
  app.menuApproveBill();
  assert.match(fakes.alerts.at(-1), /nothing was approved/);
  assert.ok(tab(fakes, 'BillTexts').every((r) => r.approval === 'needs review'));

  fakes.onConfirm = null;
  fakes.active = { tab: 'Bills', row: 2 };
  app.menuApproveBill();
  assert.equal(fakes.alerts.at(-1), 'Approved HB 9001.');
  assert.deepEqual(tab(fakes, 'BillTexts').map((r) => r.approval).slice(0, 6), [...Array(5).fill('approved'), 'needs review']);
  assert.equal(tab(fakes, 'Bills')[0].approval, 'approved');
  assert.ok(tab(fakes, 'Bills')[0].approved_at);

  fill(fakes, 'BillTexts', 'body', 'no good', (r) => r.bill_id === 'HB 9002');
  fakes.active = { tab: 'Bills', row: 3 };
  app.menuApproveBill();
  assert.match(fakes.alerts.at(-1), /cannot be approved yet/);
  assert.equal(tab(fakes, 'Bills')[1].approval, 'needs review');
});

test('text me sends one message, without touching People or Sends', () => {
  const { fakes, app } = start({ approve: false, live: false });
  join(fakes, app, {});
  const before = JSON.stringify([tab(fakes, 'People'), tab(fakes, 'Sends')]);
  fakes.active = { tab: 'BillTexts', row: 2 };
  fakes.promptReply = { button: 'CANCEL', text: '512-555-0111' };
  app.menuTextMe();
  fakes.promptReply = { button: 'OK', text: '512-555-0199' };
  fill(fakes, 'People', 'status', 'opted_out');
  app.menuTextMe();
  assert.equal(fakes.fetches.length, 0);
  fill(fakes, 'People', 'status', 'active');
  fakes.fetchReply = { code: 400, body: { code: 21610 } };
  app.menuTextMe();
  assert.deepEqual(sent(fakes), [tab(fakes, 'BillTexts')[0].body]);
  assert.equal(JSON.stringify([tab(fakes, 'People'), tab(fakes, 'Sends')]), before);
});

test('show what sends next counts by bill and kind and names who waits', () => {
  const { fakes, app } = start({ now: '2027-01-05T17:00:00Z' });
  join(fakes, app, {}, { phone: '512-555-0177' }, { firstName: 'Lee', phone: '512-555-0166', topics: ['education'] });
  fill(fakes, 'BillTexts', 'approval', 'needs review', (r) => r.bill_id === 'HB 9002');
  app.menuShowNext();
  const text = fakes.alerts.at(-1);
  assert.match(text, /Next send day: Tue Jan 5/);
  assert.match(text, /- HB 9001 bill_plain: 2/);
  assert.match(text, /- HB 9002 bill_plain: 1 \(Lee G\)/);
  assert.equal(tab(fakes, 'Sends').length, 0);
});

test('a test sign-up is never sent bill texts and is removed cleanly', () => {
  const { fakes, app } = start();
  app.menuTestSignup();
  assert.match(fakes.alerts.at(-1), /Test sign-up saved\./);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 0);
  app.appendRows_(app.readTable_(fakes.ss, 'Sends', []), [{ person_id: tab(fakes, 'People')[0].person_id, bill_id: 'HB 9001' }]);
  app.menuRemoveTests();
  assert.deepEqual([tab(fakes, 'People').length, tab(fakes, 'Sends').length], [0, 0]);
});

test('bills.json is checked, and Code.gs works with or without Bills.gs', () => {
  assert.match(buildBills([]), /var BILL_SEED = \[\];/);
  const breaks = [
    (b) => { b.topics = []; }, (b) => { b.topics = ['education', 'jobs', 'labels']; }, (b) => { b.topics = ['nope']; },
    (b) => { b.bill_id = 'HB9001'; }, (b) => { b.bill_id = 'AB 1'; }, (b) => { b.priority = 1.5; },
    (b) => { b.title_plain = 'a \u2014 b'; }, (b) => { b.summary_plain = ''; }, (b) => { b.bill_url = 'https://example.com'; },
    (b) => { delete b.texts.who_wrote; }, (b) => { b.texts.bill_plain.source_url = ''; },
    (b) => { b.texts.bill_plain.source_excerpt = ''; }, (b) => { b.texts.bill_plain.body = 'Intentional Data Collective: no link'; },
    (b) => { b.texts.bill_plain.body += ' ' + 'x'.repeat(640); }, (b) => { b.texts.bill_plain.body += ' \u2019'; },
    (b) => { b.texts.who_wrote.body = b.texts.who_wrote.body.replace('day 3', 'day 2'); },
    (b) => { b.texts.speak_up.lesson_headline = ''; }, (b) => { b.texts.speak_up.lesson_body = 'x'.repeat(3001); },
    (b) => { b.texts.bill_plain.plain_words = ''; }, (b) => { b.texts.bill_plain.lesson_headline = 'x'.repeat(121); },
    (b) => { b.texts.bill_plain.source_url = 'https://senate.texas.gov/x'; }
  ];
  for (const change of breaks) {
    const b = structuredClone(sampleBills()[0]);
    change(b);
    assert.throws(() => buildBills([b]), /needs fixing/, change.toString());
  }
  assert.throws(() => buildBills([sampleBills()[0], sampleBills()[0]]), /listed twice/);

  const { fakes, app } = start({ bills: [] });
  app.menuAddBills();
  assert.match(fakes.alerts.at(-1), /could not be loaded \(error 404\)/);
  vm.runInContext(buildBills(sampleBills()), app);
  app.menuAddBills();
  assert.match(fakes.alerts.at(-1), /Added 7 new[^]*used the copy saved in the script/);

  // The newest copy wins over the pasted one, and a copy that fails the checks is never used.
  fakes.newestBills = sampleBills().map((b) => ({ ...b, text_version: '2', title_plain: 'Newest' }));
  app.menuAddBills();
  assert.match(fakes.alerts.at(-1), /Updated words on 7/);
  assert.doesNotMatch(fakes.alerts.at(-1), /copy saved/);
  for (const bad of ['{not json', [], [{ ...sampleBills()[0], text_version: '3', bill_url: 'https://example.com' }]]) {
    fakes.newestBills = bad;
    app.menuAddBills();
    assert.match(fakes.alerts.at(-1), /used the copy saved/);
    assert.ok(tab(fakes, 'Bills').every((r) => r.title_plain === 'Newest' && r.approval === 'needs review'));
  }
});

test('the dev server has sample bills to look at', async () => {
  const { server } = await startServer(0, { now: MONDAY });
  try {
    const answer = await (await fetch(`http://127.0.0.1:${server.address().port}/exec?action=bills`)).json();
    const count = (t) => answer.bills.filter((b) => b.topics.includes(t)).length;
    assert.deepEqual([count('data-centers'), count('education'), count('pricing'), count('checking-ai')], [3, 2, 1, 1]);
  } finally {
    server.close();
  }
});

test('a bill on hold is passed over, and picked back up later', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  runDays(fakes, app, MONDAY, 1);
  const [first] = what(fakes);
  const id = first.split(' bill_plain')[0];
  fill(fakes, 'Bills', 'approval', 'hold', (r) => r.bill_id === id);
  runDays(fakes, app, '2027-01-06T16:30:00Z', 1);
  assert.equal(what(fakes).length, 2);
  assert.ok(!what(fakes)[1].startsWith(id + ' '));
  fill(fakes, 'Bills', 'approval', 'approved', (r) => r.bill_id === id);
  runDays(fakes, app, '2027-01-08T16:30:00Z', 1);
  assert.equal(what(fakes)[2], id + ' who_it_affects');
});

test('signing up again swaps topics, and brings someone back only when Twilio lets the text through', () => {
  const { fakes, app } = start();
  post(app, body({ topics: ['data-centers', 'jobs'] }));
  const again = post(app, body({ topics: ['education'] }));
  assert.equal(tab(fakes, 'People')[0].topics, 'education');
  assert.deepEqual([again.hello, fakes.fetches.length], [false, 1]);

  // They reply STOP, so Twilio refuses the next bill text.
  fakes.fetchReply = { code: 400, body: { code: 21610 } };
  app.hourlyTick();
  assert.equal(tab(fakes, 'People')[0].status, 'opted_out');
  assert.equal(post(app, body({ topics: ['education'] })).needsStart, true);
  assert.equal(tab(fakes, 'People')[0].status, 'opted_out');
  // They text START, then sign up again.
  fakes.fetchReply = { code: 201, body: { sid: 'SM_back', status: 'queued' } };
  const back = post(app, body({ topics: ['education'] }));
  assert.deepEqual([back.needsStart, back.hello, tab(fakes, 'People')[0].status], [false, true, 'active']);
});

test('an opt-out the owner typed in by hand stays, whoever signs up again', () => {
  const { fakes, app } = start();
  join(fakes, app, {});
  fill(fakes, 'People', 'status', 'opted_out');
  assert.equal(post(app, body()).needsStart, true);
  assert.deepEqual([fakes.fetches.length, tab(fakes, 'People')[0].status], [0, 'opted_out']);
});

test('setup leaves the Visits tab empty until visits open', () => {
  const { fakes } = start();
  assert.equal(tab(fakes, 'Visits').length, 0);
});
