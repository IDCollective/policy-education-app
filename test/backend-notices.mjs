// Reading the Legislature's real hearing notices (saved from 2025 in test/notices) and keeping the Hearings tab right.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFakes, loadBackend, tab, setCell, formatDate } from './fakes.mjs';
import { sampleBills } from './dev-server.mjs';

const read = (name) => new TextDecoder('windows-1252').decode(readFileSync(new URL('./notices/' + name, import.meta.url)));
const BASE = 'https://capitol.texas.gov/tlodocs/89R/schedules/html/';
const HOUSE = 'https://capitol.texas.gov/Committees/MeetingsUpcoming.aspx?Chamber=H';
const NOTICE = BASE + 'C4502025042308001.HTM';
const PAGE = (...names) => names.map((n) => `<a href="/tlodocs/89R/schedules/html/${n}">notice</a>`).join('');
// Friday April 18, 2025, 10:30 in Austin. The hearing is Wednesday April 23 at 8:00.
const FRIDAY = '2025-04-18T15:30:00Z';
const app0 = loadBackend(createFakes({ now: FRIDAY }));
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

function start({ now = FRIDAY, pages = { [HOUSE]: PAGE('C4502025042308001.HTM'), [NOTICE]: read('C4502025042308001.HTM') }, bill = 'HB 842', topics = ['data-centers'] } = {}) {
  const fakes = createFakes({ now });
  const app = loadBackend(fakes);
  app.setup();
  fakes.properties.set('TWILIO_SID', 'AC1').set('TWILIO_TOKEN', 'tok').set('TWILIO_FROM', '+15125550100');
  const n = bill.split(' ')[1];
  app.addBills_(JSON.parse(JSON.stringify(sampleBills().slice(0, 1)).replaceAll('HB 9001', bill).replaceAll('HB-9001', 'HB-' + n)));
  for (const name of ['Bills', 'BillTexts']) tab(fakes, name).forEach((r) => setCell(fakes, name, name === 'Bills' ? { bill_id: r.bill_id } : { bill_id: r.bill_id, kind: r.kind }, 'approval', 'approved'));
  fakes.pages = Object.assign(fakes.pages, pages);
  const answer = JSON.parse(app.doPost({ postData: { contents: JSON.stringify({
    action: 'signup', requestId: 'notice-request-1', firstName: 'Maria', lastInitial: 'g', phone: '512-555-0199', email: '', topics,
    consent: true, consentVersion: '2026-12-31', source: '', pageUrl: '', website: ''
  }) } }).getContent());
  assert.equal(answer.ok, true);
  setCell(fakes, 'Settings', { key: 'texts_live' }, 'value', 'yes');
  return { fakes, app };
}
const texts = (fakes) => fakes.fetches.map((f) => f.options.payload.Body).filter((b) => /hearing/.test(b));
// Runs every hour until that many more checks of the notices have come round, at 9 and 16 in Austin.
const later = (fakes, app, checks = 1) => {
  for (let done = 0; done < checks;) {
    fakes.clock.at += 3600000;
    app.hourlyTick();
    if (['09', '16'].includes(formatDate(new Date(fakes.clock.at), 'America/Chicago', 'HH'))) done++;
  }
};

test('real notices are read right', () => {
  const h = app0.parseNotice(read('C4502025042308001.HTM'), NOTICE);
  same([h.chamber, h.committee, h.date, h.time, h.place, h.later, h.invited, h.video, h.cancelled], ['House', 'State Affairs', '2025-04-23', '08:00', 'JHR 140', false, false, false, false]);
  assert.equal(h.billIds.length, 18);
  assert.ok(h.billIds.includes('HB 842'));
  assert.equal(h.commentUrl, 'https://comments.house.texas.gov/home?c=c450');
  const senate = app0.parseNotice(read('C5702025050109001.HTM'), 'x');
  same([senate.chamber, senate.committee, senate.date, senate.time, senate.place, senate.commentUrl], ['Senate', 'State Affairs', '2025-05-01', '09:00', 'Senate Chamber', '']);
  assert.equal(app0.parseNotice(read('C0202025031814001.HTM'), 'x').later, true);
  assert.equal(app0.parseNotice(read('C4902025022511001.HTM'), 'x').invited, true);
});

test('hearings that let the public testify by video are spotted, with the sign-up address', () => {
  for (const [name, chamber] of [['C6602025072909001.HTM', 'Senate'], ['C0552025072414001.HTM', 'House']]) {
    const h = app0.parseNotice(read(name), 'x');
    assert.equal(h.chamber, chamber);
    assert.equal(h.video, true);
    assert.match(h.videoUrl, /^https:\/\/zoom\.us\/meeting\/register\/[\w-]+$/);
  }
});

test('meetings with no public testimony are skipped, and a cancelled hearing is known', () => {
  assert.equal(app0.parseNotice(read('C4502025050111001.HTM'), 'x'), null);
  assert.equal(app0.parseNotice(read('C4502025052320001.HTM'), 'x'), null);
  const cancelled = read('C4502025052320001.HTM').replace('FORMAL MEETING', 'PUBLIC HEARING');
  assert.equal(app0.parseNotice(cancelled, 'x').cancelled, true);
});

test('an upcoming page gives its notices, an empty one gives none, a strange one is trouble', () => {
  same(app0.noticeLinks(PAGE('C4502025042308001.HTM', 'C4502025042308001.HTM')), [NOTICE]);
  same(app0.noticeLinks(read('upcoming-empty.html')), []);
  assert.equal(app0.noticeLinks('<html>We are down</html>'), null);
});

test('a posted hearing is added, approved, shown and texted in one run, and never twice', () => {
  const { fakes, app } = start();
  app.hourlyTick();
  const rows = tab(fakes, 'Hearings');
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].bill_id, rows[0].approval, rows[0].state, rows[0].added_by, rows[0].notice_url], ['HB 842', 'approved', 'on', 'auto', NOTICE]);
  assert.equal(texts(fakes).length, 1);
  assert.match(texts(fakes)[0], /HB 842 has a Texas House hearing Wed Apr 23 at 8:00 AM, room JHR 140\. You can comment from home or speak in person\./);
  const shown = JSON.parse(app.doGet({ parameter: { action: 'bills' } }).getContent()).hearings;
  assert.deepEqual([shown.length, shown[0].noticeUrl, shown[0].commentUrl], [1, NOTICE, 'https://comments.house.texas.gov/home?c=c450']);
  later(fakes, app, 9);
  assert.equal(tab(fakes, 'Hearings').length, 1);
  assert.equal(texts(fakes).length, 1);
  assert.ok(fakes.reads.length && fakes.reads.every((r) => !r.locked));
  assert.equal(tab(fakes, 'Problems').length, 0);
});

test('bills that are not ours, and past notices, are left alone', () => {
  const other = start({ bill: 'HB 9001' });
  other.app.hourlyTick();
  assert.equal(tab(other.fakes, 'Hearings').length, 0);
  const past = start({ now: '2025-04-24T15:30:00Z' });
  past.app.hourlyTick();
  assert.equal(tab(past.fakes, 'Hearings').length, 0);
  assert.ok(!past.fakes.reads.some((r) => r.url === NOTICE));
});

test('a cancelled hearing leaves the app, and only people who were told get a second text', () => {
  const { fakes, app } = start();
  app.hourlyTick();
  fakes.pages[NOTICE] = read('C4502025042308001.HTM').replace('<p class=MsoNormal>', '<p>** HEARING CANCELED **</p><p class=MsoNormal>');
  later(fakes, app, 5);
  assert.equal(tab(fakes, 'Hearings')[0].state, 'off');
  assert.equal(texts(fakes).length, 2);
  assert.equal(texts(fakes)[1], "Intentional Data Collective: The Texas House hearing on HB 842 set for Wed Apr 23 at 8:00 AM is off the schedule. If it gets a new date, we'll text you. Reply STOP to opt out.");
  assert.equal(JSON.parse(app.doGet({ parameter: { action: 'bills' } }).getContent()).hearings.length, 0);
  const never = start();
  never.fakes.pages[NOTICE] = fakes.pages[NOTICE];
  never.app.hourlyTick();
  assert.equal(texts(never.fakes).length, 0);
});

test('a new time gets a new text', () => {
  const { fakes, app } = start();
  app.hourlyTick();
  fakes.pages[NOTICE] = read('C4502025042308001.HTM').replace('8:00 AM', '1:30 PM');
  later(fakes, app, 3);
  assert.equal(tab(fakes, 'Hearings').length, 1);
  assert.match(texts(fakes).at(-1), /Wed Apr 23 at 1:30 PM/);
  assert.equal(texts(fakes).length, 2);
});

test('a site that is down, blank or changed never looks like a cancellation', () => {
  const { fakes, app } = start();
  app.hourlyTick();
  for (const page of [0, 500, 'No meetings have been scheduled.', '<html>new design</html>']) {
    fakes.pages[HOUSE] = page;
    later(fakes, app, 1);
  }
  assert.equal(tab(fakes, 'Hearings')[0].state, 'on');
  fakes.pages[HOUSE] = 0;
  fakes.pages[NOTICE] = 0;
  later(fakes, app, 4);
  assert.equal(tab(fakes, 'Hearings')[0].state, 'on');
  assert.equal(texts(fakes).length, 1);
  assert.ok(tab(fakes, 'Problems').some((p) => p.where === 'hearings check'));
});

test('a bill dropped from the agenda is off only after two looks', () => {
  const { fakes, app } = start();
  app.hourlyTick();
  fakes.pages[NOTICE] = read('C4502025042308001.HTM').replace(/HB00842/g, 'HB00843').replace(/HB 842/g, 'HB 843');
  later(fakes, app, 1);
  assert.equal(tab(fakes, 'Hearings')[0].state, 'on');
  later(fakes, app, 1);
  assert.equal(tab(fakes, 'Hearings')[0].state, 'off');
  // Read at 9, and texts start at 10.
  fakes.clock.at += 3600000;
  app.hourlyTick();
  assert.match(texts(fakes).at(-1), /off the schedule/);
});

test('the owner can hold one hearing back, or type one in, and the reader respects it', () => {
  const { fakes, app } = start();
  setCell(fakes, 'Settings', { key: 'texts_live' }, 'value', 'no');
  app.hourlyTick();
  setCell(fakes, 'Hearings', { bill_id: 'HB 842' }, 'approval', 'hold');
  setCell(fakes, 'Settings', { key: 'texts_live' }, 'value', 'yes');
  later(fakes, app, 3);
  assert.deepEqual([tab(fakes, 'Hearings')[0].approval, texts(fakes).length], ['hold', 0]);
});

test('video hearings say so in the text', () => {
  const words = app0.hearingAlertText({ chamber: 'Senate', date: '2027-02-09', time: '08:00', place: 'E1.036', video: true, later: false }, ['SB 1'], '');
  assert.match(words, /The public can sign up to speak by video\./);
});

test('a posted notice that names only a matching bill is added and texted', () => {
  const { fakes, app } = start({ bill: 'HB 9001' });
  setCell(fakes, 'Bills', { bill_id: 'HB 9001' }, 'matches', 'SB 12, HB 842');
  app.hourlyTick();
  assert.equal(tab(fakes, 'Hearings')[0].bill_id, 'HB 842');
  assert.equal(texts(fakes).length, 1);
  assert.match(texts(fakes)[0], /: HB 842 \(matches HB 9001\) has a Texas House hearing/);
});

test('notices are read at 9 and 16 Austin time only, and a failed check is tried twice more', () => {
  const { fakes, app } = start();
  const lists = () => fakes.reads.filter((r) => r.url === HOUSE).length;
  app.hourlyTick();
  assert.equal(lists(), 1);
  const hours = [];
  for (let h = 0; h < 48; h++) {
    const before = lists();
    fakes.clock.at += 3600000;
    app.hourlyTick();
    if (lists() > before) hours.push(formatDate(new Date(fakes.clock.at), 'America/Chicago', 'HH'));
  }
  assert.deepEqual(hours, ['16', '09', '16', '09']);
  fakes.pages[HOUSE] = 'We are down';
  const before = lists();
  for (let h = 0; h < 14; h++) { fakes.clock.at += 3600000; app.hourlyTick(); }
  assert.equal(lists() - before, 3);
});
