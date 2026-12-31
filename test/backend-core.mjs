import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { build } from '../backend/build.mjs';

const require = createRequire(import.meta.url);
const core = require('../backend/src/Core.js');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('consent text, version and topic ids match site/config.js', () => {
  const window = {};
  vm.runInNewContext(read('../site/config.js'), { window });
  assert.equal(core.CONSENT_TEXT, window.CAPITOL.CONSENT_TEXT);
  assert.equal(core.CONSENT_VERSION, window.CAPITOL.CONSENT_VERSION);
  assert.deepEqual(core.TOPICS.map((t) => t.id), Array.from(window.CAPITOL.TOPICS, (t) => t.id));
});

test('topic labels match site/config.js', () => {
  const window = {};
  vm.runInNewContext(read('../site/config.js'), { window });
  assert.deepEqual(core.TOPICS.map((t) => t.label), Array.from(window.CAPITOL.TOPICS, (t) => t.label));
});

test('consent words and version are the ones in the contract', () => {
  assert.equal(core.CONSENT_VERSION, '2026-12-31');
  assert.ok(read('../docs/education-first.md').includes('`' + core.CONSENT_TEXT + '`'));
});

test('dist/Code.gs is current and has no module line', () => {
  const dist = read('../backend/dist/Code.gs');
  assert.equal(dist, build());
  assert.ok(!dist.includes('module.exports'));
});

test('manifest has the required settings and scopes', () => {
  const m = JSON.parse(read('../backend/appsscript.json'));
  assert.equal(m.runtimeVersion, 'V8');
  assert.equal(m.timeZone, 'America/Chicago');
  assert.deepEqual(m.webapp, { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });
  assert.deepEqual(m.oauthScopes.map((s) => s.split('/auth/')[1]).sort(), [
    'script.container.ui', 'script.external_request', 'script.scriptapp', 'script.send_mail', 'spreadsheets.currentonly', 'userinfo.email'
  ]);
});

test('phone normalization table', () => {
  const table = [
    ['512-555-0142', '+15125550142'], ['(512) 555 0142', '+15125550142'], ['512.555.0142', '+15125550142'],
    ['5125550142', '+15125550142'], ['1 512 555 0142', '+15125550142'], ['+1 (512) 555-0142', '+15125550142'],
    [' +15125550142 ', '+15125550142'],
    ['112-555-0142', null], ['012-555-0142', null], ['512-155-0142', null], ['512-055-0142', null],
    ['555-0142', null], ['2 512 555 0142', null], ['+44 20 7946 0958', null], ['+512 555 0142', null],
    ['512-555-0142 ext 3', null], ['=5125550142', null], ['', null], [5125550142, null], [null, null]
  ];
  for (const [input, want] of table) assert.equal(core.normalizePhone(input), want, String(input));
});

test('yes and no in any case', () => {
  for (const v of ['yes', 'YES', ' Yes ', true]) assert.equal(core.parseYes(v), true);
  for (const v of ['no', 'NO', '', 'y', false, undefined]) assert.equal(core.parseYes(v), false);
});

test('welcome text stays under 320 characters with 16 dates and keeps STOP', () => {
  const dates = core.seedVisits().map((v) => v.date);
  assert.equal(dates.length, 16);
  for (const first of ['Ana', 'W'.repeat(40)]) {
    for (const invites of [true, false]) {
      const text = core.welcomeText(first, dates, invites);
      assert.ok(text.length < 320, `${text.length}`);
      assert.match(text, /Reply STOP to opt out, HELP for help\./);
      assert.match(text, /Tue Jan 19, Fri Jan 22, Tue Jan 26 and 13 more\./);
      assert.equal(text.includes('Calendar invites are on the way.'), invites);
    }
  }
  assert.equal(core.welcomeText('Ana', dates.slice(0, 2), false),
    "Hi Ana, it's Intentional Data Collective. Your dates are held: Tue Jan 19, Fri Jan 22. 5 days before each visit, we'll text you what's on the schedule that day. Reply STOP to opt out, HELP for help.");
});

test('seed visits', () => {
  const v = core.seedVisits();
  assert.deepEqual([v[0].date, v[0].type, v[0].start_time, v[0].end_time], ['2027-01-19', 'tuesday_visit', '09:30', '11:30']);
  assert.deepEqual([v[15].date, v[15].type, v[15].start_time, v[15].end_time], ['2027-03-12', 'friday_followup', '16:00', '17:30']);
});

test('date and time text in the shapes a Sheet can show', () => {
  assert.equal(core.parseDateText('1/19/2027'), '2027-01-19');
  assert.equal(core.parseDateText('2027-02-30'), '');
  for (const [input, want] of [['9:30', '09:30'], ['9:30:00 AM', '09:30'], ['4 PM', '16:00'], ['12:00 AM', '00:00'], ['17:30:00', '17:30'], ['noon', ''], ['25:00', ''], ['9', '']]) {
    assert.equal(core.parseTimeText(input), want, input);
  }
});

test('problem messages lose emails, numbers and quoted values', () => {
  const s = core.scrubMessage('bad "Maria" for a.b@example.com at +1 (512) 555-0142');
  assert.ok(!/Maria|example|555/.test(s), s);
});

test('people who pick several topics get them in turns, by priority inside each', () => {
  const b = (id, priority, ...topics) => ({ key: core.billKey(id), id, topics, priority, url: 'https://capitol.texas.gov/x.htm', approved: true, hold: false });
  const bills = [b('HB 1', 1, 'data-centers'), b('HB 2', 2, 'data-centers'), b('HB 3', 3, 'data-centers'), b('HB 4', 40, 'surveillance'), b('HB 5', 41, 'surveillance'), b('HB 6', 50, 'health-care')];
  const order = (topics) => {
    const had = {}, out = [];
    for (let next; (next = core.chooseText(topics, bills, {}, had, '')); ) {
      had[next.key] = Object.fromEntries(core.TEXT_KINDS.map((k) => [k, true]));
      out.push(next.billId);
    }
    return out;
  };
  assert.deepEqual(order(['data-centers', 'surveillance', 'health-care']), ['HB 1', 'HB 4', 'HB 6', 'HB 2', 'HB 5', 'HB 3']);
  assert.deepEqual(order(['data-centers']), ['HB 1', 'HB 2', 'HB 3']);
  assert.deepEqual(order(['surveillance', 'jobs']), ['HB 4', 'HB 5']);
  assert.deepEqual(order(['jobs']), []);
});
