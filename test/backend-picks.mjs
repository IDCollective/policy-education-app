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
  assert.equal(after.length, 5);
  assert.ok(after.every((b) => b.includes('SB 9005')));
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
