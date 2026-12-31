// Which kinds of texts a person gets: lessons, hearings, It's Assembly! and Capitol meetups.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createFakes, loadBackend, tab, setCell } from './fakes.mjs';
import { sampleBills } from './dev-server.mjs';

const core = createRequire(import.meta.url)('../backend/src/Core.js');
const MONDAY = '2027-01-04T16:30:00Z';
const INVITE = "Intentional Data Collective: It's Assembly! is Sat Mar 13 at 2pm at the library. Come share what you've seen. Reply STOP to opt out.";
let counter = 0;

const set = (fakes, key, value) => setCell(fakes, 'Settings', { key }, 'value', value);
const add = (app, fakes, name, rows) => app.appendRows_(app.readTable_(fakes.ss, name, []), rows);
function start() {
  const fakes = createFakes({ now: MONDAY });
  const app = loadBackend(fakes);
  app.setup();
  fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'tok').set('TWILIO_FROM', '+15125550100');
  app.addBills_(sampleBills());
  for (const name of ['Bills', 'BillTexts']) app.writeCells_(app.readTable_(fakes.ss, name, []), 2, tab(fakes, name).map(() => ({ approval: 'approved' })));
  add(app, fakes, 'Hearings', [{ bill_id: 'HB 9001', chamber: 'House', committee: 'Example', date: '2027-02-09', time: '08:00', place: 'JHR 120', testimony: 'public',
    notice_url: 'https://capitol.texas.gov/example.htm', comment_url: '', approval: 'approved' }]);
  return { fakes, app };
}
const post = (app, extra) => JSON.parse(app.doPost({ postData: { contents: JSON.stringify({
  action: 'signup', requestId: `choice-request-${++counter}`, firstName: 'Maria', lastInitial: 'g', phone: '512-555-0199', email: '', topics: ['data-centers'],
  consent: true, consentVersion: core.CONSENT_VERSION, source: '', pageUrl: '', website: '', ...extra
}) } }).getContent());
const invite = (extra = {}) => ({ invite_id: 'assembly-march', kind: 'assembly', date: '2027-03-13', time: '14:00', body: INVITE, approval: 'approved', ...extra });
const kinds = (fakes) => fakes.fetches.map((f) => f.options.payload.Body).map((b) => /day \d of 5/.test(b) ? 'lesson' : /has a Texas House hearing/.test(b) ? 'hearing' : /Assembly!/.test(b) ? 'assembly' : /Capitol/.test(b) ? 'capitol' : b);

test('each person gets only the kinds they kept on', () => {
  const people = [
    ['0101', undefined, ['assembly', 'capitol', 'hearing', 'lesson']],
    ['0102', ['hearings', 'assemblies', 'capitol'], ['assembly', 'capitol', 'hearing']],
    ['0103', ['hearings'], ['hearing']],
    ['0104', ['lessons'], ['lesson']],
    ['0105', ['assemblies'], ['assembly']],
    ['0106', ['capitol'], ['capitol']]
  ];
  for (const [last, texts, want] of people) {
    const { fakes, app } = start();
    add(app, fakes, 'Invites', [invite(), invite({ invite_id: 'capitol-march', kind: 'capitol', body: 'Intentional Data Collective: Meet us at the Capitol Tue Mar 16 at 9:30am. Reply STOP to opt out.' })]);
    assert.equal(post(app, { phone: '512-555-' + last, texts }).ok, true);
    set(fakes, 'texts_live', 'yes');
    app.hourlyTick(); app.hourlyTick();
    assert.deepEqual(kinds(fakes).sort(), want, String(texts));
    assert.equal(tab(fakes, 'Problems').length, 0);
  }
});

test('turning lessons off later keeps the alerts, and nothing repeats', () => {
  const { fakes, app } = start();
  post(app, {});
  set(fakes, 'texts_live', 'yes');
  app.hourlyTick();
  assert.deepEqual(kinds(fakes).sort(), ['hearing', 'lesson']);
  set(fakes, 'texts_live', 'no');
  post(app, { texts: ['hearings', 'assemblies', 'capitol'] });
  set(fakes, 'texts_live', 'yes');
  assert.equal(tab(fakes, 'People').length, 1);
  assert.equal(tab(fakes, 'People')[0].texts, 'hearings, assemblies, capitol');
  add(app, fakes, 'Invites', [invite()]);
  for (let h = 0; h < 72; h++) { fakes.clock.at += 3600000; app.hourlyTick(); }
  assert.deepEqual(kinds(fakes).sort(), ['assembly', 'hearing', 'lesson']);
  assert.doesNotMatch(app.showNext_(fakes.ss), /people with no new bill/i);
});

test('an invitation waits for approval, a good row and a future date', () => {
  for (const [extra, problem] of [[{ approval: '' }, 0], [{ date: '2027-01-02' }, 0], [{ kind: 'party' }, 1], [{ body: 'Come over. Reply STOP to opt out.' }, 1], [{ body: 'Intentional Data Collective: Come over.' }, 1]]) {
    const { fakes, app } = start();
    post(app, { texts: ['assemblies', 'capitol'] });
    add(app, fakes, 'Invites', [invite(extra)]);
    set(fakes, 'texts_live', 'yes');
    app.hourlyTick(); app.hourlyTick();
    assert.equal(fakes.fetches.length, 0, JSON.stringify(extra));
    assert.equal(tab(fakes, 'Problems').length, problem, JSON.stringify(extra));
  }
});

test('approving an invitation from the menu shows the words and how many people', () => {
  const { fakes, app } = start();
  post(app, {}); post(app, { phone: '512-555-0177', texts: ['lessons'] });
  add(app, fakes, 'Invites', [invite({ approval: '' })]);
  fakes.active = { tab: 'Invites', row: 2 };
  fakes.confirm = 'NO';
  app.menuApproveInvite();
  assert.equal(tab(fakes, 'Invites')[0].approval, '');
  fakes.confirm = 'YES';
  app.menuApproveInvite();
  assert.equal(tab(fakes, 'Invites')[0].approval, 'approved');
  assert.match(JSON.stringify(fakes.alerts), /People who will get it: 1\./);
  assert.match(JSON.stringify(fakes.alerts), /It's Assembly! is Sat Mar 13/);
});

test('the sign-up refuses no choice at all or one nobody knows', () => {
  const { app } = start();
  for (const texts of [[], ['lessons', 'spam'], 'lessons', null]) assert.deepEqual([post(app, { texts }).ok, post(app, { texts }).error], [false, 'texts']);
  assert.deepEqual(core.textChoices(''), core.TEXT_CHOICES);
  assert.deepEqual(core.textChoices('none'), []);
});
