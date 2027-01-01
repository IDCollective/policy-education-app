// Pure logic and constants. No Google services here, so Node can test it directly.

var TIME_ZONE = 'America/Chicago';
var CALENDAR_NAME = 'Capitol visits';
var ORG_NAME = 'Intentional Data Collective';

// Must match site/config.js word for word (a test checks).
var CONSENT_VERSION = '2026-12-31';
var CONSENT_TEXT = 'Yes, Intentional Data Collective can text me about AI policy, including bills in my topics, hearings and ways I can take part. Up to 30 texts a month. Msg and data rates may apply. Reply STOP to opt out, HELP for help.';

var TOPICS = [
  { id: 'data-centers', label: 'Data centers', tracker: 'Data centers' },
  { id: 'surveillance', label: 'Surveillance and plate readers', tracker: 'Surveillance, license plate readers and automated enforcement' },
  { id: 'education', label: 'Education', tracker: 'Education' },
  { id: 'pricing', label: 'Pricing and rent', tracker: 'Algorithmic pricing and rent' },
  { id: 'elections', label: 'Elections and deepfakes', tracker: 'Elections, synthetic media and provenance' },
  { id: 'health-care', label: 'Health care', tracker: 'Health care' },
  { id: 'jobs', label: 'Jobs', tracker: 'Employment and workforce' },
  { id: 'kids-online', label: 'Kids online', tracker: 'Online safety and minors' },
  { id: 'state-ai', label: 'How the state uses AI', tracker: 'State agency AI governance and oversight' },
  { id: 'labels', label: "Knowing when it's AI", tracker: 'Consumer disclosure, labeling and AI vendor contracts' },
  { id: 'high-risk', label: 'High-risk AI', tracker: 'AI safety, high-risk systems and incident reporting' },
  { id: 'driverless', label: 'Driverless cars', tracker: 'Autonomous vehicles' },
  { id: 'insurance', label: 'Insurance', tracker: 'Insurance and financial services' },
  { id: 'checking-ai', label: 'Checking AI', tracker: 'Evaluation, audit and accountability (any topic)' }
];

var SPEAK_MODES = ['hearing', 'office', 'either'];
var SEAT_STATES = ['held', 'matched', 'confirmed'];
var MAX_BODY_BYTES = 20 * 1024;
var MAX_TOPICS = 3;
// How many bills a person follows in each topic.
var BILLS_PER_TOPIC = 3;
var TEXT_LIMIT = 320;
// A lesson is taught in the text itself, so it gets more room than the welcome and hearing alerts.
var LESSON_LIMIT = 640;
// The characters an ordinary text message can carry. One character outside them more than doubles the cost.
var GSM_TEXT = /^[@\u00a3$\u00a5\u00e8\u00e9\u00f9\u00ec\u00f2\u00c7\n\u00d8\u00f8\r\u00c5\u00e5\u0394_\u03a6\u0393\u039b\u03a9\u03a0\u03a8\u03a3\u0398\u039e\u00c6\u00e6\u00df\u00c9 !"#\u00a4%&'()*+,\-./0-9:;<=>?\u00a1A-Z\u00c4\u00d6\u00d1\u00dc\u00a7\u00bfa-z\u00e4\u00f6\u00f1\u00fc\u00e0^{}\\\[~\]|\u20ac]*$/;
var RATE_LIMIT = 60;
var RATE_WINDOW_SECONDS = 600;
var REQUEST_MEMORY_SECONDS = 600;
var TEST_PHONE = '+15125550142';
var DEFAULT_SITE_URL = 'https://aipolicy.intentionaldatacollective.org';

// A bill goes out as five days of texts and lessons, in this order.
var TEXT_KINDS = ['bill_plain', 'who_it_affects', 'who_wrote', 'what_to_ask', 'speak_up'];
// The consent promises no more than this to a number in a calendar month.
var MONTH_LIMIT = 30;
// Education stops here each month, so there is always room for hearing alerts and invitations.
var EDUCATION_LIMIT = 20;
// What goes in the Sends kind column for the text that says they finished their bills.
var FINISHED = 'finished';
// What people can tell us they did. The ids match the app.
var ACTIONS = { contacted: 'Called or wrote a lawmaker', commented: 'Commented online', spoke: 'Spoke at a hearing', attended: 'Went to or watched a hearing', shared: 'Talked about it with someone', other: 'Something else' };
var NOTE_LIMIT = 500;
// What someone can report. The ids match the app.
var REPORT_KINDS = { wrong: 'Something is wrong', old: 'Something changed or is out of date', unclear: 'Something is confusing or unfair', other: 'Something else' };
var REPORT_LIMIT = 1500;
// Google limits how many emails go out in a day, and sign-up emails need room too.
var REPORT_EMAILS_A_DAY = 25;
var LESSON_LIMITS = { headline: 120, lesson: 3000, words: 1200, wordsWhere: 200, plain: 600 };
// Hearing alerts go any day, from 10:00 until 19:59.
var ALERT_UNTIL_HOUR = 20;
// Escaped to plain ASCII, so this many characters is safely under the cache's 100 KB per entry.
var CACHE_PIECE = 90000;
var BODY_PREFIX = ORG_NAME + ': ';
var SEND_DAYS = [1, 2, 3, 4, 5];
// Texts go from 10:00 until 13:59, so a run that is cut short can finish the next hour.
var SEND_FROM_HOUR = 10;
var SEND_UNTIL_HOUR = 14;
// Apps Script stops a run at 6 minutes, so stop on our own terms first.
var SEND_BUDGET_MS = 270000;
// Reading notices comes out of the same time, so it stops early and leaves room to send.
var READ_BUDGET_MS = 90000;
var MAX_FAILURES_IN_A_ROW = 3;
var WELCOME_GAP_DAYS = 31;
var BILLS_CACHE_SECONDS = 300;
// Twilio's code for a number that replied STOP.
var STOPPED_STATUS = 'error 21610';

// What a person can turn on or off. The labels match the app.
var TEXT_CHOICES = ['lessons', 'hearings', 'assemblies', 'capitol'];
var CHOICE_WORDS = { lessons: 'AI policy education', hearings: 'hearing alerts', assemblies: "It's Assembly! invites", capitol: 'Capitol meetups' };

var TABS = [
  { name: 'People', headers: ['person_id', 'first_name', 'last_initial', 'phone_e164', 'email', 'speak_mode', 'zip', 'topics', 'available_dates', 'source', 'created_at', 'status', 'visits_attended', 'last_active_at', 'texts', 'bills'] },
  { name: 'Consent', headers: ['person_id', 'phone_e164', 'consent_text_version', 'consent_text', 'consent_checked', 'page_url', 'created_at', 'opted_out_at'] },
  { name: 'Visits', headers: ['visit_id', 'date', 'type', 'start_time', 'end_time', 'meeting_point', 'topics', 'default_bill_id', 'default_legislator_id', 'meeting_list', 'seat_limit', 'status', 'transport_amount'] },
  { name: 'Roster', headers: ['visit_id', 'person_id', 'state', 'held_at', 'matched_at', 'replied_at', 'calendar_invite_id', 'wants_support_call', 'going_with'] },
  { name: 'TextLog', headers: ['text_id', 'direction', 'phone_e164', 'body', 'twilio_sid', 'status', 'at'] },
  { name: 'Settings', headers: ['key', 'value', 'what_it_does'] },
  { name: 'Problems', headers: ['at', 'where', 'person_id', 'what_happened', 'fixed'] },
  { name: 'Bills', headers: ['bill_id', 'topic', 'priority', 'title_plain', 'summary_plain', 'who_it_affects_plain', 'author_plain', 'status_plain', 'bill_url', 'history_url', 'text_version', 'approval', 'approved_at', 'note', 'matches'] },
  { name: 'BillTexts', headers: ['bill_id', 'kind', 'body', 'source_url', 'source_excerpt', 'lesson_headline', 'lesson_body', 'bill_words', 'bill_words_where', 'plain_words', 'approval', 'approved_at', 'note'] },
  { name: 'Hearings', headers: ['bill_id', 'chamber', 'committee', 'date', 'time', 'place', 'testimony', 'notice_url', 'comment_url', 'approval', 'approved_at', 'note', 'video', 'video_url', 'starts_later', 'state', 'added_by', 'missed'] },
  { name: 'Invites', headers: ['invite_id', 'kind', 'date', 'time', 'body', 'approval', 'approved_at', 'note'] },
  { name: 'Sends', headers: ['person_id', 'bill_id', 'kind', 'status', 'at'] },
  { name: 'Actions', headers: ['report_id', 'bill_id', 'action', 'note', 'at'] },
  { name: 'Reports', headers: ['report_id', 'about', 'kind', 'what_they_said', 'email', 'at', 'status', 'note'] },
  { name: 'Suggestions', headers: ['suggestion_id', 'bill_id', 'part', 'about_words', 'suggestion', 'at', 'status', 'reply'] }
];

// Columns kept as plain text so the Sheet cannot turn them into dates, numbers or formulas.
var TEXT_COLUMNS = ['person_id', 'first_name', 'last_initial', 'phone_e164', 'email', 'speak_mode', 'zip', 'topics',
  'available_dates', 'source', 'status', 'consent_text_version', 'consent_text', 'page_url', 'visit_id', 'date', 'type',
  'start_time', 'end_time', 'meeting_point', 'default_bill_id', 'default_legislator_id', 'meeting_list', 'state',
  'calendar_invite_id', 'going_with', 'text_id', 'direction', 'body', 'twilio_sid', 'key', 'value', 'where', 'what_happened',
  'bill_id', 'topic', 'title_plain', 'summary_plain', 'who_it_affects_plain', 'author_plain', 'status_plain', 'bill_url',
  'video', 'video_url', 'starts_later', 'added_by', 'history_url', 'text_version', 'approval', 'note', 'kind', 'source_url', 'source_excerpt', 'lesson_headline', 'lesson_body',
  'bill_words', 'bill_words_where', 'plain_words', 'chamber', 'committee', 'time', 'place', 'testimony', 'notice_url', 'comment_url', 'texts', 'bills', 'invite_id', 'report_id', 'action', 'about', 'what_they_said', 'suggestion_id', 'part', 'about_words', 'suggestion', 'reply'];

var SETTINGS_DEFAULTS = [
  ['texts_live', 'no', 'yes sends real text messages through Twilio'],
  ['require_email', 'no', 'yes makes email required on the sign-up page'],
  ['calendar_id', '', 'The Capitol visits calendar. Setup fills this in'],
  ['site_url', DEFAULT_SITE_URL, 'Where the sign-up page lives'],
  ['help_email', 'dominique.charlie@intentionaldatacollective.org', 'Replies to confirmation emails go here'],
  ['visits_open', 'no', 'yes brings back Capitol visit sign-up']
];

function seedVisits() {
  var rows = [];
  function add(first, last, type, start, end) {
    for (var t = Date.parse(first + 'T12:00:00Z'); t <= Date.parse(last + 'T12:00:00Z'); t += 7 * 86400000) {
      var date = new Date(t).toISOString().slice(0, 10);
      rows.push({ visit_id: date, date: date, type: type, start_time: start, end_time: end, status: 'open' });
    }
  }
  add('2027-01-19', '2027-03-09', 'tuesday_visit', '09:30', '11:30');
  add('2027-01-22', '2027-03-12', 'friday_followup', '16:00', '17:30');
  return rows.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
}

function parseYes(v) {
  return v === true || String(v).trim().toLowerCase() === 'yes';
}

function utf8Length(s) {
  var n = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

// Returns +1XXXXXXXXXX or null. US numbers only.
function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  var s = input.trim();
  if (!/^\+?[0-9 ().\-]+$/.test(s) || s.length > 30) return null;
  var digits = s.replace(/\D/g, '');
  if (s.charAt(0) === '+' && !(digits.length === 11 && digits.charAt(0) === '1')) return null;
  if (digits.length === 11 && digits.charAt(0) === '1') digits = digits.slice(1);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  return '+1' + digits;
}

// A leading apostrophe makes a Sheet keep the value as text instead of running it.
// Real phone numbers are left alone because their column is plain text.
function safeCell(v) {
  if (typeof v !== 'string') return v;
  if (/^\+1\d{10}$/.test(v)) return v;
  return /^[=+\-@\t\r']/.test(v) ? "'" + v : v;
}

function cleanLine(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, max);
}

function cleanSource(v) {
  if (typeof v !== 'string') return '';
  var s = v.replace(/[^A-Za-z0-9\-]/g, '').slice(0, 40);
  // "test" marks rows the menu may delete, so the web must never be able to set it.
  return s.toLowerCase() === 'test' ? 'from-test' : s;
}

function uniqueStrings(list) {
  var out = [];
  for (var i = 0; i < list.length; i++) {
    if (typeof list[i] !== 'string') return null;
    if (out.indexOf(list[i]) === -1) out.push(list[i]);
  }
  return out;
}

function fail(error, field) {
  var r = { ok: false, error: error };
  if (field) r.field = field;
  return r;
}

// The first name goes into emails and texts we send, so a web address here could turn us into a spam relay.
function looksLikeName(s) {
  return /^[\p{L}\p{M}' \u2019.\-]+$/u.test(s) && /\p{L}/u.test(s) && !/\.\p{L}{2,}/u.test(s);
}

// Commas and brackets are refused because the calendar guest list is comma separated.
function isEmail(v) {
  return v.length <= 254 && /^[^\s@,;<>()"\\]+@[^\s@,;<>()"\\]+\.[^\s@,;<>()"\\]+$/.test(v);
}

// Returns { value: cleanData } or { error: answer }.
// Until visits open, the speaking choice and dates are not asked for, so they are not read.
function validateSignup(data, requireEmail, visitsOpen) {
  function bad(code, field) { return { error: fail(code, field) }; }

  if (typeof data.requestId !== 'string' || !/^[A-Za-z0-9_\-]{8,100}$/.test(data.requestId)) return bad('bad_request');

  var first = typeof data.firstName === 'string' ? cleanLine(data.firstName, 1000) : '';
  if (!first || first.length > 40 || !looksLikeName(first)) return bad('first_name', 'firstName');

  var initial = typeof data.lastInitial === 'string' ? data.lastInitial.trim() : '';
  if (!/^\p{L}$/u.test(initial)) return bad('last_initial', 'lastInitial');
  if (initial.toUpperCase().length === 1) initial = initial.toUpperCase();

  var phone = normalizePhone(data.phone);
  if (!phone) return bad('phone', 'phone');

  if (data.email !== undefined && data.email !== null && typeof data.email !== 'string') return bad('email', 'email');
  var email = (data.email || '').trim();
  if (email && !isEmail(email)) return bad('email', 'email');
  if (!email && requireEmail) return bad('email', 'email');

  var topics = Array.isArray(data.topics) && data.topics.length <= 50 ? uniqueStrings(data.topics) : null;
  var known = TOPICS.map(function (t) { return t.id; });
  if (!topics || topics.length < 1 || topics.length > MAX_TOPICS ||
      !topics.every(function (t) { return known.indexOf(t) !== -1; })) return bad('topics', 'topics');

  // A page saved before the choices existed does not send them, and means everything.
  var texts = data.texts === undefined ? TEXT_CHOICES.slice() : Array.isArray(data.texts) && data.texts.length <= 20 ? uniqueStrings(data.texts) : null;
  if (!texts || !texts.length || !texts.every(function (t) { return TEXT_CHOICES.indexOf(t) !== -1; })) return bad('texts', 'texts');

  var picks = cleanPicks(data.picks, topics);
  if (!picks) return bad('bills', 'picks');

  var speakMode = '', visitIds = [];
  if (visitsOpen) {
    if (SPEAK_MODES.indexOf(data.speakMode) === -1) return bad('speak_mode', 'speakMode');
    speakMode = data.speakMode;
    visitIds = Array.isArray(data.visitIds) && data.visitIds.length <= 100 ? uniqueStrings(data.visitIds) : null;
    if (!visitIds || visitIds.length < 1) return bad('dates', 'visitIds');
  }

  if (data.consent !== true || data.consentVersion !== CONSENT_VERSION) return bad('consent', 'consent');

  return {
    value: {
      requestId: data.requestId, firstName: first, lastInitial: initial, phone: phone, email: email,
      topics: topics, picks: picks, texts: textChoices(texts.join(',')), speakMode: speakMode, visitIds: visitIds,
      source: cleanSource(data.source), pageUrl: cleanLine(data.pageUrl, 500)
    }
  };
}

// The bills someone picked, by topic: { 'data-centers': ['SB 293'] }. A topic that is left out means we pick.
// Returns null when it is not something the app would send.
function cleanPicks(data, topics) {
  if (data === undefined || data === null) return {};
  if (typeof data !== 'object' || Array.isArray(data)) return null;
  var picks = {}, seen = Object.create(null);
  var good = Object.keys(data).every(function (t) {
    var ids = data[t];
    if (topics.indexOf(t) === -1 || !Array.isArray(ids) || ids.length > BILLS_PER_TOPIC) return false;
    if (!ids.every(function (id) {
      if (typeof id !== 'string' || !BILL_ID_PATTERN.test(id) || seen[id]) return false;
      return (seen[id] = true);
    })) return false;
    if (ids.length) picks[t] = ids.slice();
    return true;
  });
  return good ? picks : null;
}

// How the picks look in the Sheet: "data-centers: SB 293 + HB 529; jobs: our picks".
// Someone back for more gets "our picks (6 in all)", which counts the ones they already finished.
function picksText(topics, picks, limits) {
  return topics.map(function (t) {
    var limit = limits && limits[t] > BILLS_PER_TOPIC ? ' (' + limits[t] + ' in all)' : '';
    return t + ': ' + (picks[t] && picks[t].length ? picks[t].join(' + ') : 'our picks' + limit);
  }).join('; ');
}

function readLimits(v) {
  var limits = {};
  String(v === undefined || v === null ? '' : v).split(';').forEach(function (part) {
    var x = /^\s*([\w-]+)\s*:.*\((\d{1,3}) in all\)/.exec(part);
    if (x) limits[x[1].toLowerCase()] = +x[2];
  });
  return limits;
}

// What someone tells us they did about a bill. It never says who they are.
function validateAction(data) {
  if (typeof data.requestId !== 'string' || !/^[A-Za-z0-9_\-]{8,100}$/.test(data.requestId)) return { error: fail('bad_request') };
  if (typeof data.billId !== 'string' || !BILL_ID_PATTERN.test(data.billId)) return { error: fail('bill', 'billId') };
  var did = Array.isArray(data.did) && data.did.length <= 20 ? uniqueStrings(data.did) : null;
  if (!did || !did.length || !did.every(function (a) { return Object.prototype.hasOwnProperty.call(ACTIONS, a); })) return { error: fail('did', 'did') };
  return { value: { requestId: data.requestId, billId: data.billId, did: did, note: cleanLine(data.note, NOTE_LIMIT) } };
}

// Anything that is not a bill number means we pick, so a blank cell works too.
function readPicks(v) {
  var picks = {};
  String(v === undefined || v === null ? '' : v).split(';').forEach(function (part) {
    var at = part.indexOf(':');
    if (at === -1) return;
    var ids = part.slice(at + 1).split(/[+,]/).map(billIdText).filter(function (id) { return BILL_ID_PATTERN.test(id); });
    if (ids.length) picks[part.slice(0, at).trim().toLowerCase()] = ids;
  });
  return picks;
}

// Newest topics win when there are more than three.
function mergeTopics(existing, added) {
  return existing.filter(function (t) { return t && added.indexOf(t) === -1; }).concat(added).slice(-MAX_TOPICS);
}

function splitList(v) {
  return String(v === undefined || v === null ? '' : v).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

// Which kinds of texts a person gets, in one order. Blank means all of them, so an old row keeps working.
// "none" or a word nobody knows means none, never all.
function textChoices(v) {
  var list = splitList(v).map(function (t) { return t.toLowerCase(); });
  return list.length ? TEXT_CHOICES.filter(function (t) { return list.indexOf(t) !== -1; }) : TEXT_CHOICES.slice();
}

// Accepts 2027-01-19 or 1/19/2027. Returns '' for anything else.
function parseDateText(s) {
  s = String(s).trim();
  var y, m, d, x;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { y = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) { y = +x[3]; m = +x[1]; d = +x[2]; }
  else return '';
  var t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return '';
  return t.toISOString().slice(0, 10);
}

// Accepts 09:30, 9:30 AM, 4 PM, 16:00:00. Returns HH:mm or ''.
function parseTimeText(s) {
  var x = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([AaPp])?\.?(?:[Mm]\.?)?$/.exec(String(s).trim());
  if (!x || (x[2] === undefined && !x[3])) return '';
  var h = +x[1], m = +(x[2] || 0);
  if (x[3]) {
    if (h < 1 || h > 12) return '';
    h = h % 12 + (x[3].toLowerCase() === 'p' ? 12 : 0);
  }
  if (h > 23 || m > 59) return '';
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

function shortDate(date) {
  var p = date.split('-');
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + d.getUTCDate();
}

function clockTime(hhmm) {
  var h = +hhmm.slice(0, 2);
  return (h % 12 || 12) + ':' + hhmm.slice(3) + (h < 12 ? ' AM' : ' PM');
}

function welcomeText(first, dates, invites) {
  function build(list) {
    return "Hi " + first + ", it's " + ORG_NAME + ". Your dates are held: " + list +
      ". 5 days before each visit, we'll text you what's on the schedule that day." +
      (invites ? ' Calendar invites are on the way.' : '') +
      ' Reply STOP to opt out, HELP for help.';
  }
  var names = dates.map(shortDate);
  var text = build(names.join(', '));
  if (text.length < TEXT_LIMIT || names.length <= 3) return text;
  return build(names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more');
}

function confirmationEmail(first, visits, invites) {
  var lines = visits.map(function (v) {
    return '- ' + shortDate(v.date) + ', ' + clockTime(v.start) + ' to ' + clockTime(v.end);
  });
  return {
    subject: 'Your Capitol visit dates are held',
    body: 'Hi ' + first + ",\n\nIt's " + ORG_NAME + '. Your dates are held:\n\n' + lines.join('\n') + '\n\n' +
      (invites ? 'Calendar invites are on the way.\n' : '') +
      "We'll send you what's on the schedule 5 days before each visit.\n"
  };
}

function eventTitle(type) {
  return type === 'friday_followup' ? 'Capitol follow-up' : 'Capitol visit';
}

function eventDescription(meetingPoint) {
  return "You're coming to the Texas Capitol with " + ORG_NAME + ". We'll send you what's on the schedule 5 days before.\n\n" +
    (meetingPoint ? 'Meeting point: ' + meetingPoint : "We'll send the meeting point before your visit.");
}

// ---------- bills and their texts ----------

function joinWords(list) {
  return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
}

function topicLabels(ids) {
  return TOPICS.filter(function (t) { return ids.indexOf(t.id) !== -1; })
    .sort(function (a, b) { return ids.indexOf(a.id) - ids.indexOf(b.id); })
    .map(function (t) { return t.label; });
}

function choiceWords(texts) {
  return joinWords((texts || TEXT_CHOICES).map(function (t) { return CHOICE_WORDS[t]; }));
}

function welcomeBillsText(first, topicIds, siteUrl, texts) {
  function build(about) {
    return "Hi " + first + ", it's " + ORG_NAME + '. You signed up for ' + choiceWords(texts) + '.' + about +
      ' Read the bills or change your texts: ' + (siteUrl || DEFAULT_SITE_URL) + ' Reply STOP to opt out, HELP for help.';
  }
  var text = build(' Topics: ' + joinWords(topicLabels(topicIds)) + '.');
  return text.length < TEXT_LIMIT ? text : build('');
}

function billsEmail(first, topicIds, siteUrl, textsLive, needsStart, texts) {
  var lines = ['Hi ' + first + ',', '',
    "It's " + ORG_NAME + ". You're signed up to learn about AI bills on " + (joinWords(topicLabels(topicIds)) || 'your topics') + '.', ''];
  if (needsStart) lines.push('Texts are off for your number. To get them again, text START to the number our texts came from, then sign up again.');
  else lines.push((textsLive ? "We'll text you: " : 'When texts start, you\'ll get: ') + choiceWords(texts) + '. To change that, sign up again in the app with the same number.');
  lines.push('Read the bills any time: ' + (siteUrl || DEFAULT_SITE_URL));
  if (!texts || texts.indexOf('capitol') !== -1) lines.push("In March, we'll invite you to visit the Capitol with us. Coming along is up to you.");
  lines.push('');
  return { subject: "You're signed up", body: lines.join('\n') };
}

// Owners type ids by hand, so "hb9001" and "HB 9001" are the same bill.
function billKey(id) {
  return String(id === undefined || id === null ? '' : id).replace(/\s+/g, '').toUpperCase();
}

// A blank priority goes last, never first.
function priorityNumber(v) {
  var n = String(v).trim() === '' ? NaN : Number(v);
  return n >= 1 && Math.floor(n) === n ? n : 999999;
}

function byPriority(a, b) {
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function isCapitolUrl(url) {
  return /^https:\/\/capitol\.texas\.gov\/\S*$/.test(String(url));
}

function isKnownTopic(id) {
  return TOPICS.some(function (t) { return t.id === id; });
}

var BILL_ID_PATTERN = /^(HB|SB|HJR|SJR|HCR|SCR|HR|SR) \d+$/;
var MAX_BILL_TOPICS = 2;

// The id the way the app writes it: "HB 605".
function billIdText(id) {
  return billKey(id).replace(/^([A-Z]+)(\d+)$/, '$1 $2');
}

// The link must be the whole address, so the link to HB 605 does not pass for HB 60.
function hasLink(body, url) {
  for (var at = body.indexOf(url); url && at !== -1; at = body.indexOf(url, at + 1)) {
    if (/^(?:$|[\s,;!?)\]]|\.(?:$|\s))/.test(body.slice(at + url.length))) return true;
  }
  return false;
}

// The author's page is on the House or Senate site. Everything else comes from the bill's own record.
function isSourceUrl(url, kind) {
  return isCapitolUrl(url) || (kind === 'who_wrote' && /^https:\/\/(www\.)?(house|senate)\.texas\.gov\/\S*$/.test(String(url)));
}

function hasEmDash(s) {
  return String(s).indexOf('\u2014') !== -1;
}

// Returns what is wrong with a day's lesson, or ''.
function lessonProblem(text) {
  if (!text) return 'it has no row on BillTexts';
  if (!text.headline) return 'it has no lesson_headline';
  if (!text.lesson) return 'it has no lesson_body';
  var names = { headline: 'lesson_headline', lesson: 'lesson_body', words: 'bill_words', wordsWhere: 'bill_words_where', plain: 'plain_words' };
  for (var field in names) {
    var value = text[field] || '';
    if (value.length > LESSON_LIMITS[field]) return names[field] + ' is longer than ' + LESSON_LIMITS[field];
    if (hasEmDash(value)) return names[field] + ' has an em dash';
  }
  var filled = [text.words, text.wordsWhere, text.plain].filter(Boolean).length;
  if (filled > 0 && filled < 3) return 'bill_words, bill_words_where and plain_words must be all filled or all blank';
  return '';
}

function trimSite(siteUrl) {
  return (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
}

// How every lesson text for a bill and day begins.
function lessonStart(billId, kind) {
  return BODY_PREFIX + billIdText(billId) + ', day ' + (TEXT_KINDS.indexOf(kind) + 1) + ' of ' + TEXT_KINDS.length + '. ';
}

// Where the longer lesson for that day lives in the app.
function lessonLink(siteUrl, billId, kind) {
  return trimSite(siteUrl) + '/#bill/' + billIdText(billId).replace(' ', '-') + '/' + (TEXT_KINDS.indexOf(kind) + 1);
}

// Returns what is wrong with a lesson text, or '' when it may send.
function textProblem(text, billUrl, billId, siteUrl) {
  if (!text) return 'it has no row on BillTexts';
  if (text.count > 1) return 'it has more than one row on BillTexts';
  var start = lessonStart(billId, text.kind);
  if (text.body.indexOf(start) !== 0) return 'it does not start with "' + start + '"';
  if (text.body.length > LESSON_LIMIT) return 'it is ' + text.body.length + ' characters and must be ' + LESSON_LIMIT + ' or fewer';
  if (!GSM_TEXT.test(text.body)) return 'it has a character that texts cannot carry cheaply, such as a curly quote, a long dash or an emoji';
  if (!hasLink(text.body, billUrl)) return "it does not have the bill's own bill_url in it";
  var lesson = lessonLink(siteUrl, billId, text.kind);
  if (!hasLink(text.body, lesson)) return 'it does not have the link to its lesson, ' + lesson;
  if (!text.sourceUrl) return 'it has no source_url';
  if (!isSourceUrl(text.sourceUrl, text.kind)) return 'its source_url is not on a Texas Legislature site allowed for this day';
  if (!text.sourceExcerpt) return 'it has no source_excerpt';
  return '';
}

// Takes turns across the topics a person picked, so a topic with many bills never crowds out the others.
// Inside a topic, bills go in priority order. "waiting" and "started" are already sorted by priority.
function nextBill_(topics, waiting, started) {
  var best = null, fewest = Infinity;
  waiting.forEach(function (b) {
    b.topics.forEach(function (t) {
      if (topics.indexOf(t) === -1) return;
      var had = started.filter(function (s) { return s.topics.indexOf(t) !== -1; }).length;
      if (had < fewest) { fewest = had; best = b; }
    });
  });
  return best;
}

// The bills a person follows: the ones they picked, or our top ones by priority in each topic they left to us.
// Each comes back under one topic only, the same way the app lists it.
function followedBills(topics, picks, bills, had, limits) {
  var picked = Object.create(null), out = [];
  function follow(b, t) { out.push(Object.assign({}, b, { topics: [t] })); }
  function started(b) { return TEXT_KINDS.some(function (k) { return had[b.key] && had[b.key][k]; }); }
  topics.forEach(function (t) {
    (picks[t] || []).forEach(function (id) {
      var b = bills.filter(function (x) { return x.key === billKey(id); })[0];
      if (!b || picked[b.key]) return;
      picked[b.key] = true;
      follow(b, t);
    });
  });
  topics.forEach(function (t) {
    if (picks[t] && picks[t].length) return;
    var mine = bills.filter(function (b) {
      return !picked[b.key] && b.topics.filter(function (x) { return topics.indexOf(x) !== -1; })[0] === t;
    }).sort(byPriority);
    // Bills they have begun hold their places, so a new approval never adds a fourth.
    var begun = mine.filter(started);
    var fresh = mine.filter(function (b) { return !started(b) && b.approved && !b.hold; });
    begun.concat(fresh.slice(0, Math.max(0, Math.max((limits && limits[t]) || 0, BILLS_PER_TOPIC) - begun.length))).forEach(function (b) { follow(b, t); });
  });
  return out;
}

// A mistake or an update someone tells us about. Only the words are required.
function validateReport(data) {
  function bad(code) { return { error: fail(code, code) }; }
  if (typeof data.requestId !== 'string' || !/^[A-Za-z0-9_\-]{8,100}$/.test(data.requestId)) return bad('bad_request');
  var billId = data.billId === undefined ? '' : data.billId;
  if (typeof billId !== 'string' || (billId && !BILL_ID_PATTERN.test(billId))) return bad('bill');
  if (typeof data.kind !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_KINDS, data.kind)) return bad('kind');
  var day = [1, 2, 3, 4, 5].indexOf(data.day) === -1 || !billId ? 0 : data.day;
  var words = typeof data.words === 'string' ? data.words.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, REPORT_LIMIT) : '';
  if (!words) return bad('words');
  var email = typeof data.email === 'string' ? data.email.trim() : '';
  if (email && !isEmail(email)) return bad('email');
  return { value: { requestId: data.requestId, about: billId ? billId + (day ? ', day ' + day : '') : 'The app', kind: data.kind, words: words, email: email } };
}

function reportEmail(report) {
  return { subject: 'AI Policy report: ' + report.about, body: [
    'Someone sent a report through the app.', '', 'About: ' + report.about, 'Kind: ' + REPORT_KINDS[report.kind], '',
    'What they said:', report.words, '', report.email ? 'They asked for a reply at: ' + report.email : 'They did not ask for a reply.', '',
    'It is saved on the Reports tab of the sign-up Sheet.'].join('\n') };
}

function isFinished(b, had) {
  return TEXT_KINDS.every(function (k) { return had[b.key] && had[b.key][k]; });
}

// One text after the last day of the last bill they follow. Null while there is more to learn, or once it has gone out.
function finishedText(following, had, siteUrl) {
  var mine = following.filter(function (b) { return !b.hold; });
  var fresh = mine.filter(function (b) { return !(had[b.key] && had[b.key][FINISHED]); });
  if (!fresh.length || !mine.every(function (b) { return isFinished(b, had); })) return null;
  var ids = fresh.map(function (b) { return billIdText(b.id); });
  function build(list) {
    return BODY_PREFIX + 'You finished your bills! Take action on what you learned and tell us what you did, or pick your next bills: ' +
      trimSite(siteUrl) + '/#next' + (list.length ? '/' + list.map(function (id) { return id.replace(' ', '-'); }).join('.') : '') + ' Reply STOP to opt out.';
  }
  var body = build(ids);
  return { billIds: ids, keys: fresh.map(function (b) { return b.key; }), kind: FINISHED, body: body.length < TEXT_LIMIT ? body : build([]) };
}

// The one place that decides what a person gets next.
// bills: [{ key, id, topics, priority, url, approved, hold }]. texts: by key + '|' + kind. had: by key, then kind.
// Returns null when there is nothing left. "wait" means the next text is known but may not send yet.
function chooseText(topics, bills, texts, had, siteUrl) {
  var mine = bills.filter(function (b) {
    // A bill on hold is passed over, so no one waits behind it. They pick it back up if it is approved again.
    return !b.hold && b.topics.some(function (t) { return topics.indexOf(t) !== -1; });
  }).sort(byPriority);
  function count(b) {
    return TEXT_KINDS.filter(function (k) { return had[b.key] && had[b.key][k]; }).length;
  }
  // Finish the bill they are on before starting another.
  var bill = mine.filter(function (b) { var n = count(b); return n > 0 && n < TEXT_KINDS.length; })[0] ||
    nextBill_(topics, mine.filter(function (b) { return b.approved && count(b) === 0; }), mine.filter(function (b) { return count(b) > 0; }));
  if (!bill) return null;
  var kind = TEXT_KINDS.filter(function (k) { return !(had[bill.key] && had[bill.key][k]); })[0];
  var text = texts[bill.key + '|' + kind];
  var choice = { billId: bill.id, key: bill.key, kind: kind, body: text ? text.body : '', wait: '', problem: '' };
  if (!bill.approved || (text && !text.approved)) choice.wait = 'approval';
  else if ((choice.problem = textProblem(text, bill.url, bill.id, siteUrl) || lessonProblem(text))) choice.wait = 'rule';
  return choice;
}

function weekday(date) {
  return new Date(date + 'T12:00:00Z').getUTCDay();
}

// date and hour are Austin wall time.
function inSendWindow(date, hour) {
  return SEND_DAYS.indexOf(weekday(date)) !== -1 && hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}

function nextSendDate(date, hour) {
  var t = Date.parse(date + 'T12:00:00Z') + (hour >= SEND_UNTIL_HOUR ? 86400000 : 0);
  while (SEND_DAYS.indexOf(new Date(t).getUTCDay()) === -1) t += 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

// date and hour are Austin wall time.
function inAlertWindow(hour) {
  return hour >= SEND_FROM_HOUR && hour < ALERT_UNTIL_HOUR;
}

// ---------- hearings ----------

function hearingProblem(h) {
  if (h.chamber !== 'House' && h.chamber !== 'Senate') return 'chamber must be House or Senate';
  if (!h.committee) return 'it has no committee';
  if (!h.date) return 'the date cannot be read';
  if (!h.time) return 'the time cannot be read';
  if (h.testimony !== 'public' && h.testimony !== 'invited') return 'testimony must be public or invited';
  if (!isCapitolUrl(h.noticeUrl)) return 'notice_url must be on capitol.texas.gov';
  if (h.commentUrl && !/^https:\/\/comments\.house\.texas\.gov\/\S*$/.test(h.commentUrl)) return 'comment_url must be on comments.house.texas.gov';
  if (h.videoUrl && !/^https:\/\/(?:[\w-]+\.)*(?:zoom\.us|texas\.gov)\/\S+$/.test(h.videoUrl)) return 'video_url must be a zoom.us or texas.gov sign-up address';
  if (hasEmDash(h.committee) || hasEmDash(h.place)) return 'it has an em dash';
  return '';
}

// One hearing, however many bills are on it.
function hearingKey(h) {
  return [h.chamber, h.committee.toLowerCase(), h.date, h.time].join('|');
}

// What goes in the Sends kind column. A new date or time makes a new hearing.
function hearingKind(h) {
  return 'hearing ' + h.date + ' ' + h.time;
}

function hearingAlertText(h, billIds, siteUrl) {
  var how = h.video ? (h.chamber === 'House' ? 'You can comment from home, or sign up to speak by video.' : 'The public can sign up to speak by video.') : h.chamber === 'House'
    ? (h.invited ? 'Only invited speakers will talk, and you can still comment from home.' : 'You can comment from home or speak in person.')
    : (h.invited ? 'Only invited speakers will talk, and you can call or write before then.' : 'You can speak in person, or call and write before then.');
  var room = h.place ? ', ' + (/^room\b/i.test(h.place) ? '' : 'room ') + h.place : '';
  function build(subject) {
    return BODY_PREFIX + subject + ' a Texas ' + h.chamber + ' hearing ' + shortDate(h.date) + ' at ' + clockTime(h.time) + (h.later ? ' or later' : '') + room + '. ' +
      how + " Here's how: " + trimSite(siteUrl) + '/#hearings Reply STOP to opt out.';
  }
  var text = build(joinWords(billIds) + (billIds.length > 1 ? ' have' : ' has'));
  return text.length < TEXT_LIMIT || billIds.length < 2 ? text : build(billIds.length + ' bills you follow have');
}

// For people who were already told about a hearing that is no longer happening.
function hearingOffText(h, billIds) {
  function build(subject, one) {
    return BODY_PREFIX + 'The Texas ' + h.chamber + ' hearing on ' + subject + ' set for ' + shortDate(h.date) + ' at ' + clockTime(h.time) +
      ' is off the schedule. If ' + (one ? 'it gets' : 'they get') + " a new date, we'll text you. Reply STOP to opt out.";
  }
  var text = build(joinWords(billIds), billIds.length === 1);
  return text.length < TEXT_LIMIT ? text : build(billIds.length + ' bills you follow', false);
}

// ---------- invitations ----------

// "it" is one row of the Invites tab. Returns what stops it from sending, or ''.
function inviteProblem(it) {
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-]{0,39}$/.test(it.id)) return 'invite_id must be a short name like assembly-march, with letters, numbers and dashes';
  if (it.kind !== 'assembly' && it.kind !== 'capitol') return 'kind must be assembly or capitol';
  if (!it.date) return 'the date cannot be read';
  if (!it.time) return 'the time cannot be read';
  if (!it.body) return 'it has no body';
  if (it.body.indexOf(BODY_PREFIX) !== 0) return 'the body must start with "' + BODY_PREFIX.trim() + '"';
  if (!/Reply STOP to opt out\.?$/.test(it.body)) return 'the body must end with "Reply STOP to opt out."';
  if (it.body.length > LESSON_LIMIT) return 'the body is ' + it.body.length + ' characters, and the limit is ' + LESSON_LIMIT;
  if (!GSM_TEXT.test(it.body)) return 'the body has a character that does not fit a text, such as a curly quote, a long dash or an emoji';
  return '';
}

// Compares versions like 2, 10, 2027-01-05 or 2027-01-05.2 by their numbers.
function newerVersion(a, b) {
  var x = String(a).match(/\d+|\D+/g) || [], y = String(b).match(/\d+|\D+/g) || [];
  for (var i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    if (x[i] === undefined) return false;
    if (y[i] === undefined) return true;
    if (/^\d/.test(x[i]) && /^\d/.test(y[i])) {
      if (+x[i] !== +y[i]) return +x[i] > +y[i];
    } else return x[i] > y[i];
  }
  return false;
}

// Used by the build, so a bad entry never reaches the Sheet. Returns a list of what is wrong.
function checkBillSeed(list) {
  if (!Array.isArray(list)) return ['bills.json must be an array'];
  var errors = [], seen = Object.create(null);
  list.forEach(function (bill, n) {
    var name = bill && typeof bill.bill_id === 'string' && bill.bill_id.trim() ? bill.bill_id : 'entry ' + (n + 1);
    function bad(what) { errors.push(name + ': ' + what); }
    function words(v, field, max) {
      if (typeof v !== 'string' || !v.trim()) bad(field + ' is missing');
      else if (v.length > max) bad(field + ' is longer than ' + max);
      else if (v.indexOf('\u2014') !== -1) bad(field + ' has an em dash');
    }
    if (!bill || typeof bill !== 'object') return bad('is not an object');
    words(bill.bill_id, 'bill_id', 20);
    if (!BILL_ID_PATTERN.test(bill.bill_id)) bad('bill_id must look like "HB 605"');
    var key = billKey(bill.bill_id);
    if (key && seen[key]) bad('is listed twice');
    seen[key] = true;
    var topics = Array.isArray(bill.topics) ? bill.topics : [];
    if (topics.length < 1 || topics.length > MAX_BILL_TOPICS) bad('topics must list one or two topic ids');
    else if (!topics.every(isKnownTopic)) bad('unknown topic');
    else if (topics[0] === topics[1]) bad('the same topic is listed twice');
    var matches = bill.matches === undefined ? [] : bill.matches;
    if (!Array.isArray(matches) || matches.length > 10) bad('matches must be a list of up to 10 bill ids');
    else matches.forEach(function (id) {
      if (!BILL_ID_PATTERN.test(id)) return bad('matches must look like "HB 605"');
      if (seen[billKey(id)]) bad('match ' + id + ' is listed twice');
      seen[billKey(id)] = true;
    });
    if (typeof bill.priority !== 'number' || priorityNumber(bill.priority) !== bill.priority) bad('priority must be a whole number from 1');
    words(bill.title_plain, 'title_plain', 150);
    words(bill.summary_plain, 'summary_plain', 600);
    words(bill.who_it_affects_plain, 'who_it_affects_plain', 600);
    words(bill.author_plain, 'author_plain', 200);
    words(bill.status_plain, 'status_plain', 200);
    words(String(bill.text_version === undefined ? '' : bill.text_version), 'text_version', 40);
    ['bill_url', 'history_url'].forEach(function (f) {
      if (!isCapitolUrl(bill[f])) bad(f + ' must start with https://capitol.texas.gov/');
    });
    TEXT_KINDS.forEach(function (kind) {
      var t = bill.texts && bill.texts[kind];
      if (!t) return bad('texts.' + kind + ' is missing');
      words(t.body, kind + ' body', LESSON_LIMIT);
      words(t.source_url, kind + ' source_url', 500);
      words(t.source_excerpt, kind + ' source_excerpt', 2000);
      var lesson = {
        headline: t.lesson_headline, lesson: t.lesson_body, words: t.bill_words, wordsWhere: t.bill_words_where, plain: t.plain_words
      };
      for (var field in lesson) {
        if (lesson[field] !== undefined && typeof lesson[field] !== 'string') return bad(kind + ' lesson fields must be text');
        lesson[field] = (lesson[field] || '').trim();
      }
      var problem = lessonProblem(lesson);
      if (problem) bad(kind + ': ' + problem);
      if (typeof t.source_url === 'string' && !isSourceUrl(t.source_url, kind)) bad(kind + ' source_url is not on an allowed site');
      if (typeof t.body !== 'string') return;
      if (BILL_ID_PATTERN.test(bill.bill_id) && t.body.indexOf(lessonStart(bill.bill_id, kind)) !== 0) {
        bad(kind + ' body must start with "' + lessonStart(bill.bill_id, kind) + '"');
      }
      if (!GSM_TEXT.test(t.body)) bad(kind + ' body has a character outside plain text messaging, such as a curly quote or emoji');
      if (isCapitolUrl(bill.bill_url) && !hasLink(t.body, bill.bill_url)) bad(kind + ' body must contain the bill_url');
      if (BILL_ID_PATTERN.test(bill.bill_id) && !hasLink(t.body, lessonLink('', bill.bill_id, kind))) bad(kind + ' body must contain ' + lessonLink('', bill.bill_id, kind));
    });
  });
  return errors;
}

// Problems rows must not carry anyone's details, even inside an error message.
function scrubMessage(message) {
  return String(message)
    .replace(/\S+@\S+/g, '[email]')
    .replace(/\+?\d[\d\s().\-]{5,}\d/g, '[number]')
    .replace(/(["'])(?:(?!\1).)*\1/g, '[value]')
    .slice(0, 200);
}

if (typeof module !== 'undefined') module.exports = { TIME_ZONE, CALENDAR_NAME, CONSENT_VERSION, CONSENT_TEXT, TOPICS, TABS, TEXT_COLUMNS, SETTINGS_DEFAULTS, MAX_BODY_BYTES, BILLS_PER_TOPIC, EDUCATION_LIMIT, FINISHED, ACTIONS, readLimits, validateAction, REPORT_KINDS, REPORT_LIMIT, validateReport, reportEmail, isFinished, finishedText, cleanPicks, picksText, readPicks, followedBills, TEXT_LIMIT, TEST_PHONE, seedVisits, parseYes, utf8Length, normalizePhone, safeCell, cleanSource, looksLikeName, validateSignup, mergeTopics, parseDateText, parseTimeText, shortDate, clockTime, welcomeText, confirmationEmail, eventTitle, eventDescription, scrubMessage, TEXT_KINDS, BODY_PREFIX, joinWords, welcomeBillsText, billsEmail, billKey, billIdText, BILL_ID_PATTERN, hasLink, priorityNumber, isCapitolUrl, textProblem, lessonStart, LESSON_LIMIT, lessonProblem, isSourceUrl, hearingProblem, hearingKey, hearingKind, hearingAlertText, hearingOffText, TEXT_CHOICES, textChoices, inviteProblem, lessonLink, inAlertWindow, MONTH_LIMIT, chooseText, inSendWindow, nextSendDate, newerVersion, checkBillSeed };
