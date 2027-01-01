// Which bills a person follows: up to 3 in each topic, picked by them or by us.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createFakes, loadBackend, tab, setCell } from './fakes.mjs';
import { sampleBills } from './dev-server.mjs';

const core = createRequire(import.meta.url)('../backend/src/Core.js');
let counter = 0;
const add = (app, fakes, name, rows) => app.appendRows_(app.readTable_(fakes.ss, name, []), rows);
const hearing = (bill_id, time) => ({ bill_id, chamber: 'House', committee: 'Example ' + bill_id, date: '2027-04-20', time, place: 'JHR 120', testimony: 'public',
  notice_url: 'https://capitol.texas.gov/example.htm', comment_url: '', approval: 'approved' });
function start() {
  const fakes = createFakes({ now: '2027-01-04T16:30:00Z' });
  const app = loadBackend(fakes);
  app.setup();
  fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'tok').set('TWILIO_FROM', '+15125550100');
  app.addBills_(sampleBills());
  for (const name of ['Bills', 'BillTexts']) app.writeCells_(app.readTable_(fakes.ss, name, []), 2, tab(fakes, name).map(() => ({ approval: 'approved' })));
  return { fakes, app };
}
const live = (fakes, v) => setCell(fakes, 'Settings', { key: 'texts_live' }, 'value', v);
const post = (app, extra) => JSON.parse(app.doPost({ postData: { contents: JSON.stringify({
  action: 'signup', requestId: `picks-request-${++counter}`, firstName: 'Maria', lastInitial: 'g', phone: '512-555-0199', email: '', topics: ['data-centers'],
  consent: true, consentVersion: core.CONSENT_VERSION, source: '', pageUrl: '', website: '', ...extra
}) } }).getContent());
const days = (app, fakes, n) => { for (let h = 0; h < n * 24; h++) { app.hourlyTick(); fakes.clock.at += 3600000; } };
const taught = (fakes) => [...new Set(fakes.fetches.map((f) => /: (\w+ \d+), day \d of 5/.exec(f.options.payload.Body)?.[1]).filter(Boolean))];
const heard = (fakes) => fakes.fetches.map((f) => /: (.+) has a Texas House hearing/.exec(f.options.payload.Body)?.[1]).filter(Boolean).sort();

// The made-up data center bills, by priority: HB 9001, SB 9003, SB 9005, HB 9007.
test('picked bills are the only ones taught and the only hearings sent', () => {
  const { fakes, app } = start();
  assert.equal(post(app, { picks: { 'data-centers': ['HB 9007', 'SB 9003'] } }).ok, true);
  assert.equal(tab(fakes, 'People')[0].bills, 'data-centers: HB 9007 + SB 9003');
  add(app, fakes, 'Hearings', [hearing('HB 9001', '08:00'), hearing('HB 9007', '09:00')]);
  live(fakes, 'yes');
  days(app, fakes, 35);
  assert.deepEqual(taught(fakes), ['SB 9003', 'HB 9007']);
  assert.deepEqual(heard(fakes), ['HB 9007']);
  assert.equal(tab(fakes, 'Problems').length, 0);
});

test('left to us, they get our top 3 in the topic and never a fourth', () => {
  for (const picks of [undefined, {}, { 'data-centers': [] }]) {
    const { fakes, app } = start();
    post(app, { picks });
    assert.equal(tab(fakes, 'People')[0].bills, 'data-centers: our picks');
    add(app, fakes, 'Hearings', [hearing('SB 9005', '08:00'), hearing('HB 9007', '09:00')]);
    live(fakes, 'yes');
    days(app, fakes, 45);
    assert.deepEqual(taught(fakes), ['HB 9001', 'SB 9003', 'SB 9005']);
    assert.deepEqual(heard(fakes), ['SB 9005']);
  }
});

test('a bill approved later fills an open place, and does not push out one they began', () => {
  const { fakes, app } = start();
  const approve = (id, v) => { for (const n of ['Bills', 'BillTexts']) tab(fakes, n).forEach((r, i) => { if (r.bill_id === id) app.writeCells_(app.readTable_(fakes.ss, n, []), i + 2, [{ approval: v }]); }); };
  approve('HB 9001', ''); 
  post(app, {});
  live(fakes, 'yes');
  days(app, fakes, 2);
  approve('HB 9001', 'approved');
  days(app, fakes, 45);
  assert.deepEqual(taught(fakes), ['SB 9003', 'HB 9001', 'SB 9005']);
});

test('swapping bills stops the old one and starts the new one', () => {
  const { fakes, app } = start();
  post(app, { picks: { 'data-centers': ['HB 9001'] } });
  live(fakes, 'yes');
  days(app, fakes, 2);
  live(fakes, 'no');
  post(app, { picks: { 'data-centers': ['SB 9005'] } });
  live(fakes, 'yes');
  const before = fakes.fetches.length;
  days(app, fakes, 14);
  const after = fakes.fetches.slice(before).map((f) => f.options.payload.Body);
  assert.equal(after.length, 6);
  assert.ok(after.every((b) => /SB[ -]9005/.test(b) && !/HB[ -]9001/.test(b)));
});

test('a hearing on a near copy reaches people who follow the bill we teach, and nobody else', () => {
  const { fakes, app } = start();
  setCell(fakes, 'Bills', { bill_id: 'HB 9007' }, 'matches', 'HB 9999');
  post(app, { picks: { 'data-centers': ['HB 9007'] }, texts: ['hearings'] });
  post(app, { phone: '512-555-0177', picks: { 'data-centers': ['HB 9001'] }, texts: ['hearings'] });
  add(app, fakes, 'Hearings', [hearing('HB 9999', '08:00')]);
  live(fakes, 'yes');
  days(app, fakes, 1);
  assert.deepEqual(heard(fakes), ['HB 9999 (matches HB 9007)']);
});

test('a bill in two topics counts under one of them', () => {
  const had = Object.create(null);
  const b = (id, priority, ...topics) => ({ key: core.billKey(id), id, topics, priority, approved: true, hold: false });
  const bills = [b('HB 1', 1, 'education', 'checking-ai'), b('HB 2', 2, 'education'), b('HB 3', 3, 'education'), b('HB 4', 4, 'education'), b('HB 5', 5, 'checking-ai')];
  const names = (t, p) => core.followedBills(t, p, bills, had).map((x) => x.id + ' ' + x.topics).sort();
  assert.deepEqual(names(['education', 'checking-ai'], {}), ['HB 1 education', 'HB 2 education', 'HB 3 education', 'HB 5 checking-ai']);
  assert.deepEqual(names(['checking-ai'], {}), ['HB 1 checking-ai', 'HB 5 checking-ai']);
  assert.deepEqual(names(['education', 'checking-ai'], { 'education': ['HB 4'] }), ['HB 4 education', 'HB 5 checking-ai']);
});

test('sign-up refuses picks the app would never send, and saves nothing', () => {
  const { fakes, app } = start();
  for (const picks of ['HB 9001', ['HB 9001'], { jobs: ['HB 9001'] }, { 'data-centers': 'HB 9001' }, { 'data-centers': ['HB 9001', 'SB 9003', 'SB 9005', 'HB 9007'] },
    { 'data-centers': ['HB 9001', 'HB 9001'] }, { 'data-centers': ['=1+1'] }, { 'data-centers': [1] }, { 'data-centers': ['HB 1'] }, { 'data-centers': ['HB 9002'] }]) {
    assert.deepEqual([post(app, { picks }).error], ['bills'], JSON.stringify(picks));
  }
  assert.equal(tab(fakes, 'People').length, 0);
});

test('the Sheet cell reads back the same, and a blank or odd one means we pick', () => {
  const picks = { 'data-centers': ['SB 293', 'HB 529'] };
  assert.deepEqual(core.readPicks(core.picksText(['data-centers', 'jobs'], picks)), picks);
  for (const cell of ['', undefined, 'none', 'jobs: our picks', ':;']) assert.deepEqual(core.readPicks(cell), {});
  assert.deepEqual(core.readPicks('Jobs: hb9001, SB 2'), { jobs: ['HB 9001', 'SB 2'] });
});

const FINISH = 'Intentional Data Collective: You finished your bills! Take action on what you learned and tell us what you did, or pick your next bills: https://aipolicy.intentionaldatacollective.org/#next/HB-9001.SB-9003.SB-9005 Reply STOP to opt out.';
const bodies = (fakes) => fakes.fetches.map((f) => f.options.payload.Body);

test('finishing sends one text the next weekday, and alerts for those bills keep coming', () => {
  const { fakes, app } = start();
  post(app, {});
  live(fakes, 'yes');
  days(app, fakes, 45);
  assert.equal(bodies(fakes).filter((b) => b.includes('You finished')).length, 1);
  assert.equal(bodies(fakes).at(-1), FINISH);
  assert.ok(FINISH.length < 320);
  const dates = fakes.fetches.map((f) => new Date(f.at).toISOString().slice(0, 10));
  assert.equal(new Set(dates).size, 16);
  // They pick new bills in another topic, and still hear about the ones they finished.
  live(fakes, 'no');
  post(app, { topics: ['education'] });
  live(fakes, 'yes');
  add(app, fakes, 'Hearings', [hearing('HB 9001', '08:00'), hearing('HB 9007', '09:00')]);
  days(app, fakes, 1);
  assert.deepEqual(heard(fakes), ['HB 9001']);
  assert.equal(tab(fakes, 'Problems').length, 0);
});

test('back for more: our picks move on to new bills, and finishing those says so again', () => {
  const { fakes, app } = start();
  post(app, {});
  live(fakes, 'yes');
  days(app, fakes, 45);
  live(fakes, 'no');
  post(app, {});
  assert.equal(tab(fakes, 'People')[0].bills, 'data-centers: our picks (6 in all)');
  live(fakes, 'yes');
  days(app, fakes, 20);
  assert.deepEqual(taught(fakes), ['HB 9001', 'SB 9003', 'SB 9005', 'HB 9007']);
  assert.equal(bodies(fakes).filter((b) => b.includes('You finished')).length, 2);
  assert.ok(bodies(fakes).at(-1).includes('#next/HB-9007 '));
});

test('no finish text with education off, and the longest one still fits', () => {
  const { fakes, app } = start();
  post(app, { texts: ['hearings'] });
  live(fakes, 'yes');
  days(app, fakes, 30);
  assert.equal(fakes.fetches.length, 0);
  const had = {}, many = Array.from({ length: 9 }, (_, i) => ({ key: 'HB1000' + i, id: 'HB 1000' + i, hold: false }));
  for (const b of many) had[b.key] = Object.fromEntries(core.TEXT_KINDS.map((k) => [k, true]));
  const t = core.finishedText(many, had, '');
  assert.ok(t.body.length < 320 && t.keys.length === 9, String(t.body.length));
  delete had.HB10004.speak_up;
  assert.equal(core.finishedText(many, had, ''), null);
});

const tell = (app, extra) => JSON.parse(app.doPost({ postData: { contents: JSON.stringify({ action: 'did', requestId: `did-request-${++counter}`, billId: 'HB 9001', did: ['contacted', 'shared'], note: 'I called.', website: '', ...extra }) } }).getContent());

test('what people did is saved without saying who they are', () => {
  const { fakes, app } = start();
  assert.deepEqual(tell(app, { requestId: 'same-request', phone: '5125550199', firstName: 'Maria' }), { ok: true });
  assert.deepEqual(tell(app, { requestId: 'same-request' }), { ok: true });
  const rows = tab(fakes, 'Actions');
  assert.deepEqual(rows.map((r) => [r.bill_id, r.action, r.note]), [['HB 9001', 'Called or wrote a lawmaker', 'I called.'], ['HB 9001', 'Talked about it with someone', '']]);
  assert.equal(rows[0].report_id, rows[1].report_id);
  assert.ok(!/Maria|5550199/.test(JSON.stringify(rows)));
  tell(app, { website: 'spam' });
  assert.equal(tab(fakes, 'Actions').length, 2);
  for (const [bad, error] of [[{ billId: 'HB 1' }, 'bill'], [{ billId: '=1' }, 'bill'], [{ did: [] }, 'did'], [{ did: ['__proto__'] }, 'did'], [{ did: 'shared' }, 'did'], [{ requestId: 'x' }, 'bad_request']]) assert.equal(tell(app, bad).error, error);
  tell(app, { note: '=IMPORTXML("http://x")\nhi' + 'a'.repeat(900) });
  const note = tab(fakes, 'Actions')[2].note;
  assert.ok(/^'?=IMPORTXML/.test(note) && !note.includes('\n') && note.length <= 501);
  for (let i = 0; i < 70; i++) tell(app, {});
  assert.equal(tell(app, {}).error, 'busy');
  assert.equal(post(app, {}).ok, true);
});

test('the app and the Sheet agree on what people can tell us', async () => {
  const { readFile } = await import('node:fs/promises');
  const window = {};
  new Function('window', await readFile(new URL('../site/config.js', import.meta.url), 'utf8'))(window);
  assert.deepEqual(Object.fromEntries(window.CAPITOL.REPORTS.map((a) => [a.id, a.label])), { ...core.REPORT_KINDS });
  assert.deepEqual(Object.fromEntries(window.CAPITOL.ACTIONS.map((a) => [a.id, a.label])), { ...core.ACTIONS });
});

const complain = (app, extra) => JSON.parse(app.doPost({ postData: { contents: JSON.stringify({ action: 'report', requestId: `report-request-${++counter}`, billId: 'HB 9001', day: 2, kind: 'wrong', words: 'The date is off.\nSee section 2.', email: '', website: '', ...extra }) } }).getContent());

test('a report is saved and emailed once, and a mail problem never loses it', () => {
  const { fakes, app } = start();
  assert.deepEqual(complain(app, { requestId: 'same-report', email: 'ana@example.org' }), { ok: true });
  assert.deepEqual(complain(app, { requestId: 'same-report' }), { ok: true });
  let rows = tab(fakes, 'Reports');
  assert.deepEqual(rows.map((r) => [r.about, r.kind, r.what_they_said, r.email, r.status]), [['HB 9001, day 2', 'Something is wrong', 'The date is off.\nSee section 2.', 'ana@example.org', 'new']]);
  assert.equal(fakes.mail.length, 1);
  assert.match(JSON.stringify(fakes.mail[0]), /dominique\.charlie@intentionaldatacollective\.org.*HB 9001, day 2.*The date is off.*ana@example\.org/);
  assert.equal(complain(app, { billId: '', day: 3 }).ok, true);
  assert.equal(tab(fakes, 'Reports')[1].about, 'The app');
  complain(app, { website: 'spam' });
  for (const [bad, error] of [[{ words: ' ' }, 'words'], [{ words: 5 }, 'words'], [{ kind: 'toString' }, 'kind'], [{ billId: '=1' }, 'bill'], [{ email: 'nope' }, 'email'], [{ email: 'a@b.co, c@d.co' }, 'email'], [{ requestId: '' }, 'bad_request']]) assert.equal(complain(app, bad).error, error);
  assert.equal(tab(fakes, 'Reports').length, 2);
  complain(app, { words: '=IMPORTXML("http://x")' });
  assert.ok(/^'?=IMPORTXML/.test(tab(fakes, 'Reports')[2].what_they_said));
  for (let i = 0; i < 40; i++) assert.equal(complain(app, {}).ok, true);
  assert.equal(fakes.mail.length, 25);
  assert.equal(tab(fakes, 'Reports').length, 43);
  for (let i = 0; i < 30; i++) complain(app, {});
  assert.equal(complain(app, {}).error, 'busy');
  assert.equal(post(app, {}).ok, true);
});
