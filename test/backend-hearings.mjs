import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createFakes, loadBackend, tab, setCell, sortRows } from './fakes.mjs';
import { sampleBills, sampleHearings, startServer } from './dev-server.mjs';

const core = createRequire(import.meta.url)('../backend/src/Core.js');

// Saturday January 9, 2027, 10:30 in Austin: alerts go, lessons do not.
const SATURDAY = '2027-01-09T16:30:00Z';
const MONDAY = '2027-01-04T16:30:00Z';
let counter = 0;

const hearing = (extra = {}) => ({
  bill_id: 'HB 9001', chamber: 'House', committee: 'Example Committee', date: '2027-02-09', time: '08:00', place: 'JHR 120',
  testimony: 'public', notice_url: 'https://capitol.texas.gov/example.htm', comment_url: 'https://comments.house.texas.gov/home?c=c000',
  approval: 'approved', ...extra
});

function column(fakes, name, header) {
  const sheet = fakes.ss.getSheetByName(name);
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].indexOf(header) + 1;
}
function fill(fakes, name, header, value, match = () => true) {
  const col = column(fakes, name, header);
  tab(fakes, name).forEach((r, i) => { if (match(r)) fakes.ss.getSheetByName(name).getRange(i + 2, col).setValue(value); });
}
const add = (app, fakes, name, rows) => app.appendRows_(app.readTable_(fakes.ss, name, []), rows);
const set = (fakes, key, value) => setCell(fakes, 'Settings', { key }, 'value', value);
function start({ now = SATURDAY, hearings = [hearing()], bills = sampleBills() } = {}) {
  const fakes = createFakes({ now });
  const app = loadBackend(fakes);
  app.setup();
  fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'tok').set('TWILIO_FROM', '+15125550100');
  app.addBills_(bills);
  for (const name of ['Bills', 'BillTexts']) fill(fakes, name, 'approval', 'approved');
  if (hearings.length) add(app, fakes, 'Hearings', hearings);
  set(fakes, 'texts_live', 'yes');
  return { fakes, app };
}
const body = (extra = {}) => ({
  action: 'signup', requestId: `hearing-request-${++counter}`, firstName: 'Maria', lastInitial: 'g', phone: '512-555-0199',
  email: '', topics: ['data-centers'], consent: true, consentVersion: '2026-12-31', source: '', pageUrl: '', website: '', ...extra
});
const post = (app, data) => JSON.parse(app.doPost({ postData: { contents: JSON.stringify(data) } }).getContent());
const getBills = (app) => JSON.parse(app.doGet({ parameter: { action: 'bills' } }).getContent());
function join(fakes, app, ...people) {
  set(fakes, 'texts_live', 'no');
  for (const p of people.length ? people : [{}]) assert.equal(post(app, body(p)).ok, true);
  set(fakes, 'texts_live', 'yes');
}
const sent = (fakes) => fakes.fetches.map((f) => f.options.payload.Body);
const at = (fakes, iso) => { fakes.clock.at = Date.parse(iso); };
const alerts = (fakes) => sent(fakes).filter((b) => b.includes(' hearing '));

test('the consent words promise 30 and the code holds the same number', () => {
  assert.match(core.CONSENT_TEXT, /hearings and ways I can take part\. Up to 30 texts a month\./);
  assert.equal(core.MONTH_LIMIT, 30);
});

test('alert wording for each chamber and kind of testimony, ending with STOP', () => {
  const h = { chamber: 'House', date: '2027-02-09', time: '08:00', place: 'JHR 120', invited: false };
  assert.equal(core.hearingAlertText(h, ['HB 605'], ''),
    "Intentional Data Collective: HB 605 has a Texas House hearing Tue Feb 9 at 8:00 AM, room JHR 120. You can comment from home or speak in person. Here's how: https://aipolicy.intentionaldatacollective.org/#hearings Reply STOP to opt out.");
  assert.match(core.hearingAlertText(h, ['HB 605', 'HB 585'], ''), /HB 605 and HB 585 have a Texas House/);
  const tails = [
    [{ chamber: 'Senate' }, 'You can speak in person, or call and write before then.'],
    [{ invited: true }, 'Only invited speakers will talk, and you can still comment from home.'],
    [{ chamber: 'Senate', invited: true }, 'Only invited speakers will talk, and you can call or write before then.']
  ];
  for (const [extra, tail] of tails) assert.ok(core.hearingAlertText({ ...h, ...extra }, ['HB 605'], '').includes(tail));
  const many = core.hearingAlertText({ ...h, chamber: 'Senate', invited: true }, Array.from({ length: 9 }, (_, i) => `HB ${1000 + i}`), '');
  assert.match(many, /: 9 bills you follow have a Texas Senate hearing/);
  assert.ok(many.length < 320 && many.endsWith(' Reply STOP to opt out.'));
  assert.match(core.hearingAlertText({ ...h, place: 'Room E1.004' }, ['SB 1'], ''), /, Room E1\.004\./);
});

test('one alert a hearing naming all matching bills, once, on any day', () => {
  const { fakes, app } = start({ hearings: [hearing(), hearing({ bill_id: 'SB 9003' }), hearing({ bill_id: 'HB 9002' })] });
  join(fakes, app, {}, { phone: '512-555-0177', topics: ['education'] }, { phone: '512-555-0166', topics: ['jobs'] });
  app.hourlyTick();
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 2);
  assert.match(sent(fakes)[0], /HB 9001 and SB 9003 have/);
  assert.match(sent(fakes)[1], /HB 9002 has/);
  assert.deepEqual(tab(fakes, 'Sends').map((r) => [r.bill_id, r.kind, r.status]), [
    ['HB 9001', 'hearing 2027-02-09 08:00', 'sent'], ['SB 9003', 'hearing 2027-02-09 08:00', 'sent'], ['HB 9002', 'hearing 2027-02-09 08:00', 'sent']
  ]);
  // Another bill added to a hearing they heard about does not send a second text.
  add(app, fakes, 'Hearings', [hearing({ bill_id: 'SB 9005' })]);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 2);
  // A new time is a new hearing.
  fill(fakes, 'Hearings', 'time', '10:30');
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 4);
  assert.match(sent(fakes)[2], /HB 9001, SB 9003 and SB 9005 have .* at 10:30 AM/);
});

test('alerts go 10:00 to 19:59 Austin, through the clock change, and not after the start', () => {
  const cases = [
    ['2027-03-13T15:59:00Z', 0], ['2027-03-13T16:00:00Z', 1], ['2027-03-14T14:59:00Z', 0], ['2027-03-14T15:00:00Z', 1],
    ['2027-03-15T00:59:00Z', 1], ['2027-03-15T01:00:00Z', 0]
  ];
  for (const [now, n] of cases) {
    const { fakes, app } = start({ now, hearings: [hearing({ date: '2027-04-01' })] });
    join(fakes, app);
    app.hourlyTick();
    assert.equal(alerts(fakes).length, n, now);
  }
  for (const [time, n] of [['10:30', 0], ['10:31', 1]]) {
    const { fakes, app } = start({ hearings: [hearing({ date: '2027-01-09', time })] });
    join(fakes, app);
    app.hourlyTick();
    assert.equal(alerts(fakes).length, n, time);
  }
});

test('an alert and a lesson can both go the same day, and the alert does not use up the lesson', () => {
  const { fakes, app } = start({ now: MONDAY });
  join(fakes, app);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 2);
  assert.match(sent(fakes)[0], / hearing /);
  assert.match(sent(fakes)[1], /HB 9001, day 1 of 5\./);
  at(fakes, '2027-01-04T17:30:00Z');
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 2);
});

test('nothing alerts unless the hearing and the bill are approved and the row is complete', () => {
  const run = (row, change = () => {}) => {
    const { fakes, app } = start({ hearings: [hearing(row)] });
    join(fakes, app);
    change(fakes);
    app.hourlyTick();
    app.hourlyTick();
    return { fakes, app };
  };
  assert.equal(run({}).fakes.fetches.length, 1);
  for (const approval of ['needs review', 'hold', '']) assert.equal(run({ approval }).fakes.fetches.length, 0, approval);
  assert.equal(run({}, (f) => fill(f, 'Bills', 'approval', 'needs review', (r) => r.bill_id === 'HB 9001')).fakes.fetches.length, 0);
  assert.equal(run({}, (f) => fill(f, 'People', 'status', 'opted_out')).fakes.fetches.length, 0);
  assert.equal(run({}, (f) => set(f, 'texts_live', 'no')).fakes.fetches.length, 0);
  const broken = [
    { chamber: 'Joint' }, { committee: '' }, { date: 'soon' }, { time: 'noon' }, { testimony: '' },
    { notice_url: 'https://example.com' }, { comment_url: 'https://example.com' }
  ];
  for (const row of broken) {
    const { fakes, app } = run(row);
    assert.equal(fakes.fetches.length, 0, JSON.stringify(row));
    assert.equal(tab(fakes, 'Problems').length, 1, JSON.stringify(row));
    assert.equal(getBills(app).hearings.length, 0);
  }
});

test('dates and times typed in any shape, even as real Sheet date cells', () => {
  const { fakes, app } = start({ hearings: [hearing({ date: '2/9/2027', time: '8 AM', chamber: 'house' })] });
  join(fakes, app);
  assert.deepEqual([getBills(app).hearings[0].date, getBills(app).hearings[0].time], ['2027-02-09', '08:00']);
  const sheet = fakes.ss.getSheetByName('Hearings');
  for (const [name, value] of [['date', '2027-02-09'], ['time', '08:00']]) {
    const cell = sheet.getRange(2, column(fakes, 'Hearings', name));
    cell.setNumberFormat('');
    cell.setValue(value);
    assert.equal(Object.prototype.toString.call(cell.getValue()), '[object Date]');
  }
  app.hourlyTick();
  assert.match(alerts(fakes)[0], /House hearing Tue Feb 9 at 8:00 AM/);
  app.setup();
  assert.equal(tab(fakes, 'Hearings')[0].time, '08:00');
});

test('sorting tabs mid-run and running again never repeats an alert', () => {
  const { fakes, app } = start({ hearings: [hearing(), hearing({ bill_id: 'SB 9003' })] });
  join(fakes, app, {}, { phone: '512-555-0177' });
  fakes.onFetch = () => { for (const n of ['Sends', 'People', 'Hearings']) sortRows(fakes, n, n === 'People' ? 'person_id' : 'bill_id'); };
  app.hourlyTick();
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 2);
  assert.deepEqual(tab(fakes, 'Sends').map((r) => r.status), Array(4).fill('sent'));
});

test('a crash after an alert does not send it again, and STOP on an alert opts them out', () => {
  const a = start();
  join(a.fakes, a.app);
  const real = a.app.finishSend_;
  a.app.finishSend_ = () => { throw new Error('the script died'); };
  a.app.hourlyTick();
  a.app.finishSend_ = real;
  a.app.hourlyTick();
  assert.equal(a.fakes.fetches.length, 1);

  const b = start({ hearings: [hearing(), hearing({ bill_id: 'SB 9003' })] });
  join(b.fakes, b.app);
  b.fakes.fetchReply = { code: 400, body: { code: 21610 } };
  b.app.hourlyTick();
  assert.deepEqual(tab(b.fakes, 'Sends').map((r) => r.status), ['stopped', 'stopped']);
  assert.equal(tab(b.fakes, 'People')[0].status, 'opted_out');
});

// Puts earlier sends for the only person on the books.
function had(fakes, app, n, extra = {}) {
  const person_id = tab(fakes, 'People')[0].person_id;
  add(app, fakes, 'Sends', Array.from({ length: n }, (_, i) => ({
    person_id, bill_id: `HB ${i + 1}`, kind: 'bill_plain', status: 'sent', at: new Date(Date.parse('2027-01-02T18:00:00Z') + i), ...extra
  })));
}
const welcome = (app, fakes, when, status = 'queued') => add(app, fakes, 'TextLog', [{
  text_id: 'w', phone_e164: '+15125550199', body: "Hi Maria, it's Intentional Data Collective. Hello.", status, at: new Date(when)
}]);

test('never more than 30 texts to a number in an Austin calendar month', () => {
  const run = (prepare, now = '2027-01-30T16:30:00Z') => {
    const { fakes, app } = start({ now });
    join(fakes, app);
    prepare(fakes, app);
    app.hourlyTick();
    return fakes.fetches.length;
  };
  assert.equal(run((f, a) => had(f, a, 29)), 1);
  assert.equal(run((f, a) => had(f, a, 30)), 0);
  assert.equal(run((f, a) => had(f, a, 30, { status: 'failed' })), 0);
  assert.equal(run((f, a) => had(f, a, 30, { status: 'sending' })), 0);
  assert.equal(run((f, a) => had(f, a, 30, { status: 'stopped' })), 1);
  // A welcome counts. One Twilio refused does not.
  assert.equal(run((f, a) => { had(f, a, 29); welcome(a, f, '2027-01-01T18:00:00Z'); }), 0);
  assert.equal(run((f, a) => { had(f, a, 29); welcome(a, f, '2027-01-01T18:00:00Z', 'error 21211'); }), 1);
  // An alert naming two bills is one text.
  assert.equal(run((f, a) => { had(f, a, 28); had(f, a, 2, { kind: 'hearing 2027-01-05 08:00', at: new Date('2027-01-03T18:00:00Z') }); }), 1);
  // The month turns over at Austin midnight: these were sent on December 31 there.
  assert.equal(run((f, a) => had(f, a, 30, { at: new Date('2027-01-01T05:00:00Z') })), 1);
  // Deleting the People row does not reset the count.
  assert.equal(run((f, a) => {
    had(f, a, 30);
    fill(f, 'People', 'person_id', 'a-new-id');
  }), 0);
});

test('the limit is checked again for each text in a run, and by the welcome', () => {
  const { fakes, app } = start({ now: '2027-01-29T16:30:00Z' });
  join(fakes, app);
  had(fakes, app, 29);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 1);
  assert.match(sent(fakes)[0], / hearing /);
  app.hourlyTick();
  assert.equal(fakes.fetches.length, 1);
  // A welcome would be number 31.
  const answer = post(app, body({ email: 'maria@example.com' }));
  assert.deepEqual([answer.hello, fakes.fetches.length, fakes.mail.length], [false, 1, 1]);
});

test('a whole busy month stays at 30', () => {
  const bills = Array.from({ length: 8 }, (_, i) => JSON.parse(JSON.stringify(sampleBills()[0]).replaceAll('HB 9001', `HB ${9100 + i}`).replaceAll('HB-9001', `HB-${9100 + i}`)));
  const hearings = Array.from({ length: 15 }, (_, i) => hearing({ bill_id: 'HB 9100', date: '2027-04-20', time: `${String(i + 1).padStart(2, '0')}:00` }));
  const { fakes, app } = start({ now: '2027-03-01T16:30:00Z', hearings, bills });
  assert.equal(post(app, body()).hello, true);
  for (let h = 0; h < 30 * 24; h++) {
    at(fakes, '2027-03-01T17:00:00Z');
    fakes.clock.at += h * 3600000;
    app.hourlyTick();
  }
  assert.equal(fakes.fetches.length, 30);
});

test('bills carry approved lessons in order, and approved hearings that have not started', () => {
  const { fakes, app } = start({
    hearings: [
      hearing({ date: '2027-03-01', testimony: 'invited' }), hearing({ date: '2027-03-01', bill_id: 'SB 9003' }),
      hearing({ date: '2027-02-09', chamber: 'Senate', comment_url: '', bill_id: 'SB 9005' }), hearing({ date: '2027-01-02' }),
      hearing({ date: '2027-04-01', approval: 'needs review' })
    ]
  });
  fill(fakes, 'BillTexts', 'approval', 'needs review', (r) => r.bill_id === 'HB 9001' && r.kind === 'who_wrote');
  const answer = getBills(app);
  const bill = answer.bills[0];
  assert.deepEqual(bill.lessons.map((l) => l.kind), ['bill_plain', 'who_it_affects', 'what_to_ask', 'speak_up']);
  assert.deepEqual(Object.keys(bill.lessons[0]), ['kind', 'headline', 'body', 'quote', 'where', 'plain', 'source']);
  assert.deepEqual([bill.lessons[0].where, bill.lessons[1].quote], ['Section 9001.051', '']);
  assert.ok(bill.affects && bill.author);
  assert.deepEqual(answer.hearings.map((h) => [h.date, h.chamber, h.billIds, h.invited]), [
    ['2027-02-09', 'Senate', ['SB 9005'], false], ['2027-03-01', 'House', ['HB 9001', 'SB 9003'], true]
  ]);
  assert.deepEqual(Object.keys(answer.hearings[0]), ['billIds', 'chamber', 'committee', 'date', 'time', 'later', 'place', 'invited', 'video', 'videoUrl', 'noticeUrl', 'commentUrl']);
  // A cached hearing still drops off when it starts.
  at(fakes, '2027-02-09T13:58:00Z');
  assert.equal(getBills(app).hearings.length, 2);
  at(fakes, '2027-02-09T14:00:00Z');
  assert.equal(getBills(app).hearings.length, 1);
});

test('a big answer is cached in pieces that each fit, and a missing piece is read fresh', () => {
  const long = 'Caf\u00e9 \u201cwords\u201d.\n\n- one item\n'.repeat(100).trim();
  const bills = Array.from({ length: 30 }, (_, i) => {
    const b = JSON.parse(JSON.stringify(sampleBills()[0]).replaceAll('HB 9001', `HB ${9100 + i}`));
    for (const t of Object.values(b.texts)) t.lesson_body = long;
    return b;
  });
  const { fakes, app } = start({ bills, hearings: [] });
  const puts = [];
  const cache = fakes.services.CacheService.getScriptCache();
  app.CacheService = { getScriptCache: () => ({ ...cache, put(k, v, s) { puts.push([k, Buffer.byteLength(v)]); cache.put(k, v, s); } }) };
  const first = getBills(app);
  assert.ok(JSON.stringify(first).length > 200000);
  assert.ok(puts.length > 3 && puts.every(([, n]) => n <= 100000), JSON.stringify(puts));
  const sheet = fakes.ss.getSheetByName('Bills');
  sheet.reads = 0;
  assert.deepEqual(getBills(app), first);
  assert.equal(sheet.reads, 0);
  cache.remove(puts[1][0]);
  assert.deepEqual(getBills(app), first);
  assert.ok(sheet.reads > 0);
});

test('a lesson that starts with a list keeps its words', () => {
  const bills = sampleBills();
  bills[0].texts.bill_plain.lesson_body = '- first\n- second\n\nThen more.';
  const { app } = start({ bills, hearings: [] });
  assert.equal(getBills(app).bills[0].lessons[0].body, '- first\n- second\n\nThen more.');
});

test('approve on a Hearings row approves just that hearing', () => {
  const { fakes, app } = start({ hearings: [hearing({ approval: 'needs review' }), hearing({ approval: 'needs review', bill_id: 'SB 9003' })] });
  fakes.active = { tab: 'Hearings', row: 3 };
  getBills(app);
  fakes.confirm = 'NO';
  app.menuApproveBill();
  fakes.confirm = 'YES';
  fakes.onConfirm = () => fill(fakes, 'Hearings', 'place', 'E2', (r) => r.bill_id === 'SB 9003');
  app.menuApproveBill();
  assert.match(fakes.alerts.at(-1), /nothing was approved/);
  // The owner sorting while the question is open still approves the right row.
  fakes.onConfirm = () => sortRows(fakes, 'Hearings', 'bill_id');
  app.menuApproveBill();
  assert.equal(fakes.alerts.at(-1), 'Approved the hearing for SB 9003.');
  assert.deepEqual(tab(fakes, 'Hearings').map((r) => [r.bill_id, r.approval]), [['SB 9003', 'approved'], ['HB 9001', 'needs review']]);
  assert.equal(getBills(app).hearings.length, 1);
});

test('show what sends next lists alerts waiting to go and waiting on approval', () => {
  const { fakes, app } = start({ hearings: [hearing(), hearing({ date: '2027-03-01', approval: 'needs review' })] });
  join(fakes, app);
  app.menuShowNext();
  const text = fakes.alerts.at(-1);
  assert.match(text, /Hearing alerts and invitations waiting to go[^\n]*\n- Tue Feb 9 8:00 AM, House Example Committee \(HB 9001\): 1/);
  assert.match(text, /Hearings waiting on approval or a fix:\n- HB 9001 2027-03-01 08:00: the hearing is not approved/);
});

test('the dev server has lessons and hearings to look at', async () => {
  for (const options of [{}, { now: MONDAY }]) {
    const { server, fakes } = await startServer(0, options);
    try {
      const answer = await (await fetch(`http://127.0.0.1:${server.address().port}/exec?action=bills`)).json();
      assert.ok(answer.bills.every((b) => b.lessons.length === 5));
      assert.deepEqual(answer.hearings.map((h) => [h.chamber, h.billIds]), [['House', ['HB 9001', 'HB 9002']], ['Senate', ['SB 9003']]]);
      const days = (Date.parse(answer.hearings[0].date) - fakes.clock.now()) / 86400000;
      assert.ok(days > 14 && days < 35);
    } finally {
      server.close();
    }
  }
  assert.equal(sampleHearings(Date.parse(MONDAY)).length, 3);
});

test('a hearing on a matching bill reaches the people who follow the bill we teach', () => {
  const bills = sampleBills();
  const lead = bills.find((b) => b.bill_id === 'HB 9001');
  lead.matches = ['SB 9050', 'HB 9051'];
  const { fakes, app } = start({ bills, hearings: [hearing({ bill_id: 'SB 9050', chamber: 'Senate', comment_url: '' })] });
  join(fakes, app);
  app.hourlyTick();
  assert.equal(alerts(fakes).length, 1);
  assert.match(alerts(fakes)[0], /: SB 9050 \(matches HB 9001\) has a Texas Senate hearing/);
  assert.ok(alerts(fakes)[0].length < 320);
  app.hourlyTick();
  assert.equal(alerts(fakes).length, 1);
  const seen = getBills(app);
  assert.deepEqual(seen.bills.find((b) => b.id === 'HB 9001').matches, ['SB 9050', 'HB 9051']);
  assert.deepEqual(seen.hearings[0].billIds, ['SB 9050']);
  assert.ok(!seen.bills.some((b) => b.id === 'SB 9050'));
});

test('a matching bill waits when the bill we teach is not approved, and never becomes a lesson', () => {
  const bills = sampleBills();
  bills.find((b) => b.bill_id === 'HB 9001').matches = ['SB 9050'];
  const { fakes, app } = start({ now: MONDAY, bills, hearings: [hearing({ bill_id: 'SB 9050' })] });
  fill(fakes, 'Bills', 'approval', 'needs review', (r) => r.bill_id === 'HB 9001');
  join(fakes, app);
  app.hourlyTick();
  assert.equal(alerts(fakes).length, 0);
  assert.ok(!sent(fakes).some((b) => b.includes('SB 9050')));
});

test('matching bills are checked when the bills file is built', () => {
  const bad = (matches) => { const b = sampleBills(); b[0].matches = matches; return core.checkBillSeed(b).join(' '); };
  assert.equal(bad(['SB 9050']), '');
  assert.match(bad(['banana']), /matches must look like/);
  assert.match(bad(['SB 9050', 'SB 9050']), /listed twice/);
  assert.match(bad([sampleBills()[1].bill_id]), /listed twice/);
});
