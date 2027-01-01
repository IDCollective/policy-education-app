// The review window's own functions: nothing is approved or saved that the owner did not see.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakes, loadBackend, tab, setCell } from './fakes.mjs';
import { sampleBills } from './dev-server.mjs';
function start() {
  const fakes = createFakes(); const app = loadBackend(fakes); app.setup(); app.addBills_(sampleBills());
  const card = (id = 'HB9001') => JSON.parse(app.reviewLoad()).bills.find((b) => b.key === id);
  return { fakes, app, card };
}
const row = (fakes, kind = 'bill_plain') => tab(fakes, 'BillTexts').find((r) => r.bill_id === 'HB 9001' && r.kind === kind);

test('approve needs the words that were on the screen, and no broken day', () => {
  const { fakes, app, card } = start();
  const c = card();
  assert.ok(JSON.parse(app.reviewApprove('HB9001', 'old')).problem);
  assert.equal(JSON.parse(app.reviewApprove('HB9001', c.stamp)).card.approved, true);
  assert.equal(row(fakes).approval, 'approved');
  assert.equal(JSON.parse(app.reviewTakeBack('HB9001', card().stamp)).card.approved, false);
  assert.ok(tab(fakes, 'BillTexts').every((r) => r.approval === 'needs review' && !r.approved_at));
  setCell(fakes, 'BillTexts', { bill_id: 'HB 9001', kind: 'speak_up' }, 'body', 'No links here');
  const broken = card();
  assert.ok(broken.wrong.length && JSON.parse(app.reviewApprove('HB9001', broken.stamp)).problem);
  assert.ok(JSON.parse(app.reviewApprove('HB1', 'x')).problem);
});

test('a save keeps the opening and the links, and refuses what a text cannot carry', () => {
  const { fakes, app, card } = start();
  const save = (fields, part = 'bill_plain') => { const d = card().days[0]; return JSON.parse(app.reviewSave('HB9001', part, JSON.stringify({ middle: d.middle, headline: d.headline, lesson: d.lesson, plain: d.plain, ...fields }), card().stamp)); };
  const was = row(fakes);
  for (const bad of [{ middle: '' }, { middle: 'a \u2014 b' }, { middle: 'hi \u{1F600}' }, { middle: 'x'.repeat(640) }, { headline: '' }, { lesson: ' ' }, { plain: '' }]) assert.ok(save(bad).problem, JSON.stringify(bad));
  assert.ok(save({}, 'nope').problem);
  assert.deepEqual(row(fakes), was);
  assert.ok(save({ middle: '=HYPERLINK("x")', lesson: '- a\n- b' }).card);
  const now = row(fakes);
  assert.ok(now.body.startsWith('Intentional Data Collective: HB 9001, day 1 of 5. =HYPERLINK') && now.body.includes(' More: https://'));
  assert.equal(card().days[0].lesson, '- a\n- b');
  assert.equal(now.bill_words, was.bill_words);
});

test('her own fix on an approved bill stays approved and live, and newer bill words never wipe it', () => {
  const { fakes, app, card } = start();
  app.reviewApprove('HB9001', card().stamp);
  JSON.parse(app.doGet({ parameter: { action: 'bills' } }).getContent());
  app.reviewSave('HB9001', 'bill', JSON.stringify({ title: 'My title', summary: 'Mine.', affects: 'Us.' }), card().stamp);
  assert.equal(JSON.parse(app.doGet({ parameter: { action: 'bills' } }).getContent()).bills[0].title, 'My title');
  const message = app.addBills_(sampleBills().map((b) => ({ ...b, text_version: '2', title_plain: 'Newer' })));
  assert.match(message, /you changed the wording yourself: HB 9001\./);
  assert.equal(tab(fakes, 'Bills')[0].title_plain, 'My title');
  assert.equal(tab(fakes, 'Bills')[1].title_plain, 'Newer');
});

test('she can trade her own wording for the newest, and sees what changed', () => {
  const { fakes, app, card } = start();
  app.reviewSave('HB9001', 'bill', JSON.stringify({ title: 'My title', summary: 'Mine.', affects: 'Us.' }), card().stamp);
  app.reviewApprove('HB9001', card().stamp);
  assert.ok(JSON.parse(app.reviewUseNewest('HB9001', card().stamp)).problem);
  app.BILL_SEED = sampleBills().map((b) => ({ ...b, text_version: '2', title_plain: 'Newer', changes: [{ day: 'title', field: 'title_plain', was: 'a', now: 'b', bill: 'c' }] }));
  app.addBills_(app.BILL_SEED);
  assert.deepEqual([card().title, card().newer, card().changes.length, card().approved], ['My title', true, 0, true]);
  assert.deepEqual([card('SB9003').title, card('SB9003').newer, card('SB9003').changes.length], ['Newer', false, 1]);
  const now = JSON.parse(app.reviewUseNewest('HB9001', card().stamp)).card;
  assert.deepEqual([now.title, now.newer, now.changes.length, now.approved], ['Newer', false, 1, false]);
  assert.ok(tab(fakes, 'BillTexts').filter((r) => r.bill_id === 'HB 9001').every((r) => r.approval === 'needs review' && !r.note));
});

test('a suggestion is saved for Claude, can be taken back, and the answer comes with the new wording', () => {
  const { fakes, app, card } = start();
  const send = (...a) => JSON.parse(app.reviewSuggest(...a));
  fakes.ss.sheets.splice(fakes.ss.sheets.findIndex((s) => s.name === 'Suggestions'), 1);
  assert.deepEqual(card().suggestions, []);
  assert.ok(send('HB9001', 2, '', '  ').problem && send('HB9001', 2, '', 'x'.repeat(2001)).problem && send('HB1', 2, '', 'hi').problem);
  const first = send('HB9001', 2, ' the  words ', '=IMPORTXML("x")').suggestions;
  assert.deepEqual([first.length, first[0].part, first[0].about, first[0].answered], [1, 'Tuesday', 'the words', false]);
  assert.equal(tab(fakes, 'Suggestions')[0].suggestion.replace(/^'/, ''), '=IMPORTXML("x")');
  const both = send('HB9001', 99, '', 'Second').suggestions;
  assert.deepEqual([both.length, both[1].part, card().suggestions.length, card('SB9003').suggestions.length], [2, 'The bill', 2, 0]);
  assert.equal(JSON.parse(app.reviewUnsuggest('HB9001', both[1].id)).suggestions.length, 1);
  app.reviewApprove('HB9001', card().stamp);
  const newest = sampleBills();
  Object.assign(newest[0], { text_version: '2', title_plain: 'Newer', replies: { [both[0].id]: 'Done.', gone: 'x' } });
  fakes.newestBills = newest;
  app.menuAddBills();
  assert.match(fakes.alerts.at(-1), /with a new answer: 1/);
  const now = card();
  assert.deepEqual([now.title, now.approved, now.suggestions[0].answered, now.suggestions[0].reply], ['Newer', false, true, 'Done.']);
  // An answered one stays, and the same answer is not written twice.
  assert.equal(JSON.parse(app.reviewUnsuggest('HB9001', both[0].id)).suggestions.length, 1);
  app.menuAddBills();
  assert.doesNotMatch(fakes.alerts.at(-1), /new answer/);
});
