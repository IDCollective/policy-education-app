// The window for reading, fixing and approving bills. The functions without a trailing underscore are the ones the window calls.

var EDITED_NOTE = 'You changed the wording';

function menuReview() {
  var page = HtmlService.createHtmlOutput(REVIEW_PAGE).setWidth(1180).setHeight(760);
  SpreadsheetApp.getUi().showModelessDialog(page, 'Review the bills');
}

// Everything goes to the window as text, because a date or a blank can get lost on the way.
function reviewLoad() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var loaded = loadReview_(ss), newest = Object.create(null), suggestions = readSuggestions_(ss);
  newestBills_().list.forEach(function (x) { newest[billKey(x.bill_id)] = x; });
  return JSON.stringify({
    topics: TOPICS.map(function (t) { return { id: t.id, label: t.label }; }),
    perTopic: BILLS_PER_TOPIC, textLimit: LESSON_LIMIT, limits: LESSON_LIMITS,
    bills: loaded.bills.list.slice().sort(byPriority).map(function (b) { return Object.assign(reviewCard_(reviewBill_(ss, b.key, loaded), newest[b.key] || null), { suggestions: suggestions[b.key] || [] }); })
  });
}

// Changes whenever any of the words do, so an approval only counts for what was on the screen.
function wordStamp_(words) {
  var a = 5381, b = 52711;
  for (var i = 0; i < words.length; i++) {
    var c = words.charCodeAt(i);
    a = (Math.imul(a, 33) ^ c) >>> 0;
    b = (Math.imul(b, 31) + c) >>> 0;
  }
  return words.length + '-' + a.toString(36) + '-' + b.toString(36);
}

// A text is a fixed opening, the words in the middle, and the two links. Only the middle is open to change.
function splitText_(t, bill, siteUrl) {
  var start = lessonStart(bill.id, t.kind);
  var at = t.body.lastIndexOf(' More: ' + lessonLink(siteUrl, bill.id, t.kind));
  if (t.body.indexOf(start) !== 0 || at < start.length) return { start: '', middle: t.body, end: '' };
  return { start: start, middle: t.body.slice(start.length, at), end: t.body.slice(at) };
}

// With the newest words in hand, the card also says what changed. Without them, the window keeps what it already had.
function reviewCard_(shown, seed) {
  var b = shown.bill;
  var card = {
    key: b.key, id: billIdText(b.id), topics: b.topics, title: b.title, summary: b.summary, affects: b.affects, author: b.author, status: b.status,
    url: b.url, historyUrl: b.historyUrl, matches: b.matches, approved: b.approved && !b.hold, hold: b.hold, wrong: shown.wrong, stamp: wordStamp_(shown.words),
    days: TEXT_KINDS.map(function (kind) {
      var t = shown.texts.map[b.key + '|' + kind];
      if (!t) return null;
      var parts = splitText_(t, b, shown.siteUrl);
      return {
        kind: kind, start: parts.start, middle: parts.middle, end: parts.end, headline: t.headline, lesson: t.lesson,
        words: t.words, where: t.wordsWhere, plain: t.plain, source: t.sourceUrl
      };
    })
  };
  if (seed === undefined) return card;
  // Newer words are waiting, and hers were left alone because she changed them.
  card.newer = Boolean(seed && newerVersion(seed.text_version, b.version));
  card.changes = seed && seed.text_version === b.version && seed.changes || [];
  return card;
}

// Gives up her own wording on one bill and takes the newest, which then needs her review.
function reviewUseNewest(key, stamp) {
  var seed = newestBills_().list.filter(function (x) { return billKey(x.bill_id) === key; })[0] || null;
  return changeBill_(key, stamp, function (shown) {
    if (!seed || !newerVersion(seed.text_version, shown.bill.version)) return 'There is no newer wording for this bill.';
    shown.bill.rows.forEach(function (r) { writeCells_(shown.bills.table, r.row, [{ note: '' }]); });
    TEXT_KINDS.forEach(function (kind) {
      var t = shown.texts.map[key + '|' + kind];
      if (t) t.rows.forEach(function (r) { writeCells_(shown.texts.table, r.row, [{ note: '' }]); });
    });
    addBills_([seed]);
    return '';
  }, seed);
}

// Runs one change with the lock held, and sends back the bill as it now stands.
function changeBill_(key, stamp, change, seed) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var answer = withLock_(function () {
    var shown = reviewBill_(ss, key);
    if (!shown.bill) return { problem: shown.wrong[0] };
    if (wordStamp_(shown.words) !== stamp) return { problem: 'The words changed in the Sheet after you opened this bill. Here is the newest copy.', card: reviewCard_(shown) };
    var problem = change(shown, ss);
    if (problem) return { problem: problem };
    SpreadsheetApp.flush();
    return { card: reviewCard_(reviewBill_(ss, key), seed) };
  });
  return JSON.stringify(answer && answer.ok === false ? { problem: 'The Sheet is busy. Try again in a minute.' } : answer);
}

function reviewApprove(key, stamp) {
  return changeBill_(key, stamp, function (shown) {
    if (shown.wrong.length) return 'This bill cannot be approved yet. ' + shown.wrong.join(' ');
    markBill_(shown, { approval: 'approved', approved_at: new Date() });
  });
}

function reviewTakeBack(key, stamp) {
  return changeBill_(key, stamp, function (shown) { markBill_(shown, { approval: 'needs review', approved_at: '' }); });
}

// Word processors and phones add characters that make a text cost more.
function plainMarks_(v) {
  return String(v === undefined || v === null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, '').trim();
}

// part is "bill" or one of the five days. Her own change keeps an approved bill approved, because she has just read the words.
function reviewSave(key, part, fields, stamp) {
  fields = JSON.parse(fields);
  return changeBill_(key, stamp, function (shown) {
    if (shown.bill.rows.length > 1) return 'It has more than one row on Bills, so nothing was saved.';
    if (part === 'bill') {
      var row = { title_plain: oneLine_(fields.title), summary_plain: oneLine_(fields.summary), who_it_affects_plain: oneLine_(fields.affects), note: EDITED_NOTE };
      if (!row.title_plain || !row.summary_plain) return 'The title and the summary cannot be blank.';
      if (row.title_plain.length > 120) return 'The title is ' + row.title_plain.length + ' characters. Keep it to 120 or fewer.';
      if (hasEmDash(row.title_plain + row.summary_plain + row.who_it_affects_plain)) return 'There is a long dash in there. Use a comma or a period.';
      writeCells_(shown.bills.table, shown.bill.rows[0].row, [row]);
      forgetBills_();
      return '';
    }
    var t = shown.texts.map[key + '|' + part];
    if (TEXT_KINDS.indexOf(part) === -1 || !t) return 'That day is not in the Sheet.';
    if (t.count > 1) return 'That day has more than one row on BillTexts, so nothing was saved.';
    var parts = splitText_(t, shown.bill, shown.siteUrl);
    var next = Object.assign({}, t, {
      body: parts.start + oneLine_(fields.middle) + parts.end, headline: oneLine_(fields.headline), lesson: plainMarks_(fields.lesson),
      plain: t.words ? oneLine_(fields.plain) : t.plain
    });
    if (!oneLine_(fields.middle)) return 'The text cannot be blank.';
    if (/\u2014/.test(next.body)) return 'There is a long dash in the text. Use a comma or a period.';
    if (next.body.length > LESSON_LIMIT) return 'The text is ' + (next.body.length - LESSON_LIMIT) + ' characters too long.';
    var problem = textProblem(next, shown.bill.url, shown.bill.id, shown.siteUrl) || lessonProblem(next);
    if (problem) return 'Not saved: ' + problem.replace(/^it /, 'the text ') + '.';
    writeCells_(shown.texts.table, t.rows[0].row, [{ body: next.body, lesson_headline: next.headline, lesson_body: next.lesson, plain_words: next.plain, note: EDITED_NOTE }]);
    forgetBills_();
    return '';
  });
}

function oneLine_(v) {
  return plainMarks_(v).replace(/\s+/g, ' ');
}

// ---------- suggestions to Claude ----------

var SUGGESTION_LIMIT = 2000;
var SUGGESTION_PARTS = ['The bill', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'What changed'];

// Made the first time it is needed, so there is no setup step for it.
function suggestionsTable_(ss) {
  if (!ss.getSheetByName('Suggestions')) setupTab_(ss, TABS.filter(function (t) { return t.name === 'Suggestions'; })[0]);
  return readTable_(ss, 'Suggestions', ['suggestion_id', 'bill_id', 'part', 'about_words', 'suggestion', 'at', 'status', 'reply']);
}

// By bill, oldest first.
function readSuggestions_(ss) {
  var out = Object.create(null);
  if (!ss.getSheetByName('Suggestions')) return out;
  var t = suggestionsTable_(ss);
  t.rows.forEach(function (r) {
    var key = billKey(t.get(r, 'bill_id'));
    if (!key) return;
    (out[key] = out[key] || []).push({
      id: cellText_(t, r, 'suggestion_id'), part: cellText_(t, r, 'part'), about: cellText_(t, r, 'about_words'), text: cellText_(t, r, 'suggestion'),
      answered: cellText_(t, r, 'status').toLowerCase() === 'answered', reply: cellText_(t, r, 'reply')
    });
  });
  return out;
}

function reviewSuggest(key, part, about, text) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var words = plainMarks_(text);
  if (!words) return JSON.stringify({ problem: 'Write your suggestion first.' });
  if (words.length > SUGGESTION_LIMIT) return JSON.stringify({ problem: 'That is ' + (words.length - SUGGESTION_LIMIT) + ' characters too long.' });
  return suggestionAnswer_(ss, key, withLock_(function () {
    var bill = readBills_(ss).byKey[key];
    if (!bill) return { problem: 'There is no row for this bill on the Bills tab.' };
    appendRows_(suggestionsTable_(ss), [{
      suggestion_id: Utilities.getUuid(), bill_id: billIdText(bill.id), part: SUGGESTION_PARTS[part] || SUGGESTION_PARTS[0],
      about_words: oneLine_(about).slice(0, 500), suggestion: words, at: new Date(), status: 'open', reply: ''
    }]);
    return {};
  }));
}

// Only one that has not been answered yet can be taken back.
function reviewUnsuggest(key, id) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return suggestionAnswer_(ss, key, withLock_(function () {
    var t = suggestionsTable_(ss);
    deleteRows_(t, t.rows.filter(function (r) { return cellText_(t, r, 'suggestion_id') === id && cellText_(t, r, 'status').toLowerCase() === 'open'; }));
    return {};
  }));
}

function suggestionAnswer_(ss, key, answer) {
  if (answer && answer.ok === false) answer = { problem: 'The Sheet is busy. Try again in a minute.' };
  if (!answer.problem) answer.suggestions = readSuggestions_(ss)[key] || [];
  return JSON.stringify(answer);
}

// Answers travel with the bills: "replies" on a bill holds what was done, by suggestion id. Call with the lock held.
function saveReplies_(ss, seed) {
  var replies = Object.create(null), count = 0;
  seed.forEach(function (bill) { Object.keys(bill.replies || {}).forEach(function (id) { replies[id] = String(bill.replies[id]); }); });
  if (!Object.keys(replies).length || !ss.getSheetByName('Suggestions')) return 0;
  var t = suggestionsTable_(ss);
  t.rows.forEach(function (r) {
    var reply = replies[cellText_(t, r, 'suggestion_id')];
    if (!reply || cellText_(t, r, 'status').toLowerCase() === 'answered') return;
    writeCells_(t, r.row, [{ status: 'answered', reply: reply }]);
    count++;
  });
  return count;
}
