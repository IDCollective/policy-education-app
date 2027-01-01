import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createFakes, loadBackend, tab, setCell, formatDate } from './fakes.mjs';
import { startServer } from './dev-server.mjs';

const NOW = '2026-12-23T18:00:00Z';
let counter = 0;

function start() {
  const fakes = createFakes({ now: NOW });
  const app = loadBackend(fakes);
  app.setup();
  // These tests cover Capitol visits, which now sit behind a setting.
  setCell(fakes, 'Settings', { key: 'visits_open' }, 'value', 'yes');
  app.setup();
  return { fakes, app };
}
const body = (extra = {}) => ({
  action: 'signup', requestId: `request-${++counter}`, firstName: 'Maria', lastInitial: 'g',
  phone: '(512) 555-0199', email: 'maria@example.com', topics: ['education'], speakMode: 'either',
  visitIds: ['2027-01-19', '2027-01-22'], consent: true, consentVersion: '2026-12-31',
  source: 'flyer-1', pageUrl: 'https://aipolicy.intentionaldatacollective.org/#you', website: '', ...extra
});
const post = (app, data) => JSON.parse(app.doPost({ postData: { contents: typeof data === 'string' ? data : JSON.stringify(data) } }).getContent());
const visits = (app) => JSON.parse(app.doGet({ parameter: { action: 'visits' } }).getContent());
const set = (fakes, key, value) => setCell(fakes, 'Settings', { key }, 'value', value);
const count = (fakes, name) => tab(fakes, name).length;
const snapshot = (fakes) => JSON.stringify({
  zone: fakes.ss.timeZone, calendars: fakes.calendars,
  sheets: fakes.ss.sheets.map((s) => [s.name, s.frozen, [...s.cells], [...s.formats], [...s.bold]])
});

test('setup makes every tab, seeds visits, and a second run changes nothing', () => {
  const { fakes, app } = start();
  assert.deepEqual(fakes.ss.sheets.map((s) => s.name), ['Sheet1', 'People', 'Consent', 'Visits', 'Roster', 'TextLog', 'Settings', 'Problems', 'Bills', 'BillTexts', 'Hearings', 'Invites', 'Sends', 'Actions', 'Reports', 'Suggestions']);
  for (const s of fakes.ss.sheets.slice(1)) {
    assert.equal(s.frozen, 1);
    assert.equal(s.getRange(1, 1).getFontWeight(), 'bold');
  }
  assert.equal(count(fakes, 'Visits'), 16);
  assert.equal(tab(fakes, 'Visits')[0].date, '2027-01-19');
  assert.equal(tab(fakes, 'Visits')[0].start_time, '09:30');
  assert.equal(fakes.ss.timeZone, 'America/Chicago');
  assert.equal(fakes.calendars.length, 1);
  const before = snapshot(fakes);
  const message = app.setup();
  assert.equal(snapshot(fakes), before);
  assert.match(message, /Ready:[\s\S]*Still missing:[\s\S]*TWILIO_SID/);
});

test('setup keeps moved and extra columns and hand-typed dates', () => {
  const fakes = createFakes({ now: NOW });
  const app = loadBackend(fakes);
  const sheet = fakes.ss.insertSheet('Visits');
  sheet.getRange(1, 1, 1, 6).setValues([['notes', 'status', 'end_time', 'start_time', 'date', 'visit_id']]);
  sheet.getRange(2, 1, 1, 6).setValues([['keep me', 'open', '11:00', '10:00', '2027-02-02', '2027-02-02']]);
  app.setup();
  set(fakes, 'visits_open', 'yes');
  assert.equal(count(fakes, 'Visits'), 1);
  assert.equal(tab(fakes, 'Visits')[0].notes, 'keep me');
  assert.deepEqual(visits(app).visits, [{ id: '2027-02-02', date: '2027-02-02', type: '', start: '10:00', end: '11:00' }]);
});

test('GET lists open, future, unfilled dates in order', () => {
  const { fakes, app } = start();
  let answer = visits(app);
  assert.equal(answer.ok, true);
  assert.equal(answer.textsLive, false);
  assert.equal(answer.requireEmail, false);
  assert.deepEqual(answer.visits[0], { id: '2027-01-19', date: '2027-01-19', type: 'tuesday_visit', start: '09:30', end: '11:30' });
  assert.equal(answer.visits.length, 16);

  setCell(fakes, 'Visits', { visit_id: '2027-01-19' }, 'status', 'Closed');
  setCell(fakes, 'Visits', { visit_id: '2027-01-22' }, 'seat_limit', 0);
  assert.equal(visits(app).visits[0].id, '2027-01-26');
  // Late evening in Chicago is already the next day in UTC.
  fakes.clock.at = Date.parse('2027-01-27T03:00:00Z');
  assert.equal(visits(app).visits[0].id, '2027-01-26');
  fakes.clock.at = Date.parse('2027-01-27T07:00:00Z');
  assert.equal(visits(app).visits[0].id, '2027-01-29');
  assert.equal(JSON.parse(app.doGet({ parameter: {} }).getContent()).error, 'bad_request');
});

test('dates and times the Sheet turned into Date objects still read right', () => {
  const { fakes, app } = start();
  const sheet = fakes.ss.getSheetByName('Visits');
  sheet.getRange(2, 1, 999, 13).setNumberFormat('');
  sheet.getRange(2, 1, 1, 5).setValues([['2027-01-19', '2027-01-19', 'tuesday_visit', '09:30', '11:30']]);
  assert.equal(Object.prototype.toString.call(sheet.getRange(2, 2).getValue()), '[object Date]');
  assert.deepEqual(visits(app).visits[0], { id: '2027-01-19', date: '2027-01-19', type: 'tuesday_visit', start: '09:30', end: '11:30' });
  assert.equal(post(app, body()).ok, true);
  assert.equal(fakes.events[0].start, '2027-01-19T15:30:00.000Z');
});

test('a sign-up saves, invites privately and emails', () => {
  const { fakes, app } = start();
  const answer = post(app, body());
  assert.deepEqual([answer.ok, answer.invites, answer.textsLive, answer.needsStart, answer.full], [true, true, false, false, []]);
  assert.deepEqual(answer.dates.map((d) => d.id), ['2027-01-19', '2027-01-22']);
  const [person] = tab(fakes, 'People');
  assert.deepEqual([person.first_name, person.last_initial, person.phone_e164, person.topics, person.available_dates, person.source, person.status],
    ['Maria', 'G', '+15125550199', 'education', '2027-01-19, 2027-01-22', 'flyer-1', 'active']);
  const [consent] = tab(fakes, 'Consent');
  assert.equal(consent.consent_text_version, '2026-12-31');
  assert.match(consent.consent_text, /^Yes, Intentional Data Collective can text me/);
  assert.equal(consent.consent_checked, true);
  assert.deepEqual(tab(fakes, 'Roster').map((r) => [r.visit_id, r.state]), [['2027-01-19', 'held'], ['2027-01-22', 'held']]);
  assert.deepEqual(tab(fakes, 'Roster').map((r) => r.calendar_invite_id), fakes.events.map((e) => e.id));
  for (const e of fakes.events) {
    assert.deepEqual([e.guests, e.sendInvites, e.guestsCanSeeGuests, e.guestsCanInviteOthers, e.guestsCanModify], ['maria@example.com', true, false, false, false]);
    assert.match(e.description, /We'll send the meeting point before your visit\./);
  }
  assert.deepEqual(fakes.events.map((e) => e.title), ['Capitol visit', 'Capitol follow-up']);
  assert.equal(fakes.mail.length, 1);
  assert.match(fakes.mail[0].body, /Tue Jan 19, 9:30 AM to 11:30 AM[\s\S]*Calendar invites are on the way[\s\S]*5 days before/);
  assert.equal(fakes.fetches.length, 0);
  assert.equal(count(fakes, 'Problems'), 0);
  assert.equal(fakes.isLocked(), false);
});

test('no email means no invite and no mail; require_email enforces it', () => {
  const { fakes, app } = start();
  const answer = post(app, body({ email: '' }));
  assert.deepEqual([answer.ok, answer.invites, fakes.events.length, fakes.mail.length], [true, false, 0, 0]);
  set(fakes, 'require_email', 'YeS');
  assert.equal(visits(app).requireEmail, true);
  assert.deepEqual(post(app, body({ email: '' })), { ok: false, error: 'email', field: 'email' });
});

test('formula injection through every text field', () => {
  const { fakes, app } = start();
  const evil = ['=1+1', '+cmd', '-2+3', '@SUM(A1)', '\t=x', '\r=x'];
  // First names allow letters only, so these are turned away before anything is saved.
  for (const e of evil) assert.equal(post(app, body({ firstName: e })).error, 'first_name', e);
  for (const [i, e] of evil.entries()) {
    const answer = post(app, body({
      firstName: '-Ann', pageUrl: e, source: e, phone: `512-555-01${50 + i}`,
      // An address cannot start with @, so that case leaves email out.
      email: e.startsWith('@') ? '' : e.trim() + 'a@example.com'
    }));
    assert.equal(answer.ok, true, JSON.stringify([e, answer]));
  }
  for (const field of ['lastInitial', 'phone', 'speakMode', 'requestId', 'consentVersion', 'topics', 'visitIds']) {
    const value = ['topics', 'visitIds'].includes(field) ? ['=1+1'] : '=1+1';
    assert.equal(post(app, body({ [field]: value })).ok, false, field);
  }
  for (const s of fakes.ss.sheets) assert.deepEqual(s.formulas(), [], s.name);
  assert.equal(tab(fakes, 'People')[0].first_name, '-Ann');
  assert.equal(tab(fakes, 'People')[0].email, '=1+1a@example.com');
  assert.equal(tab(fakes, 'People')[0].phone_e164, '+15125550150');
  assert.equal(tab(fakes, 'Consent')[0].page_url, '=1+1');
  // A repeat sign-up rewrites the row and must stay safe.
  assert.equal(post(app, body({ firstName: '-Bea', phone: '512-555-0150' })).ok, true);
  assert.deepEqual(fakes.ss.getSheetByName('People').formulas(), []);
});

test('bad input gets a code and saves nothing', () => {
  const { fakes, app } = start();
  const bad = [
    [{ requestId: 5 }, 'bad_request'], [{ requestId: '' }, 'bad_request'],
    [{ firstName: '' }, 'first_name'], [{ firstName: 'x'.repeat(41) }, 'first_name'], [{ firstName: {} }, 'first_name'],
    [{ lastInitial: 'ab' }, 'last_initial'], [{ lastInitial: '1' }, 'last_initial'],
    [{ phone: 5125550199 }, 'phone'], [{ email: 'nope' }, 'email'], [{ email: 'a@b.com,c@d.com' }, 'email'],
    [{ email: ['a@b.co'] }, 'email'], [{ email: 'a'.repeat(250) + '@b.co' }, 'email'],
    [{ topics: [] }, 'topics'], [{ topics: 'education' }, 'topics'], [{ topics: ['education', 'jobs', 'labels', 'pricing'] }, 'topics'],
    [{ topics: ['__proto__'] }, 'topics'], [{ topics: [1] }, 'topics'],
    [{ speakMode: 'shout' }, 'speak_mode'],
    [{ visitIds: [] }, 'dates'], [{ visitIds: ['__proto__'] }, 'dates'], [{ visitIds: ['constructor'] }, 'dates'], [{ visitIds: ['2030-01-01'] }, 'dates'],
    [{ consent: 'true' }, 'consent'], [{ consent: false }, 'consent'], [{ consentVersion: '2020-01-01' }, 'consent'],
    [{ action: 'delete' }, 'bad_request']
  ];
  for (const [extra, code] of bad) assert.equal(post(app, body(extra)).error, code, JSON.stringify(extra));
  for (const raw of ['', '{', 'null', '[]', '"x"', '7']) assert.equal(post(app, raw).error, 'bad_request', raw);
  assert.equal(post(app, body({ pageUrl: 'x'.repeat(21000) })).error, 'bad_request');
  assert.equal(post(app, body({ pageUrl: 'é'.repeat(11000) })).error, 'bad_request');
  assert.equal(JSON.parse(app.doPost({}).getContent()).error, 'bad_request');
  assert.equal(count(fakes, 'People') + count(fakes, 'Consent') + count(fakes, 'Roster') + count(fakes, 'Problems'), 0);
});

test('prototype-pollution style keys do nothing', () => {
  const { app } = start();
  const raw = JSON.stringify(body()).slice(0, -1) + ',"__proto__":{"consent":true},"constructor":{"prototype":{"x":1}}}';
  assert.equal(post(app, raw).ok, true);
  assert.equal({}.x, undefined);
  assert.equal(post(app, '{"__proto__":{"action":"signup"}}').error, 'bad_request');
});

test('honeypot looks like success and saves nothing', () => {
  const { fakes, app } = start();
  const answer = post(app, body({ website: 'http://spam.example' }));
  assert.equal(answer.ok, true);
  assert.equal(count(fakes, 'People') + count(fakes, 'Consent') + fakes.mail.length, 0);
});

test('the same requestId answers the same and saves once', () => {
  const { fakes, app } = start();
  const data = body();
  const first = post(app, data);
  assert.deepEqual(post(app, data), first);
  assert.deepEqual([count(fakes, 'Consent'), fakes.mail.length, fakes.events.length], [1, 1, 2]);
  fakes.clock.at += 11 * 60 * 1000;
  post(app, data);
  assert.equal(count(fakes, 'Consent'), 2);
});

test('a repeat sign-up merges by phone', () => {
  const { fakes, app } = start();
  post(app, body({ topics: ['education', 'jobs'] }));
  const answer = post(app, body({ phone: '+1 512 555 0199', firstName: 'Mari', email: '', topics: ['labels', 'pricing'], visitIds: ['2027-01-22', '2027-01-26'], source: 'other' }));
  assert.equal(answer.ok, true);
  const [person] = tab(fakes, 'People');
  assert.equal(count(fakes, 'People'), 1);
  assert.deepEqual([person.first_name, person.email, person.source, person.topics, person.available_dates],
    ['Mari', 'maria@example.com', 'flyer-1', 'jobs, labels, pricing', '2027-01-19, 2027-01-22, 2027-01-26']);
  assert.equal(count(fakes, 'Roster'), 3);
  assert.equal(count(fakes, 'Consent'), 2);
  assert.equal(fakes.events.length, 3);
});

test('opted_out stays out, gets no text and is told to send START', () => {
  const { fakes, app } = start();
  post(app, body());
  setCell(fakes, 'People', { first_name: 'Maria' }, 'status', 'opted_out');
  set(fakes, 'texts_live', 'yes');
  const answer = post(app, body());
  assert.deepEqual([answer.ok, answer.needsStart], [true, true]);
  assert.equal(tab(fakes, 'People')[0].status, 'opted_out');
  assert.equal(fakes.fetches.length, 0);
});

test('partly full saves the rest; all full saves nothing', () => {
  const { fakes, app } = start();
  setCell(fakes, 'Visits', { visit_id: '2027-01-19' }, 'seat_limit', 1);
  assert.equal(post(app, body()).ok, true);
  assert.equal(visits(app).visits[0].id, '2027-01-22');
  const partly = post(app, body({ phone: '512-555-0177' }));
  assert.deepEqual(partly.full, ['2027-01-19']);
  assert.deepEqual(partly.dates.map((d) => d.id), ['2027-01-22']);
  const none = post(app, body({ phone: '512-555-0188', visitIds: ['2027-01-19'] }));
  assert.equal(none.error, 'dates_full');
  assert.equal(count(fakes, 'People'), 2);
  assert.equal(count(fakes, 'Consent'), 2);
  // Someone who already has the seat is not turned away.
  assert.deepEqual(post(app, body()).full, []);
  // Matched and confirmed rows hold seats; other states free them.
  for (const [state, open] of [['matched', false], ['Confirmed', false], ['declined', true]]) {
    setCell(fakes, 'Roster', { visit_id: '2027-01-19' }, 'state', state);
    assert.equal(visits(app).visits[0].id === '2027-01-19', open, state);
  }
});

test('columns can be moved and added', () => {
  const { fakes, app } = start();
  for (const name of ['People', 'Roster', 'Settings']) {
    const sheet = fakes.ss.getSheetByName(name);
    const width = sheet.getLastColumn();
    const rows = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), width).getValues();
    sheet.getRange(1, 1, rows.length, width).setNumberFormat('@');
    sheet.getRange(1, 1, rows.length, width + 1).setValues(rows.map((r, i) => [i ? '' : 'owner_notes', ...r.reverse()]));
  }
  post(app, body());
  setCell(fakes, 'People', { first_name: 'Maria' }, 'owner_notes', 'called');
  assert.equal(post(app, body()).ok, true);
  assert.equal(count(fakes, 'People'), 1);
  assert.equal(tab(fakes, 'People')[0].owner_notes, 'called');
  assert.equal(tab(fakes, 'People')[0].phone_e164, '+15125550199');
  assert.equal(tab(fakes, 'Roster')[0].calendar_invite_id, fakes.events[0].id);
});

test('calendar and email failures still save and leave a Problems row without contact details', () => {
  const { fakes, app } = start();
  fakes.fail.calendar = true;
  fakes.fail.mail = true;
  const answer = post(app, body());
  assert.deepEqual([answer.ok, answer.invites], [true, false]);
  assert.equal(count(fakes, 'Roster'), 2);
  const problems = tab(fakes, 'Problems');
  assert.deepEqual(problems.map((p) => p.where), ['calendar', 'email']);
  assert.ok(!/@|555/.test(JSON.stringify(problems.map((p) => p.what_happened))));
  // The next sign-up sends the invites that were missed.
  fakes.fail.calendar = false;
  assert.equal(post(app, body()).invites, true);
  assert.equal(fakes.events.length, 2);
});

test('an unexpected error is plain and private', () => {
  const { fakes, app } = start();
  fakes.ss.getSheetByName('People').getDataRange = () => { throw new Error('boom "Maria" maria@example.com 5125550199'); };
  assert.deepEqual(post(app, body()), { ok: false, error: 'server' });
  const [row] = tab(fakes, 'Problems');
  assert.equal(row.where, 'doPost');
  assert.ok(!/Maria|@|555/.test(row.what_happened), row.what_happened);
  assert.equal(fakes.isLocked(), false);
});

test('busy when the lock is taken or after 60 sign-ups in 10 minutes', () => {
  const { fakes, app } = start();
  fakes.fail.lock = true;
  assert.equal(post(app, body()).error, 'busy');
  fakes.fail.lock = false;
  for (let i = 0; i < 60; i++) assert.equal(post(app, body({ phone: `512-555-${String(1000 + i)}`, email: '' })).ok, true);
  assert.equal(post(app, body()).error, 'busy');
  fakes.clock.at += 10 * 60 * 1000 + 1;
  assert.equal(post(app, body()).ok, true);
});

test('live texts send exactly one well-formed Twilio call', () => {
  const { fakes, app } = start();
  fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'tok').set('TWILIO_FROM', '+15125550100');
  set(fakes, 'texts_live', 'YES');
  const data = body({ visitIds: visits(app).visits.map((v) => v.id) });
  assert.equal(post(app, data).textsLive, true);
  post(app, data);
  assert.equal(fakes.fetches.length, 1);
  assert.equal(fakes.mail.length, 0);
  const { url, options } = fakes.fetches[0];
  assert.equal(url, 'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
  assert.equal(options.method, 'post');
  assert.equal(options.muteHttpExceptions, true);
  assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('AC1:tok').toString('base64'));
  assert.deepEqual([options.payload.To, options.payload.From], ['+15125550199', '+15125550100']);
  assert.ok(options.payload.Body.length < 320);
  assert.match(options.payload.Body, /Reply STOP/);
  const [log] = tab(fakes, 'TextLog');
  assert.deepEqual([log.direction, log.twilio_sid, log.status, log.phone_e164], ['out', 'SM_fake_1', 'queued', '+15125550199']);
});

test('Twilio errors are logged by code and never fail the sign-up', () => {
  const { fakes, app } = start();
  set(fakes, 'texts_live', 'yes');
  assert.equal(post(app, body()).ok, true);
  assert.equal(fakes.fetches.length, 0);
  fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'secret-token').set('TWILIO_FROM', '+15125550100');
  fakes.fetchReply = { code: 400, body: { code: 21211 } };
  assert.equal(post(app, body()).ok, true);
  fakes.fail.fetch = true;
  assert.equal(post(app, body()).ok, true);
  assert.deepEqual(tab(fakes, 'TextLog').map((r) => r.status), ['error not_configured', 'error 21211', 'error network']);
  assert.ok(!/secret-token|AC1/.test(JSON.stringify([tab(fakes, 'TextLog'), tab(fakes, 'Problems')])));
});

test('menu test sign-up and removal leave real rows alone', () => {
  const { fakes, app } = start();
  app.onOpen();
  assert.deepEqual(fakes.menus[0].items.map((i) => i[0]), ['Finish setup', 'Add bills to review', 'Review the bills', 'Approve the bill on this row', 'Approve the invitation on this row', 'Text me the message on this row', 'Show what sends next', 'Check for hearings now', 'Send me a test sign-up', 'Remove test sign-ups']);
  app.menuFinishSetup();
  // A real person who came from a ?from=test link must survive removal.
  post(app, body({ source: 'test' }));
  const real = JSON.stringify(['People', 'Consent', 'Roster'].map((n) => tab(fakes, n)));
  set(fakes, 'texts_live', 'yes');
  app.menuTestSignup();
  assert.match(fakes.alerts.at(-1), /Test sign-up saved/);
  const testPerson = tab(fakes, 'People')[1];
  assert.deepEqual([testPerson.source, testPerson.phone_e164, testPerson.email], ['test', '+15125550142', 'owner@example.org']);
  assert.equal(fakes.fetches.length, 0);
  assert.equal(fakes.mail.at(-1).to, 'owner@example.org');
  app.menuRemoveTests();
  assert.match(fakes.alerts.at(-1), /Removed 1 test/);
  assert.equal(JSON.stringify(['People', 'Consent', 'Roster'].map((n) => tab(fakes, n))), real);
  assert.deepEqual(fakes.events.map((e) => e.deleted), [false, false, true]);
  app.menuRemoveTests();
  assert.match(fakes.alerts.at(-1), /Removed 0/);
});

test('appending past the last row grows the tab', () => {
  const { fakes, app } = start();
  fakes.ss.getSheetByName('Roster').maxRows = 2;
  assert.equal(post(app, body()).ok, true);
  assert.equal(count(fakes, 'Roster'), 2);
});

test('each tab is read once per request', () => {
  const { fakes, app } = start();
  for (const s of fakes.ss.sheets) s.reads = 0;
  post(app, body());
  for (const s of fakes.ss.sheets) assert.ok(s.reads <= 1, `${s.name} ${s.reads}`);
});

for (const zone of ['UTC', 'Asia/Tokyo']) {
  test(`event times are Chicago wall time when the server zone is ${zone}`, () => {
    const script = `
      import { createFakes, loadBackend } from './fakes.mjs';
      const f = createFakes({ now: '${NOW}' }); const a = loadBackend(f); a.setup();
      for (let r = 2; r <= f.ss.getSheetByName('Settings').getLastRow(); r++) {
        const s = f.ss.getSheetByName('Settings');
        if (s.getRange(r, 1).getValue() === 'visits_open') s.getRange(r, 2).setValue('yes');
      }
      a.setup();
      a.doPost({ postData: { contents: JSON.stringify(${JSON.stringify(body({ visitIds: ['2027-01-19', '2027-03-19'] }))}) } });
      const s = f.ss.getSheetByName('Visits');
      process.stdout.write(JSON.stringify([f.events.map((e) => [e.start, e.end]), new Date(0).getTimezoneOffset()]));
    `;
    // 2027-03-19 is after the spring clock change.
    const prepared = script.replace("}\n      a.setup();", `}\n      a.setup();
      f.ss.getSheetByName('Visits').getRange(18, 1, 1, 5).setValues([['2027-03-19', '2027-03-19', 'friday_followup', '16:00', '17:30']]);
      f.ss.getSheetByName('Visits').getRange(18, 12).setValue('open');`);
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', prepared], {
      cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, TZ: zone }, encoding: 'utf8'
    });
    const [events, offset] = JSON.parse(out);
    assert.equal(offset, zone === 'UTC' ? 0 : -540);
    assert.deepEqual(events, [
      ['2027-01-19T15:30:00.000Z', '2027-01-19T17:30:00.000Z'],
      ['2027-03-19T21:00:00.000Z', '2027-03-19T22:30:00.000Z']
    ]);
    assert.equal(formatDate(new Date(events[1][0]), 'America/Chicago', 'HH:mm'), '16:00');
  });
}

test('dev server serves the API, state, settings and config', async () => {
  const { server, app } = await startServer(0, { now: NOW });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fetch(base + '/__set', { method: 'POST', body: JSON.stringify({ visits_open: 'yes' }) });
    app.setup();
    const got = await fetch(base + '/exec?action=visits');
    assert.equal(got.headers.get('access-control-allow-origin'), '*');
    assert.equal((await got.json()).visits.length, 16);
    const sent = await fetch(base + '/exec', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body()) });
    assert.equal((await sent.json()).ok, true);
    await fetch(base + '/__set', { method: 'POST', body: JSON.stringify({ texts_live: 'yes' }) });
    assert.equal((await (await fetch(base + '/exec?action=visits')).json()).textsLive, true);
    const state = await (await fetch(base + '/__state')).json();
    assert.equal(state.tabs.People.length, 1);
    assert.equal(state.events.length, 2);
    assert.equal(state.mail.length, 1);
    assert.match(await (await fetch(base + '/config.js')).text(), /ENDPOINT: '\/exec'/);
    assert.equal((await fetch(base + '/%2e%2e%2fSPEC.md')).status, 404);
  } finally {
    server.close();
  }
});
