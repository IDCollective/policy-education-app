// Made by backend/build.mjs. Edit the files in backend/src, not this one.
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

// Reads the Legislature's own hearing notices. Pure text in, plain objects out, so Node can test it on real notices.

var MEETING_PAGES = [
  'https://capitol.texas.gov/Committees/MeetingsUpcoming.aspx?Chamber=H',
  'https://capitol.texas.gov/Committees/MeetingsUpcoming.aspx?Chamber=S'
];

function plainText_(html) {
  var names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-' };
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script)\b[\s\S]*?<\/\1>/gi, '')
    // Notices are saved from Word, so a line break in the file is only a space.
    .replace(/\s+/g, ' ')
    .replace(/<br[^>]*>|<\/(p|tr|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/&([a-z]+);/gi, function (m, n) { return names[n.toLowerCase()] || m; })
    .replace(/[\u2018\u2019\u0092]/g, "'").replace(/[\u2013\u2014\u0096\u0097]/g, '-')
    .replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

// The notice addresses on an upcoming-meetings page, or null when the page does not look the way it should.
function noticeLinks(html) {
  var found = [], seen = Object.create(null), m;
  var link = /\/tlodocs\/(\w+)\/schedules\/html\/(C\w+)\.HTM/gi;
  while ((m = link.exec(String(html)))) {
    var url = 'https://capitol.texas.gov/tlodocs/' + m[1].toUpperCase() + '/schedules/html/' + m[2].toUpperCase() + '.HTM';
    if (!seen[url]) { seen[url] = true; found.push(url); }
  }
  if (found.length || /No meetings have been scheduled/i.test(html)) return found;
  return null;
}

// Returns null for anything that is not a public hearing with a date and time we can read.
function parseNotice(html, url) {
  var text = plainText_(html);
  if (!/NOTICE\s+OF\s+(A\s+)?PUBLIC\s+HEARING/i.test(text)) return null;
  var top = text.slice(0, 1500);
  var chamber = /HOUSE\s+OF\s+REPRESENTATIVES/i.test(top.slice(0, 300)) ? 'House' : /\bSENATE\b/i.test(top.slice(0, 300)) ? 'Senate' : '';
  function field(name, next) {
    var m = new RegExp('(?:^|\\n)\\s*' + name + '\\s*:\\s*([\\s\\S]*?)\\s*(?=\\n\\s*(?:' + next + ')\\s*:|\\n\\s*\\n|$)', 'i').exec(top);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  }
  var committee = field('COMMITTEE', 'SUBCOMMITTEE|TIME\\s*&\\s*DATE|TIME');
  var sub = field('SUBCOMMITTEE', 'TIME\\s*&\\s*DATE|TIME');
  var when = field('TIME\\s*&\\s*DATE', 'PLACE');
  var place = (/(?:^|\n)\s*PLACE\s*:\s*([^\n]*)/i.exec(top) || ['', ''])[1].trim();
  var clock = /(\d{1,2}:\d{2}\s*[AP]\.?M)/i.exec(when);
  var day = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s*(\d{4})/i.exec(when);
  if (!chamber || !committee || !clock || !day) return null;
  var month = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(day[1].toLowerCase()) + 1;

  var bills = [], m;
  function add(kind, number) {
    var id = kind.toUpperCase() + ' ' + Number(number);
    if (bills.indexOf(id) === -1) bills.push(id);
  }
  var links = /[?&](?:amp;)?Bill=(HB|SB|HJR|SJR|HCR|SCR|HR|SR)0*(\d+)/gi;
  while ((m = links.exec(html))) add(m[1], m[2]);
  // Some notices list a bill without linking it. A bill's row starts with its number.
  var rows = /(?:^|\n)\s*(HB|SB|HJR|SJR|HCR|SCR|HR|SR)\s+(\d+)\b/g;
  while ((m = rows.exec(text))) add(m[1], m[2]);

  var comment = /https:\/\/comments\.house\.texas\.gov\/[^\s"'<>]*[^\s"'<>.,)]/i.exec(text);
  var zoom = /https:\/\/[^\s"'<>]*zoom\.us\/[^\s"'<>]*register[^\s"'<>]*[^\s"'<>.,)]/i.exec(text);
  var video = /(?:public|members of the public)[^.]{0,200}(?:testimony|testify)[^.]{0,120}(?:videoconference|virtually)|testimony will be taken[^.]{0,40}videoconference/i.test(text);
  return {
    chamber: chamber,
    committee: committee + (sub ? ', ' + sub : ''),
    date: day[3] + '-' + ('0' + month).slice(-2) + '-' + ('0' + day[2]).slice(-2),
    time: parseTimeText(clock[1].replace(/\./g, '')),
    // "or upon adjournment" means it can start later than the posted time.
    later: /upon|adjourn|recess|bill referral/i.test(when),
    place: place,
    billIds: bills,
    invited: /invited\s+testimony\s+only|only\s+invited\s+testimony|testimony\s+(?:is\s+|will\s+be\s+)?(?:limited\s+to\s+|by\s+)invit/i.test(text),
    video: video,
    videoUrl: video && zoom ? zoom[0] : '',
    commentUrl: comment ? comment[0] : '',
    cancelled: /\b(?:hearing|meeting)[^.\n]{0,60}\b(?:has been|is|was)\s+cancell?ed\b|\*\*[^*\n]{0,60}\bCANCELL?ED\b[^*\n]{0,40}\*\*|(?:^|\n)\s*CANCELL?ED\b/i.test(text),
    noticeUrl: url
  };
}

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

var REVIEW_PAGE = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<base target=\"_blank\">\n<link rel=\"stylesheet\" href=\"https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Gochi+Hand&family=Atkinson+Hyperlegible:wght@400;700&display=swap\">\n<style>\n:root { --paper: #FAF9F7; --ink: #1D2A1F; --forest: #2D6A2F; --deep: #1E4A20; --lime: #8CC63E; --orange: #E87722; --sage: #CFE3D8; --note: #FFF7D6; --line: rgba(30,74,32,.25);\n  --marker: Caveat, \"Segoe Print\", cursive; --hand: \"Gochi Hand\", Caveat, cursive; --body: \"Atkinson Hyperlegible\", Verdana, sans-serif; }\n* { box-sizing: border-box; }\nhtml, body { height: 100%; margin: 0; }\nbody { display: grid; grid-template-columns: 250px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); background: var(--paper); color: var(--ink); font: 16px/1.45 var(--body); }\n[hidden] { display: none !important; }\nh1, h2, h3, p, ul { margin: 0; }\nbutton, textarea, input { font: inherit; color: inherit; }\nbutton { cursor: pointer; }\n:focus-visible { outline: 3px solid var(--orange); outline-offset: 2px; }\n#side { overflow: auto; padding: 18px 12px 18px 16px; background: var(--sage); }\n#side h2 { font: 700 30px/1 var(--marker); color: var(--deep); }\n#side .all { margin: 4px 0 14px; }\n.cat { display: block; width: 100%; padding: 8px 10px; border: 0; background: transparent; text-align: left; line-height: 1.25; }\n.cat[aria-pressed=\"true\"] { background: var(--paper); }\n.cat:hover { background: rgba(250,249,247,.6); }\n.cat b { display: block; font-weight: 400; }\n.cat .dots { display: flex; align-items: center; gap: 5px; margin-top: 5px; font-size: 14px; }\n.dot { width: 15px; height: 15px; border: 2px solid var(--deep); border-radius: 50%; }\n.dot.on { background: var(--orange); border-color: var(--orange); }\n.dots span:last-child { margin-left: 3px; }\n#main { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-width: 0; min-height: 0; }\n#head { padding: 16px 24px 12px; }\n#head .line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 15px; }\n#no { font-weight: 700; font-size: 18px; color: var(--deep); }\n.state { padding: 1px 10px; background: var(--note); }\n.state.ok { background: var(--forest); color: var(--paper); }\n#title { margin-top: 4px; font: 700 34px/1 var(--marker); color: var(--deep); }\na { color: var(--deep); }\n#newer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }\n.was, .now { white-space: pre-line; }\n.was { margin-top: 6px; padding: 10px 12px; background: #F3ECE6; }\n.now { padding: 10px 12px; background: var(--sage); }\n.change + .change { margin-top: 26px; }\n.change b { display: block; font-size: 14px; }\n.change .why { margin-top: 8px; }\n#mine + .change { margin-top: 28px; }\n#tools { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }\n#box { margin-bottom: 20px; padding: 14px 16px; background: var(--note); }\n#box blockquote, .mine blockquote { margin: 6px 0 0; padding-left: 10px; border-left: 4px solid var(--orange); font-size: 15px; white-space: pre-line; }\n#mine { clear: both; margin-top: 28px; padding-top: 4px; border-top: 3px solid var(--deep); }\n.mine { margin-top: 12px; }\n.mine .hint { margin: 0; }\n.mine p { white-space: pre-line; }\n.mine .reply { margin-top: 6px; padding: 9px 12px; background: var(--sage); }\n.mine button { margin-top: 6px; }\n.bubble { cursor: pointer; }\n#wrong, #newer { margin-top: 10px; padding: 8px 12px; border: 2px solid var(--orange); background: #FFFFFF; }\n#body { display: grid; grid-template-columns: 380px minmax(0, 1fr); gap: 24px; min-height: 0; padding: 0 24px; }\n#phone { display: flex; flex-direction: column; min-height: 0; border: 9px solid var(--ink); border-bottom: 0; border-radius: 38px 38px 0 0; background: #FFFFFF; overflow: hidden; }\n#phone > p { padding: 12px 10px 8px; border-bottom: 1px solid var(--line); text-align: center; font-weight: 700; font-size: 14px; }\n#texts { overflow: auto; padding: 6px 12px 16px; }\n.when { margin: 12px 0 4px; text-align: center; font-size: 13px; }\n.bubble { display: block; width: 94%; padding: 11px 13px; border: 3px solid transparent; border-radius: 16px 16px 16px 4px; background: #E9EFEA; text-align: left; font-size: 15px; line-height: 1.4; overflow-wrap: anywhere; }\n.bubble:hover { border-color: var(--lime); }\n.bubble[aria-pressed=\"true\"] { border-color: var(--orange); background: var(--note); }\n.bubble .links { color: #1b5aa6; text-decoration: underline; }\n#paper { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #FFFFFF; box-shadow: 3px 7px 0 rgba(0,0,0,.08); }\n#tabs { display: flex; flex-wrap: wrap; border-bottom: 3px solid var(--deep); }\n#tabs button { padding: 9px 9px; border: 0; background: transparent; font: 19px/1.1 var(--hand); color: var(--deep); }\n#tabs button[aria-selected=\"true\"] { background: var(--deep); color: var(--paper); }\n#read { flex: 1; overflow: auto; padding: 16px 20px 24px; }\n#read h3 { margin: 16px 0 3px; font: 22px/1.1 var(--hand); color: var(--deep); }\n#read h3:first-child { margin-top: 0; }\n#read .headline { font: 700 28px/1.05 var(--marker); color: var(--deep); }\n#read p + p, #read ul + p, #read p + ul { margin-top: 10px; }\n#read ul { padding-left: 22px; }\n#read li::marker { color: var(--orange); }\n.quote { margin-top: 16px; padding: 12px 14px; background: var(--sage); }\n.quote p { font-family: \"Courier New\", monospace; font-weight: 700; font-size: 15px; }\n.plain { margin: 0 0 0 16px; padding: 12px 14px; background: var(--deep); color: var(--paper); }\n.top { float: right; margin: 0 0 8px 12px; }\n.small { min-height: 36px; padding: 5px 14px; border: 2px solid var(--deep); background: #FFFFFF; color: var(--deep); }\n.small:hover { background: var(--note); }\nlabel { display: block; margin-top: 14px; font: 21px/1.1 var(--hand); color: var(--deep); }\nlabel:first-child { margin-top: 0; }\ntextarea { display: block; width: 100%; margin-top: 4px; padding: 9px 11px; border: 2px solid var(--deep); border-radius: 0; background: #FFFFFF; line-height: 1.45; resize: vertical; }\n.hint { margin-top: 3px; font-size: 14px; }\n.hint.over { font-weight: 700; color: #A34A0C; }\n.row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 16px; }\n#foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 12px 24px; background: var(--paper); border-top: 1px solid var(--line); }\n#say { flex: 1 1 240px; min-width: 0; }\n#say.bad { font-weight: 700; color: #A34A0C; }\n.big { min-height: 50px; padding: 6px 24px; border: 0; background: var(--forest); color: var(--paper); font: 700 27px/1 var(--marker); }\n.big:hover { background: var(--deep); }\nbutton:disabled { opacity: .5; cursor: default; }\n#wait { grid-column: 1 / -1; grid-row: 1; place-self: center; text-align: center; font: 30px/1.2 var(--hand); color: var(--deep); }\n@media (max-width: 900px) {\n  body { grid-template-columns: 190px minmax(0, 1fr); }\n  #body { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 14px; padding: 0 14px; }\n  #head, #foot { padding-left: 14px; padding-right: 14px; }\n}\n<\/style>\n<\/head>\n<body>\n<p id=\"wait\" role=\"status\">Getting your bills. This takes a few seconds.<\/p>\n<nav id=\"side\" aria-label=\"Categories\" hidden>\n<h2>Your bills<\/h2>\n<p class=\"all\" id=\"all\"><\/p>\n<div id=\"cats\"><\/div>\n<\/nav>\n<main id=\"main\" hidden>\n<header id=\"head\">\n<div class=\"line\"><span id=\"no\"><\/span><span class=\"state\" id=\"state\"><\/span><span id=\"topics\"><\/span><a id=\"url\">Read the real bill<\/a><\/div>\n<h1 id=\"title\" tabindex=\"-1\"><\/h1>\n<div id=\"wrong\" hidden><\/div>\n<div id=\"newer\" hidden><span>There is newer wording for this bill. It was left out because you changed some of the words yourself.<\/span> <button type=\"button\" class=\"small\" id=\"newest\">Use the newest wording<\/button><\/div>\n<\/header>\n<div id=\"body\">\n<section id=\"phone\" aria-label=\"The five texts\"><p>Intentional Data Collective<\/p><div id=\"texts\"><\/div><\/section>\n<section id=\"paper\"><div id=\"tabs\" role=\"tablist\"><\/div><div id=\"read\" role=\"tabpanel\"><\/div><\/section>\n<\/div>\n<footer id=\"foot\">\n<p id=\"say\" role=\"status\"><\/p>\n<button type=\"button\" class=\"small\" id=\"back\">Back<\/button>\n<button type=\"button\" class=\"small\" id=\"skip\">Skip for now<\/button>\n<button type=\"button\" class=\"small\" id=\"undo\">Take back approval<\/button>\n<button type=\"button\" class=\"big\" id=\"approve\">Approve and next<\/button>\n<\/footer>\n<\/main>\n<script>\n(function () {\n  'use strict';\n  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];\n  var PARTS = ['What it would do', 'Who it affects', \"Who's behind it\", 'Questions to ask', 'Where it stands'];\n  var $ = function (id) { return document.getElementById(id); };\n  var data = null, now = null, part = 0, only = '', editing = false, picked = '', busy = false, skipped = {}, trail = [];\n\n  function el(tag, cls, text) {\n    var n = document.createElement(tag);\n    if (cls) n.className = cls;\n    if (text !== undefined) n.textContent = text;\n    return n;\n  }\n  function button(cls, text, go) {\n    var b = el('button', cls, text);\n    b.type = 'button';\n    b.addEventListener('click', go);\n    return b;\n  }\n  function call(name, args, done) {\n    busy = true; paintFoot();\n    var run = google.script.run\n      .withSuccessHandler(function (text) { busy = false; done(JSON.parse(text)); paintFoot(); })\n      .withFailureHandler(function () { busy = false; paintFoot(); say(\"That didn't save. Check your internet and try again.\", true); });\n    run[name].apply(run, args);\n  }\n  function say(text, bad) { $('say').textContent = text; $('say').className = bad ? 'bad' : ''; }\n\n  // ---------- which bill ----------\n\n  function open_(b) { return b.suggestions.some(function (s) { return !s.answered; }); }\n  // Changed because of what she wrote, and waiting for her to look again.\n  function back_(b) { return b.suggestions.length > 0 && !open_(b) && !b.approved && !b.hold; }\n  function inTopic(b) { return !only || (only === '~' ? b.suggestions.length > 0 : b.topics.indexOf(only) !== -1); }\n  function tally(id) {\n    var all = data.bills.filter(function (b) { return b.topics.indexOf(id) !== -1; });\n    return { all: all.length, done: all.filter(function (b) { return b.approved; }).length, goal: Math.min(data.perTopic, all.length) };\n  }\n  // Bills changed after her suggestions come first. Then the line picks up where it was.\n  // Fill the emptiest need first: a bill in a category that is still short of 3, by priority. Then everything else.\n  function nextBill() {\n    var left = data.bills.filter(function (b) { return !b.approved && !b.hold && !skipped[b.key] && !open_(b) && inTopic(b); });\n    return left.filter(back_)[0] || left.filter(function (b) { return b.topics.some(function (t) { var n = tally(t); return n.done < n.goal; }); })[0] || left[0] || null;\n  }\n  function leave(go) {\n    var typed = editing === 'suggest' ? $('f-suggest').value.trim() : editing;\n    if (typed && !window.confirm(editing === 'suggest' ? 'Leave without sending your suggestion?' : 'Leave without saving your changes?')) return;\n    if (editing) { editing = false; paintTexts(); }\n    go();\n  }\n  function open(b, back) {\n    if (now && !back && now !== b) trail.push(now.key);\n    now = b; part = b.changes.length && !b.approved ? 6 : 0; editing = false;\n    paint();\n    $('texts').scrollTop = 0;\n    $('title').focus({ preventScroll: true });\n  }\n  function onward() {\n    var b = nextBill();\n    if (b) return open(b);\n    paint();\n    say(data.bills.every(function (x) { return x.approved || !inTopic(x); }) ? 'Every bill here is approved.' : 'That was the last one here, apart from any you skipped. Pick a category on the left to see them.');\n  }\n\n  // ---------- painting ----------\n\n  function paint() { paintSide(); paintHead(); paintTexts(); paintTabs(); paintRead(); paintFoot(); }\n\n  function paintSide() {\n    var done = data.bills.filter(function (b) { return b.approved; }).length;\n    var short = data.topics.filter(function (t) { var n = tally(t.id); return n.done < n.goal; }).length;\n    $('all').textContent = done + ' of ' + data.bills.length + ' approved. ' + (short ? short + (short === 1 ? ' category still needs' : ' categories still need') + ' more.' : 'Every category has enough to open.');\n    var waiting = data.bills.filter(open_).length, ready = data.bills.filter(back_).length, any = data.bills.some(function (b) { return b.suggestions.length; });\n    var first = [{ id: '', label: 'All categories' }].concat(any ? [{ id: '~', label: 'Your suggestions' }] : []);\n    $('cats').replaceChildren.apply($('cats'), first.concat(data.topics).map(function (t) {\n      var b = button('cat', '', function () { leave(function () { only = t.id; skipped = {}; var n = nextBill() || data.bills.filter(inTopic)[0]; if (n) open(n); else paint(); say(''); }); });\n      b.setAttribute('aria-pressed', String(only === t.id));\n      b.append(el('b', '', t.label));\n      if (t.id === '~') b.append(el('span', 'dots', waiting ? waiting + (waiting === 1 ? ' bill is' : ' bills are') + ' waiting on Claude' : ready ? ready + (ready === 1 ? ' bill' : ' bills') + ' ready for you' : 'All answered'));\n      else if (t.id) {\n        var n = tally(t.id), dots = el('span', 'dots');\n        for (var i = 0; i < n.goal; i++) dots.append(el('span', 'dot' + (i < n.done ? ' on' : '')));\n        dots.append(el('span', '', n.done + ' of ' + n.all));\n        b.append(dots);\n      }\n      return b;\n    }));\n  }\n\n  function paintHead() {\n    $('no').textContent = now.id;\n    $('state').textContent = now.approved ? 'Approved' : now.hold ? 'On hold' : open_(now) ? 'Waiting on your suggestion' : back_(now) ? 'Changed after your suggestion' : 'Needs your review';\n    $('state').className = 'state' + (now.approved ? ' ok' : '');\n    $('topics').textContent = now.topics.map(function (id) { var t = data.topics.filter(function (x) { return x.id === id; })[0]; return t ? t.label : id; }).join(', ');\n    $('url').href = /^https:\\/\\/capitol\\.texas\\.gov\\//.test(now.url) ? now.url : 'https://capitol.texas.gov/';\n    $('title').textContent = now.title;\n    $('newer').hidden = !now.newer;\n    $('wrong').hidden = !now.wrong.length;\n    $('wrong').textContent = now.wrong.length ? 'This one needs a fix before you can approve it: ' + now.wrong.join(' ') : '';\n  }\n\n  function paintTexts() {\n    var out = [];\n    now.days.forEach(function (d, i) {\n      out.push(el('p', 'when', DAYS[i] + ' 10:00 AM'));\n      // Not a real button, so the words in it can be highlighted.\n      var b = el('div', 'bubble');\n      b.setAttribute('role', 'button');\n      b.tabIndex = 0;\n      function choose() { leave(function () { part = i + 1; paintTexts(); paintTabs(); paintRead(); paintFoot(); }); }\n      b.addEventListener('click', function () { if (!String(window.getSelection()) && part !== i + 1) choose(); });\n      b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });\n      b.setAttribute('aria-pressed', String(part === i + 1));\n      if (d) b.append(document.createTextNode(d.start + d.middle + (d.end ? ' ' : '')), el('span', 'links', d.end.trim()));\n      else b.append('This day is missing from the Sheet.');\n      out.push(b);\n    });\n    var box = $('texts'), at = box.scrollTop;\n    box.replaceChildren.apply(box, out);\n    box.scrollTop = at;\n  }\n\n  function paintTabs() {\n    $('tabs').replaceChildren.apply($('tabs'), ['The bill'].concat(DAYS, now.changes.length ? ['What changed (' + now.changes.length + ')'] : []).map(function (name, i) {\n      var b = button('', name, function () {\n        leave(function () {\n          part = i; paintTexts(); paintTabs(); paintRead(); paintFoot();\n          if (i && i < 6) $('texts').querySelectorAll('.bubble')[i - 1].scrollIntoView({ block: 'nearest' });\n          $('tabs').children[i].focus();\n        });\n      });\n      b.setAttribute('role', 'tab');\n      b.setAttribute('aria-selected', String(part === i));\n      return b;\n    }));\n  }\n\n  // The same rules the app uses: a blank line starts a paragraph and \"- \" starts a list item.\n  function writeBody(text) {\n    var out = [];\n    text.split(/\\n\\s*\\n/).forEach(function (block) {\n      var list = null, words = [];\n      function flush() { if (words.length) out.push(el('p', '', words.join(' '))); words = []; }\n      block.split('\\n').map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (l) {\n        if (l.indexOf('- ') === 0) {\n          flush();\n          if (!list) { list = el('ul'); out.push(list); }\n          list.append(el('li', '', l.slice(2)));\n        } else { list = null; words.push(l); }\n      });\n      flush();\n    });\n    return out;\n  }\n\n  function paintRead() {\n    var d = part ? now.days[part - 1] : null, out = [];\n    if (part === 6) return paintChanges();\n    if (editing === true) return paintEdit(d);\n    if (!part) {\n      [['What it does', now.summary], ['Who it affects', now.affects], ['Who filed it', now.author], ['Where it stands', now.status],\n        ['Bills with the same idea', now.matches.join(', ')]].forEach(function (x) { if (x[1]) out.push(el('h3', '', x[0]), el('p', '', x[1])); });\n    } else if (d) {\n      out.push(el('h3', '', PARTS[part - 1] + ': the longer lesson in the app'), el('p', 'headline', d.headline));\n      out = out.concat(writeBody(d.lesson));\n      if (d.words) {\n        var q = el('div', 'quote'), p = el('div', 'plain');\n        q.append(el('h3', '', \"The bill's own words\"), el('p', '', d.words), el('div', 'hint', d.where));\n        p.append('In plain words: ' + d.plain);\n        out.push(q, p);\n      }\n      var s = el('p', 'hint', 'Where this comes from: '), a = el('a', '', d.source);\n      if (/^https:\\/\\/([\\w-]+\\.)*texas\\.gov\\//.test(d.source)) a.href = d.source;\n      s.append(a);\n      s.style.marginTop = '16px';\n      out.push(s);\n    } else out.push(el('p', '', 'This day is missing from the Sheet.'));\n    putRead(out, !part || d);\n  }\n\n  // Every tab gets the same tools on top and her suggestions at the end.\n  function putRead(out, fixable) {\n    var tools = el('div');\n    tools.id = 'tools';\n    if (!editing) {\n      var ask = button('small', 'Suggest a change', function () { editing = 'suggest'; paintRead(); paintFoot(); say(''); $('f-suggest').focus(); });\n      tools.append(ask);\n      if (fixable) tools.append(button('small', 'Fix the wording', function () { editing = true; paintRead(); paintFoot(); say(''); }));\n    }\n    $('read').replaceChildren.apply($('read'), (editing === 'suggest' ? [suggestBox()] : [tools]).concat(\n      // On What changed, her own words and the answer come before the list of changes.\n      now.suggestions.length && part === 6 ? [mySuggestions()] : [], out, now.suggestions.length && part !== 6 ? [mySuggestions()] : []));\n    $('read').scrollTop = 0;\n  }\n\n  function suggestBox() {\n    var box = el('div'), l = el('label', '', 'What should Claude change?'), t = el('textarea'), row = el('div', 'row'), about = picked;\n    box.id = 'box'; t.id = 'f-suggest'; l.htmlFor = t.id; t.rows = 4; t.maxLength = 2000;\n    box.append(l);\n    if (about) box.append(el('blockquote', '', about));\n    box.append(t, el('p', 'hint', about ? 'This will go with the words you highlighted.' : 'Tip: highlight words first, and they come along with your suggestion.'));\n    row.append(button('big', 'Send', function () {\n      if (busy) return;\n      if (!t.value.trim()) { say('Write your suggestion first.', true); return; }\n      say('Sending.');\n      call('reviewSuggest', [now.key, part, about, t.value], function (r) {\n        if (r.problem) { say(r.problem, true); return; }\n        now.suggestions = r.suggestions; editing = false; picked = ''; paint();\n        say('Saved. When you finish, tell Claude in your chat to check your suggestions.');\n      });\n    }), button('small', 'Cancel', function () { editing = false; picked = ''; paintRead(); paintFoot(); say(''); }));\n    box.append(row);\n    return box;\n  }\n\n  function mySuggestions() {\n    var box = el('section');\n    box.id = 'mine';\n    box.append(el('h3', '', 'Your suggestions on ' + now.id));\n    now.suggestions.forEach(function (s) {\n      var one = el('div', 'mine');\n      one.append(el('p', 'hint', s.part + (s.answered ? '' : ', waiting on Claude')));\n      if (s.about) one.append(el('blockquote', '', s.about));\n      one.append(el('p', '', s.text));\n      if (s.answered) one.append(el('p', 'reply', 'Claude: ' + s.reply));\n      else one.append(button('small', 'Take it back', function () {\n        if (busy) return;\n        call('reviewUnsuggest', [now.key, s.id], function (r) { if (r.problem) { say(r.problem, true); return; } now.suggestions = r.suggestions; paint(); say('Taken back.'); });\n      }));\n      box.append(one);\n    });\n    return box;\n  }\n\n  function paintChanges() {\n    var names = { title: 'Title', summary: 'What it does', affects: 'Who it affects' };\n    putRead(now.changes.map(function (c) {\n      var box = el('div', 'change');\n      box.append(el('h3', '', names[c.day] || DAYS[c.day - 1] + (c.field === 'body' ? ', the text' : ', the longer lesson')));\n      [['was', 'Before', c.was], ['now', 'Now', c.now]].forEach(function (x) { if (x[2]) { var p = el('div', x[0]); p.append(el('b', '', x[1]), x[2]); box.append(p); } });\n      if (c.bill) box.append(el('p', 'why', 'The bill says: ' + c.bill));\n      return box;\n    }), false);\n  }\n\n  function paintEdit(d) {\n    var boxes = {}, out = [];\n    function field(name, label, text, rows, limit, extra) {\n      var l = el('label', '', label), t = el('textarea'), h = el('p', 'hint');\n      t.id = 'f-' + name; l.htmlFor = t.id; t.rows = rows; t.value = text;\n      function count() {\n        var left = limit - t.value.trim().length - (extra || 0);\n        h.textContent = left >= 0 ? left + ' characters left' : -left + ' characters too long';\n        h.className = 'hint' + (left < 0 ? ' over' : '');\n      }\n      if (limit) { t.addEventListener('input', count); count(); }\n      boxes[name] = t;\n      out.push(l, t);\n      if (limit) out.push(h);\n    }\n    if (!part) {\n      field('title', 'Title', now.title, 2, 120);\n      field('summary', 'What it does', now.summary, 4);\n      field('affects', 'Who it affects', now.affects, 3);\n    } else {\n      field('middle', 'The text message', d.middle, 7, data.textLimit, d.start.length + d.end.length);\n      boxes.middle.addEventListener('input', function () { $('texts').querySelectorAll('.bubble')[part - 1].firstChild.data = d.start + boxes.middle.value.trim() + (d.end ? ' ' : ''); });\n      if (d.end) out.push(el('p', 'hint', 'The phone shows your change as you type. The opening and the two links are added for you.'));\n      field('headline', 'Lesson headline', d.headline, 2, data.limits.headline);\n      field('lesson', 'The longer lesson', d.lesson, 12, data.limits.lesson);\n      out.push(el('p', 'hint', 'Leave a blank line between paragraphs. Start a line with a dash and a space to make a list.'));\n      if (d.words) { out.push(el('h3', '', \"The bill's own words (these stay as they are)\"), el('p', '', d.words)); field('plain', 'In plain words', d.plain, 3, data.limits.plain); }\n    }\n    if (now.approved) out.push(el('p', 'hint', 'This bill is approved, so what you save goes live.'));\n    var row = el('div', 'row');\n    var save = button('big', 'Save', function () {\n      if (busy) return;\n      var fields = {};\n      Object.keys(boxes).forEach(function (k) { fields[k] = boxes[k].value; });\n      say('Saving.');\n      call('reviewSave', [now.key, part ? d.kind : 'bill', JSON.stringify(fields), now.stamp], function (r) {\n        if (r.problem) { say(r.problem, true); if (r.card) { swap(r.card); editing = false; paint(); } return; }\n        swap(r.card); editing = false; paint(); say('Saved.');\n      });\n    });\n    row.append(save, button('small', 'Cancel', function () { editing = false; paintTexts(); paintRead(); paintFoot(); say(''); }));\n    out.push(row);\n    $('read').replaceChildren.apply($('read'), out);\n    $('read').scrollTop = 0;\n    $('read').querySelector('textarea').focus();\n  }\n\n  // A card that comes back from a change leaves out what the change could not touch.\n  function swap(card) {\n    data.bills = data.bills.map(function (b) { return b.key !== card.key ? b : Object.assign({ changes: b.changes, newer: b.newer, suggestions: b.suggestions }, card); });\n    if (now.key === card.key) now = data.bills.filter(function (b) { return b.key === card.key; })[0];\n  }\n\n  function paintFoot() {\n    if (!now) return;\n    $('approve').hidden = now.approved;\n    $('undo').hidden = !now.approved;\n    $('skip').textContent = now.approved ? 'Next one to review' : 'Skip for now';\n    $('approve').disabled = busy || Boolean(editing) || now.wrong.length > 0;\n    $('newest').disabled = $('undo').disabled = $('skip').disabled = busy || Boolean(editing);\n    $('back').disabled = busy || Boolean(editing) || !trail.length;\n    var save = $('read').querySelector('.row .big');\n    if (save) save.disabled = busy;\n  }\n\n  // ---------- buttons ----------\n\n  $('approve').addEventListener('click', function () {\n    var was = now;\n    if (open_(was) && !window.confirm('You have a suggestion on ' + was.id + \" that Claude hasn't answered yet. Approve it as it is?\")) return;\n    say('Approving ' + was.id + '.');\n    call('reviewApprove', [was.key, was.stamp], function (r) {\n      if (r.card) swap(r.card);\n      if (r.problem) { paint(); say(r.problem, true); return; }\n      onward();\n      if (now.key !== was.key) say(was.id + ' is approved.');\n    });\n  });\n  $('undo').addEventListener('click', function () {\n    call('reviewTakeBack', [now.key, now.stamp], function (r) {\n      if (r.card) swap(r.card);\n      paint();\n      say(r.problem || now.id + ' needs your review again.', !!r.problem);\n    });\n  });\n  $('newest').addEventListener('click', function () {\n    if (!window.confirm('This replaces the wording you changed on ' + now.id + ' with the newest version, and the bill will need your approval again. Go ahead?')) return;\n    call('reviewUseNewest', [now.key, now.stamp], function (r) {\n      if (r.card) swap(r.card);\n      if (!r.problem) part = now.changes.length ? 6 : 0;\n      paint();\n      say(r.problem || 'You have the newest wording for ' + now.id + '.', !!r.problem);\n    });\n  });\n  $('skip').addEventListener('click', function () { skipped[now.key] = true; say(''); onward(); });\n  $('back').addEventListener('click', function () {\n    var key = trail.pop(), b = data.bills.filter(function (x) { return x.key === key; })[0];\n    if (b) { say(''); open(b, true); }\n  });\n\n  // Remembered as she highlights, because pressing a button can clear it.\n  document.addEventListener('selectionchange', function () {\n    if (editing) return;\n    var s = window.getSelection(), text = String(s).trim(), from = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);\n    if (text && from && from.closest('#read, #texts, #head')) picked = text.slice(0, 500);\n    else if (from && !from.closest('#tools')) picked = '';\n  });\n\n  function load() {\n    google.script.run.withSuccessHandler(function (text) {\n      data = JSON.parse(text);\n      if (!data.bills.length) { $('wait').textContent = 'There are no bills yet. Close this, then choose AI Policy and Add bills to review.'; return; }\n      $('wait').hidden = true; $('side').hidden = false; $('main').hidden = false;\n      open(nextBill() || data.bills[0]);\n    }).withFailureHandler(function (e) {\n      $('wait').textContent = \"The bills didn't load. Close this window and open it again. \" + (e && e.message ? '(' + e.message + ')' : '');\n    }).reviewLoad();\n  }\n  load();\n})();\n<\/script>\n<\/body>\n<\/html>\n";

// Everything that touches Google services. Core.js is joined above this file in dist/Code.gs.

// ---------- web app ----------

function doGet(e) {
  try {
    var action = e && e.parameter && e.parameter.action;
    if (action === 'visits') return json_(listVisits_());
    if (action === 'bills') return json_(listBills_());
    return json_(fail('bad_request'));
  } catch (err) {
    addProblem_('doGet', '', err);
    return json_(fail('server'));
  }
}

function doPost(e) {
  try {
    return json_(handlePost_(e));
  } catch (err) {
    addProblem_('doPost', '', err);
    return json_(fail('server'));
  }
}

function json_(answer) {
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}

function handlePost_(e) {
  var raw = e && e.postData && e.postData.contents;
  if (typeof raw !== 'string' || utf8Length(raw) > MAX_BODY_BYTES) return fail('bad_request');
  var data;
  try { data = JSON.parse(raw); } catch (err) { return fail('bad_request'); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || ['signup', 'did', 'report'].indexOf(data.action) === -1) return fail('bad_request');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = readSettings_(ss);

  if (data.action === 'did') {
    if (data.website) return { ok: true };
    var report = validateAction(data);
    return report.error || withLock_(function () { return saveAction_(ss, report.value); });
  }

  if (data.action === 'report') {
    if (data.website) return { ok: true };
    var told = validateReport(data);
    return told.error || withLock_(function () { return saveReport_(ss, settings, told.value); });
  }

  // Bots fill the hidden field. Tell them it worked and keep nothing.
  if (data.website !== undefined && data.website !== null && data.website !== '') {
    return { ok: true, dates: [], full: [], invites: false, textsLive: settings.textsLive, needsStart: false };
  }

  var checked = validateSignup(data, settings.requireEmail, settings.visitsOpen);
  if (checked.error) return checked.error;
  return withLock_(function () { return saveSignup_(ss, settings, checked.value, false); });
}

function listVisits_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = readSettings_(ss);
  var visits = readVisits_(ss);
  var limited = visits.some(function (v) { return v.limit !== null; });
  var taken = limited ? seatCounts_(readTable_(ss, 'Roster', ['visit_id', 'state']), ss) : Object.create(null);
  var today = today_();
  return {
    ok: true,
    textsLive: settings.textsLive,
    requireEmail: settings.requireEmail,
    visits: visits.filter(function (v) {
      return isOpen_(v, today) && (v.limit === null || (taken[v.id] || 0) < v.limit);
    }).map(publicVisit_)
  };
}

function listBills_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = readSettings_(ss);
  var data = publicData_(ss);
  var now = austinMinute_();
  return {
    ok: true,
    textsLive: settings.textsLive,
    requireEmail: settings.requireEmail,
    visitsOpen: settings.visitsOpen,
    bills: data.bills,
    // Checked here, not when cached, so a hearing drops off as it starts.
    hearings: data.hearings.filter(function (h) { return h.date + ' ' + h.time > now; })
  };
}

// Only the bills and hearings are cached, so a settings change shows at once. A cache failure just means reading the Sheet.
function publicData_(ss) {
  var hit = readCache_();
  if (hit) return hit;
  var texts = readTexts_(ss).map;
  var listed = readBills_(ss).list.filter(function (b) {
    return b.approved && goodTopics_(b.topics) && isCapitolUrl(b.url);
  }).sort(byPriority);
  var bills = listed.map(function (b) {
    return {
      id: billIdText(b.id), topics: b.topics, priority: b.priority, title: b.title, summary: b.summary, affects: b.affects,
      author: b.author, status: b.status, url: b.url, historyUrl: isCapitolUrl(b.historyUrl) ? b.historyUrl : '', matches: b.matches,
      lessons: publicLessons_(b, texts)
    };
  });
  var hearings = [];
  groupHearings_(readHearings_(ss), listed).forEach(function (g) {
    if (!g.bills.length) return;
    hearings.push({
      billIds: g.bills.map(function (b) { return billIdText(b.id); }), chamber: g.chamber, committee: g.committee, date: g.date,
      time: g.time, later: g.later, place: g.place, invited: g.invited, video: g.video, videoUrl: g.videoUrl,
      noticeUrl: g.noticeUrl, commentUrl: g.commentUrl
    });
  });
  var data = { bills: bills, hearings: hearings };
  writeCache_(data);
  return data;
}

function publicLessons_(bill, texts) {
  var lessons = [];
  TEXT_KINDS.forEach(function (kind) {
    var t = texts[bill.key + '|' + kind];
    if (!t || !t.approved || t.count > 1 || lessonProblem(t) || !isSourceUrl(t.sourceUrl, kind)) return;
    lessons.push({ kind: kind, headline: t.headline, body: t.lesson, quote: t.words, where: t.wordsWhere, plain: t.plain, source: t.sourceUrl });
  });
  return lessons;
}

// The answer can be bigger than one cache entry, so it is kept in pieces.
function writeCache_(data) {
  try {
    var cache = CacheService.getScriptCache();
    var text = JSON.stringify(data).replace(/[\u007f-\uffff]/g, function (c) {
      return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
    });
    // A new stamp each time, so pieces of two copies are never mixed.
    var stamp = Utilities.getUuid(), count = 0;
    for (var at = 0; at < text.length; at += CACHE_PIECE) {
      cache.put('bills:' + stamp + ':' + count++, text.slice(at, at + CACHE_PIECE), BILLS_CACHE_SECONDS);
    }
    cache.put('bills', stamp + ' ' + count, BILLS_CACHE_SECONDS);
  } catch (ignored) {}
}

function readCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var head = cache.get('bills');
    if (!head) return null;
    var parts = head.split(' '), text = '';
    for (var i = 0; i < Number(parts[1]); i++) {
      var piece = cache.get('bills:' + parts[0] + ':' + i);
      if (!piece) return null;
      text += piece;
    }
    return JSON.parse(text);
  } catch (ignored) {
    return null;
  }
}

function goodTopics_(topics) {
  return topics.length >= 1 && topics.length <= MAX_BILL_TOPICS && topics.every(isKnownTopic);
}

function forgetBills_() {
  try { CacheService.getScriptCache().remove('bills'); } catch (ignored) {}
}

function withLock_(work) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return fail('busy');
  try {
    return work();
  } finally {
    // Writes must land before the next request reads.
    try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
}

// ---------- what people did ----------

// One row for each thing they did, so the tab is easy to count. Nothing here says who they are.
function saveAction_(ss, input) {
  var turn = takeTurn_('did', input.requestId);
  if (turn) return turn;
  if (!readBills_(ss).byKey[billKey(input.billId)]) return fail('bill', 'billId');
  var id = Utilities.getUuid(), at = new Date();
  appendRows_(readTable_(ss, 'Actions', ['report_id', 'bill_id', 'action', 'note', 'at']), input.did.map(function (a, i) {
    return { report_id: id, bill_id: input.billId, action: ACTIONS[a], note: i ? '' : input.note, at: at };
  }));
  countTurn_('did', input.requestId);
  return { ok: true };
}

// The same answer sent twice is saved once, and a flood is turned away.
function takeTurn_(name, requestId) {
  var cache = CacheService.getScriptCache();
  if (cache.get(name + ':' + requestId)) return { ok: true };
  return recentTurns_(name).length >= RATE_LIMIT ? fail('busy') : null;
}

function recentTurns_(name) {
  var nowMs = Date.now();
  return JSON.parse(CacheService.getScriptCache().get(name + 's') || '[]').filter(function (t) { return nowMs - t < RATE_WINDOW_SECONDS * 1000; });
}

function countTurn_(name, requestId) {
  var cache = CacheService.getScriptCache();
  cache.put(name + 's', JSON.stringify(recentTurns_(name).concat(Date.now())), RATE_WINDOW_SECONDS);
  cache.put(name + ':' + requestId, '1', REQUEST_MEMORY_SECONDS);
}

// ---------- mistakes and updates people report ----------

function saveReport_(ss, settings, input) {
  var turn = takeTurn_('report', input.requestId);
  if (turn) return turn;
  var t = readTable_(ss, 'Reports', ['report_id', 'about', 'kind', 'what_they_said', 'email', 'at', 'status']);
  var now = new Date(), today = today_();
  var sentToday = t.rows.filter(function (r) { return dateText_(t.get(r, 'at'), TIME_ZONE) === today; }).length;
  appendRows_(t, [{ report_id: Utilities.getUuid(), about: input.about, kind: REPORT_KINDS[input.kind], what_they_said: input.words, email: input.email, at: now, status: 'new' }]);
  countTurn_('report', input.requestId);
  // Saved already, so a mail problem never loses a report.
  if (settings.helpEmail && sentToday < REPORT_EMAILS_A_DAY) sendEmail_(settings, settings.helpEmail, reportEmail(input), '');
  return { ok: true };
}

// ---------- sign-up ----------

function saveSignup_(ss, settings, input, isTest) {
  var cache = CacheService.getScriptCache();
  var cacheKey = 'request:' + input.requestId;
  var earlier = cache.get(cacheKey);
  if (earlier) return JSON.parse(earlier);

  var nowMs = Date.now();
  var recent = JSON.parse(cache.get('signups') || '[]').filter(function (t) { return nowMs - t < RATE_WINDOW_SECONDS * 1000; });
  if (!isTest && recent.length >= RATE_LIMIT) return fail('busy');

  var visitsOpen = settings.visitsOpen;
  var byId = Object.create(null);
  if (visitsOpen) {
    var today = today_();
    readVisits_(ss).forEach(function (v) { byId[v.id] = v; });
    var allOpen = input.visitIds.every(function (id) { return byId[id] && isOpen_(byId[id], today); });
    if (!allOpen) return fail('dates', 'visitIds');
  }

  // The list can change while someone is signing up, so each pick is checked against the Sheet.
  if (Object.keys(input.picks).length) {
    var billRows = readBills_(ss).byKey;
    var allThere = Object.keys(input.picks).every(function (t) {
      return input.picks[t].every(function (id) { var b = billRows[billKey(id)]; return b && b.topics.indexOf(t) !== -1; });
    });
    if (!allThere) return fail('bills', 'picks');
  }

  var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'status']);
  var roster = visitsOpen ? readTable_(ss, 'Roster', ['visit_id', 'person_id', 'state']) : null;
  var consent = readTable_(ss, 'Consent', ['person_id', 'consent_text_version', 'consent_text']);

  var matches = people.rows.filter(function (r) { return samePhone_(people.get(r, 'phone_e164'), input.phone); });
  var person = matches[0] || null;
  var personId = person ? String(people.get(person, 'person_id')) : '';
  if (!personId) personId = Utilities.getUuid();

  var tz = ss.getSpreadsheetTimeZone();
  var mine = Object.create(null);
  var held = [], full = [], fresh = [], revived = [];
  if (visitsOpen) {
    roster.rows.forEach(function (r) {
      if (String(roster.get(r, 'person_id')) === personId) mine[dateText_(roster.get(r, 'visit_id'), tz)] = r;
    });
    var taken = seatCounts_(roster, ss);
    input.visitIds.forEach(function (id) {
      var row = mine[id];
      if (row && hasSeat_(roster.get(row, 'state'))) { held.push(id); return; }
      var limit = byId[id].limit;
      if (limit !== null && (taken[id] || 0) >= limit) { full.push(id); return; }
      held.push(id);
      if (row) revived.push(row); else fresh.push(id);
    });
    if (!held.length) return fail('dates_full', 'visitIds');
    held.sort();
  }

  var now = new Date();
  // A number that is opted out on any row is opted out.
  var statuses = matches.map(function (r) { return String(people.get(r, 'status')).trim().toLowerCase(); });
  var email = input.email || (person ? String(people.get(person, 'email')).trim() : '');
  // Before visits open, signing up again is how someone changes their topics, so the new picks replace the old.
  var topics = visitsOpen ? mergeTopics(person ? splitList(people.get(person, 'topics')) : [], input.topics) : input.topics;
  var oldPicks = person ? readPicks(people.get(person, 'bills')) : {}, picks = {};
  topics.forEach(function (t) { picks[t] = input.topics.indexOf(t) !== -1 ? input.picks[t] : oldPicks[t]; });
  var fields = {
    first_name: input.firstName,
    last_initial: input.lastInitial,
    email: email,
    topics: topics.join(', '),
    texts: input.texts.join(', '),
    bills: picksText(topics, picks, person ? nextLimits_(ss, consent, input.phone, topics, picks) : null),
    last_active_at: now
  };
  // Before visits open, what a returning person saved earlier is left as it is.
  if (visitsOpen) {
    var oldDates = person ? splitList(dateText_(people.get(person, 'available_dates'), tz)) : [];
    fields.speak_mode = input.speakMode;
    fields.available_dates = oldDates.concat(held.filter(function (id) { return oldDates.indexOf(id) === -1; })).sort().join(', ');
  }
  if (person) {
    // source and status stay as they were: opting back in happens only by texting START.
    fields.person_id = personId;
    writeCells_(people, person.row, [fields]);
  } else {
    fields.person_id = personId;
    fields.phone_e164 = input.phone;
    fields.source = isTest ? 'test' : input.source;
    fields.created_at = now;
    fields.status = 'active';
    fields.visits_attended = 0;
    appendRows_(people, [fields]);
  }

  appendRows_(consent, [{
    person_id: personId, phone_e164: input.phone, consent_text_version: CONSENT_VERSION,
    consent_text: CONSENT_TEXT, consent_checked: true, page_url: input.pageUrl, created_at: now
  }]);

  revived.forEach(function (row) {
    writeCells_(roster, row.row, [{ state: 'held', held_at: now, calendar_invite_id: '' }]);
    row.v[roster.col.calendar_invite_id] = '';
  });
  var firstNewRow = fresh.length ? appendRows_(roster, fresh.map(function (id) {
    return { visit_id: id, person_id: personId, state: 'held', held_at: now };
  })) : 0;

  if (!isTest) {
    recent.push(nowMs);
    cache.put('signups', JSON.stringify(recent), RATE_WINDOW_SECONDS);
  }
  SpreadsheetApp.flush();

  // Saved. Nothing below may turn this into a failure.
  var needsStart = statuses.indexOf('opted_out') !== -1;
  var mayText = statuses.every(function (s) { return s === 'active'; });
  // Someone who replied STOP and is back signing up may have texted START since. Only Twilio knows, and it refuses if not.
  var mayBeBack = !visitsOpen && needsStart && repliedStop_(consent, input.phone) &&
    statuses.every(function (s) { return s === 'active' || s === 'opted_out'; });
  var visits = held.map(function (id) { return byId[id]; });
  var answer = {
    ok: true, dates: visits.map(publicVisit_), full: full, invites: false,
    textsLive: settings.textsLive, needsStart: needsStart, hello: false
  };
  cache.put(cacheKey, JSON.stringify(answer), REQUEST_MEMORY_SECONDS);

  if (email && visitsOpen) {
    var needs = [];
    held.forEach(function (id) {
      var row = mine[id];
      if (row && roster.get(row, 'calendar_invite_id')) return;
      needs.push({ visit: byId[id], row: row ? row.row : firstNewRow + fresh.indexOf(id) });
    });
    answer.invites = sendInvites_(settings, roster, needs, email, personId);
  }

  // The test number is made up, so the menu test never texts it.
  var texted = false;
  if (settings.textsLive && !isTest && (mayBeBack || (mayText && (visitsOpen || !welcomedRecently_(ss, input.phone)))) &&
      underMonthLimit_(ss, input.phone, personId)) {
    var body = visitsOpen ? welcomeText(input.firstName, held, answer.invites) : welcomeBillsText(input.firstName, topics, settings.siteUrl, input.texts);
    var status = sendText_(ss, input.phone, body, personId).status;
    texted = true;
    answer.hello = status.indexOf('error') !== 0;
    if (mayBeBack && answer.hello) {
      answer.needsStart = false;
      matches.forEach(function (r) { writeCells_(people, r.row, [{ status: 'active' }]); });
    }
    if (status === STOPPED_STATUS) {
      texted = false;
      answer.needsStart = true;
      try { optOut_(ss, input.phone, personId); } catch (err) { addProblem_('opt out', personId, err); }
    }
  }
  if (!texted && email) {
    sendEmail_(settings, email, visitsOpen
      ? confirmationEmail(input.firstName, visits, answer.invites)
      : billsEmail(input.firstName, topics, settings.siteUrl, settings.textsLive, answer.needsStart, input.texts), personId);
  }

  cache.put(cacheKey, JSON.stringify(answer), REQUEST_MEMORY_SECONDS);
  return answer;
}

// Someone back for more gets 3 new bills in a topic they leave to us, on top of the ones they finished.
function nextLimits_(ss, consent, phone, topics, picks) {
  var had = hadByBill_(readHistory_(readTable_(ss, 'Sends', ['person_id', 'bill_id', 'kind', 'status', 'at'])), idsForPhone_(consent, phone));
  var limits = {};
  readBills_(ss).list.forEach(function (b) {
    if (!isFinished(b, had)) return;
    var home = b.topics.filter(function (t) { return topics.indexOf(t) !== -1; })[0];
    if (home && !(picks[home] && picks[home].length)) limits[home] = (limits[home] || BILLS_PER_TOPIC) + 1;
  });
  return limits;
}

// The consent allows one welcome on top of the bill texts, so signing up again does not send another.
function welcomedRecently_(ss, phone) {
  try {
    var log = readTable_(ss, 'TextLog', ['phone_e164', 'body', 'status', 'at']);
    var since = Date.now() - WELCOME_GAP_DAYS * 86400000;
    return log.rows.some(function (r) {
      var at = log.get(r, 'at');
      return samePhone_(log.get(r, 'phone_e164'), phone) && isDate_(at) && at.getTime() > since &&
        String(log.get(r, 'body')).indexOf(ORG_NAME + '. You signed up for ') !== -1 &&
        String(log.get(r, 'status')).indexOf('error') !== 0;
    });
  } catch (err) {
    addProblem_('textlog', '', err);
    return true;
  }
}

// The hello counts toward the month too. If the count cannot be read, no text goes.
function underMonthLimit_(ss, phone, personId) {
  try {
    var month = austinNow_().date.slice(0, 7);
    var ids = idsForPhone_(readTable_(ss, 'Consent', ['person_id', 'phone_e164']), phone);
    ids[personId] = true;
    var people = readTable_(ss, 'People', ['person_id', 'phone_e164']);
    people.rows.forEach(function (r) {
      if (samePhone_(people.get(r, 'phone_e164'), phone)) ids[cellText_(people, r, 'person_id')] = true;
    });
    var history = readHistory_(readTable_(ss, 'Sends', ['person_id', 'bill_id', 'kind', 'status', 'at']));
    var mine = [];
    Object.keys(ids).forEach(function (id) { mine = mine.concat(history[id] || []); });
    var log = readTable_(ss, 'TextLog', ['phone_e164', 'body', 'status', 'at']);
    return sentInMonth_(mine, log, phone, month) < MONTH_LIMIT;
  } catch (err) {
    addProblem_('text limit', personId, err);
    return false;
  }
}

// Returns true when every date that needed an invite got one.
function sendInvites_(settings, roster, needs, email, personId) {
  if (!needs.length) return true;
  var failed = [], lastError = null, calendar = null;
  try {
    calendar = CalendarApp.getCalendarById(settings.calendarId);
    if (!calendar) throw new Error('Calendar not found. Run Finish setup.');
  } catch (err) {
    addProblem_('calendar', personId, err);
    return false;
  }
  needs.forEach(function (need) {
    var v = need.visit;
    try {
      var options = { description: eventDescription(v.meetingPoint), guests: email, sendInvites: true };
      if (v.meetingPoint) options.location = v.meetingPoint;
      var event = calendar.createEvent(eventTitle(v.type), chicagoTime_(v.date, v.start), chicagoTime_(v.date, v.end), options);
      // Record the id first so the event can be found even if a later step fails.
      writeCells_(roster, need.row, [{ calendar_invite_id: event.getId() }]);
      event.setGuestsCanSeeGuests(false);
      event.setGuestsCanInviteOthers(false);
      event.setGuestsCanModify(false);
    } catch (err) {
      failed.push(v.id);
      lastError = err;
    }
  });
  if (failed.length) {
    addProblem_('calendar', personId, new Error('Invite failed for ' + failed.length + ' date(s), first ' + failed[0] + '. ' + scrubMessage(lastError.message)), true);
  }
  return failed.length === 0;
}

function sendEmail_(settings, to, mail, personId) {
  try {
    var message = { to: to, subject: mail.subject, body: mail.body, name: ORG_NAME };
    if (settings.helpEmail) message.replyTo = settings.helpEmail;
    MailApp.sendEmail(message);
  } catch (err) {
    addProblem_('email', personId, err);
  }
}

function sendText_(ss, to, body, personId) {
  var result = twilioSend_(to, body);
  recordText_(ss, to, body, personId, result);
  return result;
}

function twilioKeys_() {
  var props = PropertiesService.getScriptProperties();
  var keys = { account: props.getProperty('TWILIO_SID'), token: props.getProperty('TWILIO_TOKEN'), from: props.getProperty('TWILIO_FROM') };
  return keys.account && keys.token && keys.from ? keys : null;
}

// Only talks to Twilio, so it can run without the script lock. Never throws.
function twilioSend_(to, body) {
  var result = { sid: '', status: '', http: 0 };
  try {
    var keys = twilioKeys_();
    if (!keys) {
      result.status = 'error not_configured';
    } else {
      var response = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(keys.account) + '/Messages.json', {
        method: 'post',
        headers: { Authorization: 'Basic ' + Utilities.base64Encode(keys.account + ':' + keys.token) },
        payload: { To: to, From: keys.from, Body: body },
        muteHttpExceptions: true
      });
      var code = response.getResponseCode();
      result.http = code;
      var reply = {};
      try { reply = JSON.parse(response.getContentText()); } catch (err) { reply = {}; }
      if (code >= 200 && code < 300) {
        result.sid = String(reply.sid || '');
        result.status = String(reply.status || 'sent');
      } else {
        result.status = 'error ' + (reply.code || code);
      }
    }
  } catch (err) {
    // The message of a fetch error can hold the account id, so it is not kept.
    result.status = 'error network';
  }
  return result;
}

function recordText_(ss, to, body, personId, result) {
  try {
    appendRows_(readTable_(ss, 'TextLog', ['text_id', 'phone_e164']), [{
      text_id: Utilities.getUuid(), direction: 'out', phone_e164: to, body: body, twilio_sid: result.sid, status: result.status, at: new Date()
    }]);
  } catch (err) {
    addProblem_('textlog', personId, err);
  }
  if (result.status.indexOf('error') === 0) addProblem_('text', personId, new Error('Text not sent: ' + result.status), true);
}

// True when Twilio told us so. An opt-out the owner typed in by hand has no opted_out_at, and only the owner undoes it.
function repliedStop_(consent, phone) {
  return consent.rows.some(function (r) {
    return samePhone_(consent.get(r, 'phone_e164'), phone) && consent.get(r, 'opted_out_at') !== '';
  });
}

// Twilio says this number replied STOP.
function optOut_(ss, phone, personId) {
  var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'status']);
  people.rows.forEach(function (r) {
    if (samePhone_(people.get(r, 'phone_e164'), phone) || String(people.get(r, 'person_id')) === personId) {
      writeCells_(people, r.row, [{ status: 'opted_out' }]);
    }
  });
  var consent = readTable_(ss, 'Consent', ['person_id', 'phone_e164', 'opted_out_at']);
  var now = new Date();
  consent.rows.forEach(function (r) {
    var theirs = samePhone_(consent.get(r, 'phone_e164'), phone) || String(consent.get(r, 'person_id')) === personId;
    if (theirs && consent.get(r, 'opted_out_at') === '') writeCells_(consent, r.row, [{ opted_out_at: now }]);
  });
}

// ---------- bills ----------

function cellText_(table, r, key) {
  return String(table.get(r, key)).trim();
}

function isApproved_(table, r) {
  return cellText_(table, r, 'approval').toLowerCase() === 'approved';
}

// One entry per bill id. If the owner doubled a row, it counts as approved only when every copy is.
function readBills_(ss) {
  var t = readTable_(ss, 'Bills', ['bill_id', 'topic', 'priority', 'approval', 'bill_url', 'text_version']);
  var list = [], byKey = Object.create(null);
  t.rows.forEach(function (r) {
    var key = billKey(t.get(r, 'bill_id'));
    if (!key) return;
    if (byKey[key]) {
      byKey[key].approved = byKey[key].approved && isApproved_(t, r);
      byKey[key].hold = byKey[key].hold || cellText_(t, r, 'approval').toLowerCase() === 'hold';
      byKey[key].rows.push(r);
      return;
    }
    byKey[key] = {
      key: key, id: cellText_(t, r, 'bill_id'), topics: splitList(t.get(r, 'topic').toString().toLowerCase()),
      priority: priorityNumber(t.get(r, 'priority')), approved: isApproved_(t, r), rows: [r],
      hold: cellText_(t, r, 'approval').toLowerCase() === 'hold', approval: cellText_(t, r, 'approval').toLowerCase(), version: cellText_(t, r, 'text_version'),
      title: cellText_(t, r, 'title_plain'), summary: cellText_(t, r, 'summary_plain'),
      affects: cellText_(t, r, 'who_it_affects_plain'), author: cellText_(t, r, 'author_plain'),
      matches: splitList(cellText_(t, r, 'matches')).map(billIdText).filter(function (id) { return BILL_ID_PATTERN.test(id); }),
      status: cellText_(t, r, 'status_plain'), url: cellText_(t, r, 'bill_url'), historyUrl: cellText_(t, r, 'history_url')
    };
    list.push(byKey[key]);
  });
  return { table: t, list: list, byKey: byKey };
}

// A bill that matches one we teach, such as the same idea filed again, stands in for it when it gets a hearing.
function billsWithMatches_(list) {
  var byKey = Object.create(null);
  list.forEach(function (b) { byKey[b.key] = b; });
  list.forEach(function (b) {
    b.matches.forEach(function (id) {
      var key = billKey(id);
      if (!byKey[key]) byKey[key] = { key: key, id: id, topics: b.topics, priority: b.priority, approved: b.approved, matchOf: billIdText(b.id) };
    });
  });
  return byKey;
}

// How a text names a bill the person may only know through another one.
function spokenId_(b) {
  return billIdText(b.id) + (b.matchOf ? ' (matches ' + b.matchOf + ')' : '');
}

// Texts by bill and kind.
function readTexts_(ss) {
  var t = readTable_(ss, 'BillTexts', ['bill_id', 'kind', 'body', 'source_url', 'source_excerpt', 'lesson_headline', 'lesson_body', 'approval']);
  // A lesson can start with a list dash, which is stored behind an apostrophe.
  function words(r, key) {
    return cellText_(t, r, key).replace(/^'(?=[=+\-@])/, '').replace(/\r\n?/g, '\n');
  }
  var map = Object.create(null);
  t.rows.forEach(function (r) {
    var kind = cellText_(t, r, 'kind').toLowerCase();
    var key = billKey(t.get(r, 'bill_id')) + '|' + kind;
    if (map[key]) {
      map[key].count++;
      map[key].approved = map[key].approved && isApproved_(t, r);
      map[key].rows.push(r);
      return;
    }
    map[key] = {
      kind: kind, headline: words(r, 'lesson_headline'), lesson: words(r, 'lesson_body'), words: words(r, 'bill_words'),
      wordsWhere: words(r, 'bill_words_where'), plain: words(r, 'plain_words'),
      body: cellText_(t, r, 'body'), sourceUrl: cellText_(t, r, 'source_url'), sourceExcerpt: cellText_(t, r, 'source_excerpt'),
      approved: isApproved_(t, r), count: 1, rows: [r]
    };
  });
  return { table: t, map: map };
}

// ---------- sending ----------

function austinNow_() {
  var parts = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH').split(' ');
  return { date: parts[0], hour: Number(parts[1]) };
}

function austinMinute_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm');
}

function sendWindowOpen_() {
  var now = austinNow_();
  return inSendWindow(now.date, now.hour);
}

// ---------- hearings ----------

function readHearings_(ss) {
  var t = readTable_(ss, 'Hearings', ['bill_id', 'chamber', 'committee', 'date', 'time', 'testimony', 'notice_url', 'approval']);
  var tz = ss.getSpreadsheetTimeZone();
  var time = timeReader_(t, tz);
  return t.rows.map(function (r) {
    var chamber = cellText_(t, r, 'chamber').toLowerCase();
    var h = {
      row: r, table: t, key: billKey(t.get(r, 'bill_id')),
      chamber: chamber === 'house' ? 'House' : chamber === 'senate' ? 'Senate' : chamber,
      committee: cellText_(t, r, 'committee'), date: parseDateText(dateText_(t.get(r, 'date'), tz)), time: time(r, 'time'),
      place: cellText_(t, r, 'place'), testimony: cellText_(t, r, 'testimony').toLowerCase(),
      noticeUrl: cellText_(t, r, 'notice_url'), commentUrl: cellText_(t, r, 'comment_url'),
      video: parseYes(t.get(r, 'video')), videoUrl: cellText_(t, r, 'video_url'), later: parseYes(t.get(r, 'starts_later')),
      off: cellText_(t, r, 'state').toLowerCase() === 'off', auto: cellText_(t, r, 'added_by').toLowerCase() === 'auto',
      missed: Number(t.get(r, 'missed')) || 0
    };
    h.problem = hearingProblem(h);
    h.approved = isApproved_(t, r);
    return h;
  }).filter(function (h) { return h.key; });
}

// Rows of one hearing together, soonest first. "bills" are the ones that may be shown and named, from "bills" given.
function groupHearings_(rows, bills) {
  var byKey = billsWithMatches_(bills);
  var groups = Object.create(null), list = [];
  rows.forEach(function (h) {
    if (!h.committee || !h.date || !h.time) return;
    var key = hearingKey(h);
    var g = groups[key];
    if (!g) {
      g = groups[key] = { key: key, chamber: h.chamber, committee: h.committee, date: h.date, time: h.time, everyKey: [], bills: [], offBills: [], invited: false, video: false, later: false, place: '', videoUrl: '', noticeUrl: '', commentUrl: '' };
      list.push(g);
    }
    var bill = byKey[h.key];
    if (h.off) {
      if (h.approved && bill) g.offBills.push(bill);
      return;
    }
    g.everyKey.push(h.key);
    if (!h.approved || h.problem || !bill || g.bills.indexOf(bill) !== -1) return;
    g.bills.push(bill);
    g.invited = g.invited || h.testimony === 'invited';
    g.video = g.video || h.video;
    g.later = g.later || h.later;
    g.videoUrl = g.videoUrl || h.videoUrl;
    g.place = g.place || h.place;
    g.noticeUrl = g.noticeUrl || h.noticeUrl;
    g.commentUrl = g.commentUrl || h.commentUrl;
  });
  list.forEach(function (g) { g.bills.sort(byPriority); });
  return list.sort(function (a, b) { return a.date + a.time + a.key < b.date + b.time + b.key ? -1 : 1; });
}

// ---------- invitations ----------

// Assemblies and Capitol meetups. Dominique writes each one, and it goes once to everyone who wants that kind.
function readInvites_(ss) {
  if (!ss.getSheetByName('Invites')) return [];
  var t = readTable_(ss, 'Invites', ['invite_id', 'kind', 'date', 'time', 'body', 'approval']);
  var tz = ss.getSpreadsheetTimeZone(), time = timeReader_(t, tz), seen = Object.create(null);
  return t.rows.map(function (r) {
    var id = cellText_(t, r, 'invite_id'), kind = cellText_(t, r, 'kind').toLowerCase();
    var it = {
      row: r, table: t, id: id, key: billKey(id), kind: kind, choice: kind === 'assembly' ? 'assemblies' : 'capitol',
      date: parseDateText(dateText_(t.get(r, 'date'), tz)), time: time(r, 'time'), body: cellText_(t, r, 'body'), approved: isApproved_(t, r)
    };
    it.problem = inviteProblem(it) || (seen[it.key] ? 'another row has the same invite_id' : '');
    seen[it.key] = true;
    it.label = (kind === 'assembly' ? "It's Assembly! " : 'Capitol meetup ') + (it.date ? shortDate(it.date) : '') + ' ' + (it.time ? clockTime(it.time) : '') + ', ' + id;
    return it;
  });
}

function menuApproveInvite() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var here = activeRow_(ss, ['Invites'], 'invite_id');
  if (!here) return ui.alert('Click a row on the Invites tab first.');
  function find() { return readInvites_(ss).filter(function (x) { return x.row.row === here.row.row; })[0]; }
  function words(x) { return [x.kind, x.date, x.time, x.body].join('\n'); }
  var it = find();
  if (!it) return ui.alert('Click a row on the Invites tab first.');
  if (it.problem) return ui.alert('This invitation cannot be approved yet: ' + it.problem + '.');
  if (it.date + ' ' + it.time <= austinMinute_()) return ui.alert('That date has already passed, so there is nothing to send.');
  var people = readTable_(ss, 'People', ['person_id', 'status']);
  var count = people.rows.filter(function (r) {
    return cellText_(people, r, 'status').toLowerCase() === 'active' && !isTestRow_(people, r) && textChoices(people.get(r, 'texts')).indexOf(it.choice) !== -1;
  }).length;
  var choice = ui.alert('Are you sure you want to send this invitation?', it.label + '\n\n' + it.body +
    '\n\nPeople who will get it: ' + count + '. It goes out between 10 AM and 8 PM, once to each person who wants ' + (it.kind === 'assembly' ? "It's Assembly! invites." : 'Capitol meetups.'), ui.ButtonSet.YES_NO);
  if (choice !== ui.Button.YES) return ui.alert('Nothing was approved.');
  var message = withLock_(function () {
    var now = find();
    if (!now || now.problem || words(now) !== words(it)) return 'The words changed while you were reading, so nothing was approved. Try again.';
    writeCells_(now.table, now.row.row, [{ approval: 'approved', approved_at: new Date() }]);
    return 'Approved.' + (readSettings_(ss).textsLive ? '' : ' Texts are off, so it waits until texts_live is yes.');
  });
  ui.alert(typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.');
}

// ---------- reading hearing notices ----------

// Returns { code, text }. code 0 means no answer.
function readPage_(url, charset) {
  try {
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    return { code: response.getResponseCode(), text: response.getContentText(charset) };
  } catch (err) {
    return { code: 0, text: '' };
  }
}

// Looks up every posted notice and keeps the Hearings tab matching the ones that name our bills.
// Reads from the Legislature's site without the script lock, so sign-ups still get through.
function checkHearings_(started) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var bills = billsWithMatches_(readBills_(ss).list);
  var summary = { notices: 0, added: 0, changed: 0, off: 0, trouble: [] };
  if (!Object.keys(bills).length) return summary;
  var now = austinMinute_(), today = now.slice(0, 10).replace(/-/g, '');
  var urls = [];
  MEETING_PAGES.forEach(function (page) {
    var got = readPage_(page, 'UTF-8');
    var links = got.code === 200 ? noticeLinks(got.text) : null;
    if (!links) return summary.trouble.push('The upcoming hearings page could not be read: ' + page);
    links.forEach(function (url) {
      // The address holds the committee, then the date.
      var day = /C\w{3}(\d{8})\d+\.HTM$/.exec(url);
      if ((!day || day[1] >= today) && urls.indexOf(url) === -1) urls.push(url);
    });
  });
  // Hearings we already list are checked at their own address, so a page that is briefly empty never looks like a cancellation.
  readHearings_(ss).forEach(function (h) {
    if (h.auto && !h.off && h.date + ' ' + h.time > now && urls.indexOf(h.noticeUrl) === -1) urls.push(h.noticeUrl);
  });

  var notices = Object.create(null);
  for (var i = 0; i < urls.length; i++) {
    if (Date.now() - started >= READ_BUDGET_MS) {
      summary.trouble.push('There were too many notices to read in one run, so some wait for the next check.');
      break;
    }
    var got = readPage_(urls[i], 'windows-1252');
    if (got.code === 404) { notices[urls[i]] = { gone: true }; continue; }
    var notice = got.code === 200 ? parseNotice(got.text, urls[i]) : null;
    if (notice) { notices[urls[i]] = notice; summary.notices++; }
    else if (got.code !== 200) summary.trouble.push('A notice could not be opened: ' + urls[i]);
    else if (/PUBLIC\s+HEARING/i.test(plainText_(got.text).slice(0, 400))) summary.trouble.push('A public hearing notice could not be understood, so check it by hand: ' + urls[i]);
  }

  var done = withLock_(function () { applyNotices_(ss, notices, now, summary); return true; });
  if (done !== true) summary.trouble.push('The Sheet was busy, so hearings wait for the next check.');
  noteTrouble_(summary.trouble);
  return summary;
}

// Call with the lock held.
function applyNotices_(ss, notices, now, summary) {
  var rows = readHearings_(ss), bills = billsWithMatches_(readBills_(ss).list), fresh = [];
  function cells(n) {
    return {
      chamber: n.chamber, committee: n.committee, date: n.date, time: n.time, place: n.place, testimony: n.invited ? 'invited' : 'public',
      comment_url: n.commentUrl, video: n.video ? 'yes' : 'no', video_url: n.videoUrl, starts_later: n.later ? 'yes' : 'no'
    };
  }
  rows.forEach(function (h) {
    if (!h.auto || h.date + ' ' + h.time <= now) return;
    var n = notices[h.noticeUrl];
    if (!n) return;
    if (n.cancelled || n.gone || n.billIds.indexOf(billIdText(h.key)) === -1) {
      if (h.off) return;
      // A notice that says it is cancelled is believed at once. Anything less has to be seen twice.
      var off = n.cancelled || h.missed >= 1;
      writeCells_(h.table, h.row.row, [{ state: off ? 'off' : 'on', missed: h.missed + 1 }]);
      if (off) summary.off++;
      return;
    }
    var want = cells(n), shown = { chamber: h.chamber, committee: h.committee, date: h.date, time: h.time, place: h.place, testimony: h.testimony,
      comment_url: h.commentUrl, video: h.video ? 'yes' : 'no', video_url: h.videoUrl, starts_later: h.later ? 'yes' : 'no' };
    var differs = h.off || Object.keys(want).some(function (k) { return want[k] !== shown[k]; });
    if (differs || h.missed) {
      want.state = 'on';
      want.missed = 0;
      writeCells_(h.table, h.row.row, [want]);
      if (differs) summary.changed++;
    }
  });
  Object.keys(notices).forEach(function (url) {
    var n = notices[url];
    if (n.gone || n.cancelled || n.date + ' ' + n.time <= now) return;
    n.billIds.forEach(function (id) {
      var key = billKey(id);
      if (!bills[key]) return;
      var listed = rows.some(function (h) {
        return h.key === key && ((h.auto && h.noticeUrl === url) || (h.chamber === n.chamber && h.date === n.date && h.time === n.time && !h.off));
      });
      if (listed) return;
      var row = cells(n);
      row.bill_id = id;
      row.notice_url = url;
      row.approval = 'approved';
      row.approved_at = new Date();
      row.state = 'on';
      row.added_by = 'auto';
      row.missed = 0;
      fresh.push(row);
    });
  });
  if (fresh.length) appendRows_(readTable_(ss, 'Hearings', ['bill_id']), fresh);
  summary.added = fresh.length;
  if (summary.added || summary.changed || summary.off) forgetBills_();
}

// One bad check is normal. Three in a row goes on the Problems tab.
function noteTrouble_(trouble) {
  var props = PropertiesService.getScriptProperties();
  if (!trouble.length) {
    props.setProperty('HEARINGS_CHECKED_AT', austinMinute_());
    props.setProperty('HEARINGS_DONE', hearingSlot_());
    props.setProperty('HEARINGS_BAD_CHECKS', '0');
    return;
  }
  var bad = Number(props.getProperty('HEARINGS_BAD_CHECKS') || 0) + 1;
  props.setProperty('HEARINGS_BAD_CHECKS', String(bad));
  if (bad < 3) return;
  withLock_(function () { trouble.forEach(function (t) { reportOnce_('hearings check', t); }); });
}

function menuCheckHearings() {
  var s = checkHearings_(Date.now());
  SpreadsheetApp.getUi().alert('Read ' + s.notices + ' public hearing notices on the Legislature\'s site.\n\n' +
    'Added for our bills: ' + s.added + '. Changed: ' + s.changed + '. Off the schedule: ' + s.off + '.' +
    (s.trouble.length ? '\n\nTrouble:\n- ' + s.trouble.join('\n- ') : ''));
}

// ---------- sending ----------

function readHistory_(sends) {
  var history = Object.create(null);
  sends.rows.forEach(function (r) {
    var id = cellText_(sends, r, 'person_id');
    var at = sends.get(r, 'at');
    (history[id] = history[id] || []).push({
      key: billKey(sends.get(r, 'bill_id')), kind: cellText_(sends, r, 'kind').toLowerCase(),
      // "stopped" means Twilio refused it, so they never got it.
      had: cellText_(sends, r, 'status').toLowerCase() !== 'stopped',
      date: dateText_(at, TIME_ZONE), stamp: isDate_(at) ? at.getTime() : String(at)
    });
  });
  return history;
}

function idsForPhone_(consent, phone) {
  var ids = Object.create(null);
  consent.rows.forEach(function (r) {
    if (samePhone_(consent.get(r, 'phone_e164'), phone)) ids[cellText_(consent, r, 'person_id')] = true;
  });
  return ids;
}

// What a person has had, by bill and then kind.
function hadByBill_(history, ids) {
  var had = Object.create(null);
  Object.keys(ids).forEach(function (id) {
    (history[id] || []).forEach(function (s) { if (s.had) (had[s.key] = had[s.key] || Object.create(null))[s.kind] = true; });
  });
  return had;
}

// Everything a number was sent in an Austin calendar month. A row with no readable date counts, to stay on the safe side.
function sentInMonth_(history, log, phone, month) {
  var count = 0, alerts = Object.create(null);
  history.forEach(function (s) {
    if (!s.had || (/^\d{4}-/.test(s.date) && s.date.slice(0, 7) !== month)) return;
    // One alert leaves a row for each bill it names, all with the same time.
    if (s.kind.indexOf('hearing ') === 0 || s.kind === FINISHED) alerts[s.kind + '@' + s.stamp] = true;
    else count++;
  });
  log.rows.forEach(function (r) {
    var body = String(log.get(r, 'body'));
    var status = String(log.get(r, 'status'));
    // A network error may still have gone out. An answer from Twilio with an error did not.
    if (body.indexOf('Hi ') !== 0 || body.indexOf("it's " + ORG_NAME) === -1) return;
    if (status.indexOf('error') === 0 && status !== 'error network') return;
    if (!samePhone_(log.get(r, 'phone_e164'), phone)) return;
    if (dateText_(log.get(r, 'at'), TIME_ZONE).slice(0, 7) === month) count++;
  });
  return count + Object.keys(alerts).length;
}

// Reads the tabs fresh and works out what each phone number has had and may still get, as of "date".
// Everything is matched by id and number, never by row, so sorting a tab changes nothing.
function planSends_(ss, date, onlyPhone) {
  var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'status', 'topics', 'source']);
  var bills = readBills_(ss).list;
  var texts = readTexts_(ss).map;
  var sends = readTable_(ss, 'Sends', ['person_id', 'bill_id', 'kind', 'status', 'at']);
  var consent = readTable_(ss, 'Consent', ['person_id', 'phone_e164']);
  var log = readTable_(ss, 'TextLog', ['phone_e164', 'body', 'status', 'at']);
  var history = readHistory_(sends);
  var hearings = groupHearings_(readHearings_(ss), bills.filter(function (b) { return b.approved; }));
  var siteUrl = readSettings_(ss).siteUrl;
  var now = austinMinute_();
  var invites = readInvites_(ss).filter(function (it) { return it.approved && !it.problem && it.date + ' ' + it.time > now; });

  var blockedIds = Object.create(null), byPhone = Object.create(null), phones = [];
  people.rows.forEach(function (r) {
    var id = cellText_(people, r, 'person_id');
    var active = cellText_(people, r, 'status').toLowerCase() === 'active';
    if (id && !active) blockedIds[id] = true;
    var phone = normalizePhone(String(people.get(r, 'phone_e164')));
    if (!phone) return;
    if (!byPhone[phone]) { byPhone[phone] = []; phones.push(phone); }
    byPhone[phone].push({ row: r, id: id, active: active, test: isTestRow_(people, r) });
  });

  var plan = [];
  phones.forEach(function (phone) {
    if (onlyPhone && phone !== onlyPhone) return;
    var rows = byPhone[phone];
    // Any doubt about a number means no text: not active anywhere, a test row, or no id to record against.
    if (!rows.every(function (x) { return x.active && !x.test && x.id && !blockedIds[x.id]; })) return;
    // Earlier ids of this number count too, in case a People row was deleted.
    var ids = idsForPhone_(consent, phone);
    rows.forEach(function (x) { ids[x.id] = true; });
    var mine = [];
    Object.keys(ids).forEach(function (id) { mine = mine.concat(history[id] || []); });

    var had = hadByBill_(history, ids), lessonThatDay = false, lessonsThisMonth = 0;
    mine.forEach(function (s) {
      var isLesson = TEXT_KINDS.indexOf(s.kind) !== -1;
      if (s.date === date && (isLesson || s.kind === FINISHED)) lessonThatDay = true;
      // A row with no readable date counts, to stay on the safe side.
      if (isLesson && s.had && (!/^\d{4}-/.test(s.date) || s.date.slice(0, 7) === date.slice(0, 7))) lessonsThisMonth++;
    });
    var first = rows[0].row;
    var topics = splitList(people.get(first, 'topics')).map(function (t) { return t.toLowerCase(); });
    var cell = people.get(first, 'bills');
    var following = followedBills(topics, readPicks(cell), bills, had, readLimits(cell));
    // Alerts also keep coming for the bills they finished.
    function follows(b) {
      var taught = b.matchOf ? billKey(b.matchOf) : b.key;
      return isFinished({ key: taught }, had) || following.some(function (f) { return f.key === taught || f.key === b.key; });
    }
    var wants = textChoices(people.get(first, 'texts'));
    function on(choice) { return wants.indexOf(choice) !== -1; }
    var alerts = [];
    invites.forEach(function (it) {
      if (!on(it.choice) || (had[it.key] && had[it.key].invite)) return;
      alerts.push({ hearing: 'invite|' + it.key, kind: 'invite', billIds: [it.id], keys: [it.key], body: it.body, problem: '', label: it.label });
    });
    if (on('hearings')) hearings.forEach(function (g) {
      if (g.date + ' ' + g.time <= now) return;
      // Only people who were told about it hear that it is off.
      var told = hearingKind(g), offKind = 'hearing off ' + g.date + ' ' + g.time;
      var off = g.offBills.filter(function (b) { return had[b.key] && had[b.key][told] && !had[b.key][offKind]; });
      if (off.length) {
        alerts.push({
          hearing: 'off|' + g.key, kind: offKind, billIds: off.map(function (b) { return billIdText(b.id); }), keys: off.map(function (b) { return b.key; }),
          body: hearingOffText(g, off.map(spokenId_)), problem: '',
          label: 'Off the schedule: ' + shortDate(g.date) + ' ' + clockTime(g.time) + ', ' + g.chamber + ' ' + g.committee
        });
      }
      var named = g.bills.filter(follows);
      var kind = hearingKind(g);
      // One text a hearing, even if another bill is added to it later.
      if (!named.length || g.everyKey.some(function (k) { return had[k] && had[k][kind]; })) return;
      var ids = named.map(function (b) { return billIdText(b.id); });
      var body = hearingAlertText(g, named.map(spokenId_), siteUrl);
      alerts.push({
        hearing: g.key, kind: kind, billIds: ids, keys: named.map(function (b) { return b.key; }), body: body,
        label: shortDate(g.date) + ' ' + clockTime(g.time) + ', ' + g.chamber + ' ' + g.committee,
        problem: body.length >= TEXT_LIMIT ? 'the alert is ' + body.length + ' characters. Shorten the place' : ''
      });
    });
    var choice = lessonThatDay || !on('lessons') ? null : chooseText(topics, following, texts, had, siteUrl);
    var resting = Boolean(choice && lessonsThisMonth >= EDUCATION_LIMIT);
    if (!choice && !lessonThatDay && on('lessons')) choice = finishedText(following, had, siteUrl);
    plan.push({
      phone: phone, personId: rows[0].id,
      name: cellText_(people, first, 'first_name') + ' ' + cellText_(people, first, 'last_initial'),
      full: sentInMonth_(mine, log, phone, date.slice(0, 7)) >= MONTH_LIMIT,
      lessonDone: lessonThatDay,
      lessonsOff: !on('lessons'),
      choice: resting ? null : choice,
      resting: resting,
      alerts: alerts
    });
  });
  return { entries: plan, sends: sends };
}

// Notices are read twice a day, at these Austin hours. The Senate can post a hearing one day ahead, so once is not enough.
var HEARING_HOURS = [9, 16];

// The check that should have happened by now, such as "2027-02-09 16", or ''.
function hearingSlot_() {
  var now = austinNow_();
  var passed = HEARING_HOURS.filter(function (h) { return h <= now.hour; });
  return passed.length ? now.date + ' ' + passed[passed.length - 1] : '';
}

// A check that fails is tried again on the next two runs.
function hearingsDue_() {
  var slot = hearingSlot_();
  var props = PropertiesService.getScriptProperties();
  if (!slot || props.getProperty('HEARINGS_DONE') === slot) return false;
  var last = String(props.getProperty('HEARINGS_TRIES') || '').split('#');
  var count = last[0] === slot ? Number(last[1]) || 0 : 0;
  if (count >= 3) return false;
  props.setProperty('HEARINGS_TRIES', slot + '#' + (count + 1));
  return true;
}

// Run by the hourly trigger.
function hourlyTick() {
  var started = Date.now();
  try {
    // Notices can be posted any day. Checked first, so a new one goes out in the same run.
    if (hearingsDue_()) checkHearings_(started);
  } catch (err) {
    addProblem_('hearings check', '', err);
  }
  try {
    sendDueTexts_(started);
  } catch (err) {
    addProblem_('hourlyTick', '', err);
  }
}

function sendDueTexts_(started) {
  var now = austinNow_();
  var lessons = inSendWindow(now.date, now.hour);
  if (!lessons && !inAlertWindow(now.hour)) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!readSettings_(ss).textsLive) return;
  // Without this, everyone's text would be marked failed and lost.
  if (!twilioKeys_()) {
    withLock_(function () { reportOnce_('send', 'Texts are live but the Twilio details are missing, so nothing was sent.'); });
    return;
  }

  var entries = planSends_(ss, now.date).entries;
  reportBroken_(ss, entries, lessons);

  // Alerts first: a hearing cannot wait, and a lesson can.
  var jobs = [];
  entries.forEach(function (e) {
    if (e.full) return;
    e.alerts.forEach(function (a) { if (!a.problem) jobs.push({ phone: e.phone, hearing: a.hearing }); });
  });
  if (lessons) {
    entries.forEach(function (e) {
      if (!e.full && e.choice && !e.choice.wait) jobs.push({ phone: e.phone });
    });
  }

  var failures = 0;
  for (var i = 0; i < jobs.length; i++) {
    if (Date.now() - started >= SEND_BUDGET_MS) break;
    var claim = withLock_(function () { return claimSend_(ss, jobs[i]); });
    // A busy Sheet or texts turned off: the next hour carries on.
    if (claim && (claim.ok === false || claim.stop)) break;
    if (!claim) continue;
    // Sent without the lock, so sign-ups still get through.
    var result = twilioSend_(claim.phone, claim.body);
    finishSend_(ss, claim, result);
    var failed = result.status.indexOf('error') === 0 && result.status !== STOPPED_STATUS;
    failures = failed ? failures + 1 : 0;
    // A broken account would otherwise use up everyone's text.
    if (failures >= MAX_FAILURES_IN_A_ROW || result.http === 401) break;
  }
}

function reportBroken_(ss, entries, lessons) {
  var texts = [], hearings = [];
  entries.forEach(function (e) {
    if (lessons && e.choice && e.choice.wait === 'rule') {
      texts.push(e.choice.billId + ' ' + e.choice.kind + ' does not send: ' + e.choice.problem + '.');
    }
    e.alerts.forEach(function (a) { if (a.problem) hearings.push(a.label + ' does not send: ' + a.problem + '.'); });
  });
  readInvites_(ss).forEach(function (it) {
    if (it.approved && it.problem) withLock_(function () { reportOnce_('invite', 'The invitation ' + it.id + ' does not send: ' + it.problem + '.'); });
  });
  readHearings_(ss).forEach(function (h) {
    if (h.approved && h.problem) hearings.push('A hearing for ' + billIdText(h.key) + ' does not show or send: ' + h.problem + '.');
  });
  if (!texts.length && !hearings.length) return;
  withLock_(function () {
    texts.forEach(function (m) { reportOnce_('bill text', m); });
    hearings.forEach(function (m) { reportOnce_('hearing', m); });
  });
}

// Call with the lock held. Writes the "sending" rows before anything goes out, so a crash can never cause a second copy.
function claimSend_(ss, job) {
  if (!readSettings_(ss).textsLive) return { stop: true };
  var now = austinNow_();
  if (job.hearing ? !inAlertWindow(now.hour) : !inSendWindow(now.date, now.hour)) return null;
  var plan = planSends_(ss, now.date, job.phone);
  var entry = plan.entries[0];
  if (!entry || entry.full) return null;
  var what;
  if (job.hearing) {
    var alert = entry.alerts.filter(function (a) { return a.hearing === job.hearing && !a.problem; })[0];
    if (!alert) return null;
    what = { keys: alert.keys, billIds: alert.billIds, kind: alert.kind, body: alert.body };
  } else {
    var c = entry.choice;
    if (!c || c.wait) return null;
    what = { keys: c.keys || [c.key], billIds: c.billIds || [c.billId], kind: c.kind, body: c.body };
  }
  var at = new Date();
  appendRows_(plan.sends, what.billIds.map(function (id) {
    return { person_id: entry.personId, bill_id: id, kind: what.kind, status: 'sending', at: at };
  }));
  SpreadsheetApp.flush();
  return { phone: entry.phone, personId: entry.personId, keys: what.keys, kind: what.kind, body: what.body };
}

function finishSend_(ss, claim, result) {
  function record() {
    var status = result.status === STOPPED_STATUS ? 'stopped' : result.status.indexOf('error') === 0 ? 'failed' : 'sent';
    // The rows are found again, since the tab may have been sorted meanwhile.
    var sends = readTable_(ss, 'Sends', ['person_id', 'bill_id', 'kind', 'status']);
    sends.rows.forEach(function (r) {
      if (cellText_(sends, r, 'person_id') === claim.personId && claim.keys.indexOf(billKey(sends.get(r, 'bill_id'))) !== -1 &&
          cellText_(sends, r, 'kind') === claim.kind && cellText_(sends, r, 'status') === 'sending') {
        writeCells_(sends, r.row, [{ status: status }]);
      }
    });
    if (status === 'stopped') optOut_(ss, claim.phone, claim.personId);
    recordText_(ss, claim.phone, claim.body, claim.personId, result);
    return true;
  }
  // The text has already gone, so record it even if the lock cannot be had.
  if (withLock_(record) !== true) record();
}

// Adds a Problems row unless the same one is still open.
function reportOnce_(where, message) {
  try {
    var t = readTable_(SpreadsheetApp.getActiveSpreadsheet(), 'Problems', ['where', 'what_happened', 'fixed']);
    var open = t.rows.some(function (r) {
      return cellText_(t, r, 'where') === where && cellText_(t, r, 'what_happened') === message.slice(0, 300) && !cellText_(t, r, 'fixed');
    });
    if (!open) addProblem_(where, '', new Error(message), true);
  } catch (ignored) {}
}

// ---------- sheet access ----------

function readTable_(ss, name, needed) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('Missing tab ' + name + '. Run Finish setup.');
  var range = sheet.getDataRange();
  var values = range.getValues();
  var col = Object.create(null);
  values[0].forEach(function (h, i) {
    var key = String(h).trim();
    if (key && col[key] === undefined) col[key] = i;
  });
  (needed || []).forEach(function (h) {
    if (col[h] === undefined) throw new Error('Missing column ' + h + ' on ' + name + '. Run Finish setup.');
  });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    if (values[i].some(function (v) { return v !== ''; })) rows.push({ row: i + 1, v: values[i] });
  }
  return {
    sheet: sheet, range: range, col: col, rows: rows,
    get: function (r, key) { return col[key] === undefined ? '' : r.v[col[key]]; }
  };
}

// Writes only the named columns, in blocks, so the owner's extra columns are never overwritten.
function writeCells_(table, firstRow, objects) {
  var keys = Object.keys(objects[0]).filter(function (k) { return table.col[k] !== undefined; });
  Object.keys(objects[objects.length - 1]).forEach(function (k) {
    if (table.col[k] !== undefined && keys.indexOf(k) === -1) keys.push(k);
  });
  keys.sort(function (a, b) { return table.col[a] - table.col[b]; });
  var i = 0;
  while (i < keys.length) {
    var j = i + 1;
    var isText = TEXT_COLUMNS.indexOf(keys[i]) !== -1;
    while (j < keys.length && table.col[keys[j]] === table.col[keys[j - 1]] + 1 &&
           (TEXT_COLUMNS.indexOf(keys[j]) !== -1) === isText) j++;
    var block = keys.slice(i, j);
    var range = table.sheet.getRange(firstRow, table.col[keys[i]] + 1, objects.length, block.length);
    if (isText) range.setNumberFormat('@');
    range.setValues(objects.map(function (o) {
      return block.map(function (k) { return o[k] === undefined ? '' : safeCell(o[k]); });
    }));
    i = j;
  }
}

// Returns the first new row number.
function appendRows_(table, objects) {
  var first = table.sheet.getLastRow() + 1;
  var short = first + objects.length - 1 - table.sheet.getMaxRows();
  if (short > 0) table.sheet.insertRowsAfter(table.sheet.getMaxRows(), short);
  writeCells_(table, first, objects);
  return first;
}

function readSettings_(ss) {
  var t = readTable_(ss, 'Settings', ['key', 'value']);
  var map = Object.create(null);
  t.rows.forEach(function (r) { map[String(t.get(r, 'key')).trim().toLowerCase()] = t.get(r, 'value'); });
  return {
    textsLive: parseYes(map.texts_live),
    requireEmail: parseYes(map.require_email),
    visitsOpen: parseYes(map.visits_open),
    siteUrl: String(map.site_url || '').trim() || DEFAULT_SITE_URL,
    calendarId: String(map.calendar_id || '').trim(),
    helpEmail: String(map.help_email || '').trim()
  };
}

function isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]';
}

// A Sheet Date means midnight in the Sheet's own zone, so it is formatted in that zone.
function dateText_(v, tz) {
  if (isDate_(v)) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  var s = String(v).trim();
  return parseDateText(s) || s;
}

// Reads a time cell in whatever shape the Sheet holds it.
function timeReader_(t, tz) {
  var shown = null;
  return function (r, key) {
    var v = t.get(r, key);
    if (isDate_(v)) {
      // Time-only cells are dated 1899, where zone math drifts by minutes. The shown text is exact.
      if (!shown) shown = t.range.getDisplayValues();
      return parseTimeText(shown[r.row - 1][t.col[key]]) || Utilities.formatDate(v, tz, 'HH:mm');
    }
    if (typeof v === 'number') {
      var minutes = Math.round((v % 1) * 1440);
      return parseTimeText(Math.floor(minutes / 60) + ':' + ('0' + minutes % 60).slice(-2));
    }
    return parseTimeText(v);
  };
}

function readVisits_(ss) {
  var t = readTable_(ss, 'Visits', ['visit_id', 'date', 'type', 'start_time', 'end_time', 'seat_limit', 'status']);
  var tz = ss.getSpreadsheetTimeZone();
  var timeText = timeReader_(t, tz);
  return t.rows.map(function (r) {
    var date = parseDateText(dateText_(t.get(r, 'date'), tz));
    var limitText = String(t.get(r, 'seat_limit')).trim();
    var limit = limitText === '' || isNaN(Number(limitText)) ? null : Number(limitText);
    return {
      id: dateText_(t.get(r, 'visit_id'), tz) || date,
      date: date,
      type: String(t.get(r, 'type')).trim(),
      start: timeText(r, 'start_time'),
      end: timeText(r, 'end_time'),
      meetingPoint: String(t.get(r, 'meeting_point')).trim(),
      status: String(t.get(r, 'status')).trim().toLowerCase(),
      limit: limit
    };
  }).filter(function (v) { return v.date && v.start && v.end; })
    .sort(function (a, b) { return a.date + a.start < b.date + b.start ? -1 : 1; });
}

function publicVisit_(v) {
  return { id: v.id, date: v.date, type: v.type, start: v.start, end: v.end };
}

function isOpen_(visit, today) {
  return visit.status === 'open' && visit.date >= today;
}

function today_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
}

function chicagoTime_(date, time) {
  return Utilities.parseDate(date + ' ' + time, TIME_ZONE, 'yyyy-MM-dd HH:mm');
}

function hasSeat_(state) {
  return SEAT_STATES.indexOf(String(state).trim().toLowerCase()) !== -1;
}

function seatCounts_(roster, ss) {
  var tz = ss.getSpreadsheetTimeZone();
  var counts = Object.create(null);
  roster.rows.forEach(function (r) {
    if (!hasSeat_(roster.get(r, 'state'))) return;
    var id = dateText_(roster.get(r, 'visit_id'), tz);
    counts[id] = (counts[id] || 0) + 1;
  });
  return counts;
}

// The owner may have retyped a number in another shape.
function samePhone_(cell, phone) {
  return normalizePhone(String(cell)) === phone;
}

// Never throws: a broken Problems tab must not break a sign-up.
function addProblem_(where, personId, err, alreadySafe) {
  try {
    var message = (err && err.message) || String(err);
    appendRows_(readTable_(SpreadsheetApp.getActiveSpreadsheet(), 'Problems', ['what_happened']), [{
      at: new Date(), where: where, person_id: personId,
      what_happened: alreadySafe ? String(message).slice(0, 300) : scrubMessage(message)
    }]);
  } catch (ignored) {}
}

// ---------- menu and setup ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('AI Policy')
    .addItem('Finish setup', 'menuFinishSetup')
    .addItem('Add bills to review', 'menuAddBills')
    .addItem('Review the bills', 'menuReview')
    .addItem('Approve the bill on this row', 'menuApproveBill')
    .addItem('Approve the invitation on this row', 'menuApproveInvite')
    .addItem('Text me the message on this row', 'menuTextMe')
    .addItem('Show what sends next', 'menuShowNext')
    .addItem('Check for hearings now', 'menuCheckHearings')
    .addItem('Send me a test sign-up', 'menuTestSignup')
    .addItem('Remove test sign-ups', 'menuRemoveTests')
    .addToUi();
}

function menuFinishSetup() {
  SpreadsheetApp.getUi().alert(setup());
}

// Safe to run again: it only adds what is missing.
function setup() {
  var message = withLock_(setupLocked_);
  return typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.';
}

function setupLocked_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSpreadsheetTimeZone() !== TIME_ZONE) ss.setSpreadsheetTimeZone(TIME_ZONE);
  TABS.forEach(function (tab) { setupTab_(ss, tab); });

  var settings = readTable_(ss, 'Settings', ['key', 'value']);
  var have = settings.rows.map(function (r) { return String(settings.get(r, 'key')).trim().toLowerCase(); });
  var missingSettings = SETTINGS_DEFAULTS.filter(function (s) { return have.indexOf(s[0]) === -1; });
  if (missingSettings.length) {
    appendRows_(settings, missingSettings.map(function (s) { return { key: s[0], value: s[1], what_it_does: s[2] }; }));
  }

  var visits = readTable_(ss, 'Visits', ['visit_id', 'date']);
  if (!visits.rows.length && readSettings_(ss).visitsOpen) appendRows_(visits, seedVisits());

  var ready = ['All tabs and columns are in place.'];
  var missing = [];
  var now = readSettings_(ss);
  try {
    if (setupTrigger_()) ready.push('The hourly send check was turned on.');
    else ready.push('The hourly send check is on.');
  } catch (err) {
    addProblem_('setup', '', err);
    missing.push('The hourly send check could not be turned on, so no bill texts will go out. See the Problems tab.');
  }

  var bills = readBills_(ss).list;
  var approved = bills.filter(function (b) { return b.approved; }).length;
  var held = bills.filter(function (b) { return b.approval === 'hold'; }).length;
  ready.push('Bills approved: ' + approved + '. Waiting for review: ' + (bills.length - approved - held) + '.' + (held ? ' On hold: ' + held + '.' : ''));

  if (now.visitsOpen) setupVisits_(ss, ready, missing);
  else ready.push('Capitol visit sign-up is closed (visits_open is no).');
  if (!now.helpEmail) missing.push('help_email is blank on the Settings tab.');
  var props = PropertiesService.getScriptProperties();
  var noTwilio = ['TWILIO_SID', 'TWILIO_TOKEN', 'TWILIO_FROM'].filter(function (k) { return !props.getProperty(k); });
  if (noTwilio.length) missing.push('Script Properties not set: ' + noTwilio.join(', ') + ' (needed before texts go live).');
  else ready.push('Twilio details are saved.');
  ready.push(now.textsLive ? 'Texts are live.' : 'Texts are off. Confirmations go by email.');

  return 'Ready:\n- ' + ready.join('\n- ') + '\n\nStill missing:\n- ' + (missing.length ? missing.join('\n- ') : 'Nothing.');
}

// Returns true when it had to create the trigger.
function setupTrigger_() {
  var there = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'hourlyTick'; });
  if (there) return false;
  ScriptApp.newTrigger('hourlyTick').timeBased().everyHours(1).create();
  return true;
}

function setupVisits_(ss, ready, missing) {
  try {
    setupCalendar_(ss);
    ready.push('The "' + CALENDAR_NAME + '" calendar is connected.');
  } catch (err) {
    addProblem_('setup', '', err);
    missing.push('The calendar could not be connected. If the script is not allowed to use it, add ' +
      '"https://www.googleapis.com/auth/calendar" to oauthScopes in appsscript.json, then run Finish setup again. See the Problems tab.');
  }
  var today = today_();
  var open = readVisits_(ss).filter(function (v) { return isOpen_(v, today); });
  if (open.length) ready.push(open.length + ' visit dates are open.');
  else missing.push('No visit dates are open.');
  var noPlace = open.filter(function (v) { return !v.meetingPoint; }).length;
  if (noPlace) missing.push('Meeting point is blank for ' + noPlace + ' open dates.');
}

function setupTab_(ss, tab) {
  var sheet = ss.getSheetByName(tab.name) || ss.insertSheet(tab.name);
  var width = sheet.getLastColumn();
  var headers = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
  var add = tab.headers.filter(function (h) { return headers.indexOf(h) === -1; });
  if (add.length) {
    var short = width + add.length - sheet.getMaxColumns();
    if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
    sheet.getRange(1, width + 1, 1, add.length).setValues([add]);
    headers = headers.concat(add);
  }
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  if (sheet.getFrozenRows() < 1) sheet.setFrozenRows(1);

  var rows = sheet.getMaxRows() - 1;
  var tz = ss.getSpreadsheetTimeZone();
  headers.forEach(function (h, i) {
    if (TEXT_COLUMNS.indexOf(h) === -1 || rows < 1) return;
    var range = sheet.getRange(2, i + 1, rows, 1);
    // Turning a date cell into plain text would leave a bare number, so rewrite those as words first.
    var last = sheet.getLastRow() - 1;
    var fixes = [];
    if (last > 0 && ['visit_id', 'date', 'start_time', 'end_time', 'time'].indexOf(h) !== -1) {
      var block = sheet.getRange(2, i + 1, last, 1);
      var values = block.getValues();
      if (values.some(function (v) { return isDate_(v[0]); })) {
        var shown = block.getDisplayValues();
        values.forEach(function (v, n) {
          if (!isDate_(v[0])) return;
          var isTime = h === 'start_time' || h === 'end_time' || h === 'time';
          var text = isTime ? parseTimeText(shown[n][0]) || Utilities.formatDate(v[0], tz, 'HH:mm') : dateText_(v[0], tz);
          fixes.push({ row: n + 2, text: text });
        });
      }
    }
    range.setNumberFormat('@');
    fixes.forEach(function (f) { sheet.getRange(f.row, i + 1).setValue(f.text); });
  });
}

function setupCalendar_(ss) {
  var settings = readTable_(ss, 'Settings', ['key', 'value']);
  var row = settings.rows.filter(function (r) { return String(settings.get(r, 'key')).trim().toLowerCase() === 'calendar_id'; })[0];
  var id = String(settings.get(row, 'value')).trim();
  if (id && CalendarApp.getCalendarById(id)) return;
  var calendar = CalendarApp.getOwnedCalendarsByName(CALENDAR_NAME)[0] ||
    CalendarApp.createCalendar(CALENDAR_NAME, { timeZone: TIME_ZONE });
  writeCells_(settings, row.row, [{ value: calendar.getId() }]);
}

function menuTestSignup() {
  var ui = SpreadsheetApp.getUi();
  var email = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var result = withLock_(function () {
    var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'source']);
    var real = people.rows.some(function (r) {
      return samePhone_(people.get(r, 'phone_e164'), TEST_PHONE) && !isTestRow_(people, r);
    });
    if (real) return { message: 'A real person on the People tab has the test number, so no test was made.' };
    var settings = readSettings_(ss);
    var open = settings.visitsOpen ? listVisits_().visits : [];
    if (settings.visitsOpen && !open.length) return { message: 'No visit dates are open, so there is nothing to sign up for.' };
    var checked = validateSignup({
      requestId: Utilities.getUuid(), firstName: 'Test', lastInitial: 'T', phone: TEST_PHONE, email: email,
      topics: [TOPICS[0].id], speakMode: 'either', visitIds: open.length ? [open[0].id] : [],
      consent: true, consentVersion: CONSENT_VERSION
    }, false, settings.visitsOpen);
    if (checked.error) return { message: 'The test could not run: ' + checked.error.error + '.' };
    return { answer: saveSignup_(ss, settings, checked.value, true), date: open.length ? open[0].date : '' };
  });
  if (result.message) return ui.alert(result.message);
  if (!result.answer) return ui.alert('The Sheet is busy. Try again in a minute.');
  if (!result.answer.ok) return ui.alert('The test did not save: ' + result.answer.error + '.');
  var mailLine = !email ? '- Your email could not be read, so no email was sent.\n'
    : result.date ? '- A confirmation email and a calendar invite at your own address. A repeat test sends no new invite.\n'
      : '- A confirmation email at your own address.\n';
  ui.alert('Test sign-up saved' + (result.date ? ' for ' + shortDate(result.date) : '') + '.\n\nLook for:\n' +
    '- A row on People (source test) and Consent' + (result.date ? ', and Roster' : '') + '.\n' +
    mailLine +
    '- Nothing new on the Problems tab.\n- No text is sent to the made-up test number.\n\n' +
    'When you are done, choose Remove test sign-ups.');
}

// ---------- bill menu ----------

function menuAddBills() {
  var newest = newestBills_();
  var message = !newest.list.length
    ? 'The bills could not be loaded (' + newest.problem + '). Try again in a few minutes.'
    : withLock_(function () { return addBills_(newest.list); });
  if (typeof message !== 'string') message = 'The Sheet is busy. Try again in a minute.';
  else if (newest.list.length && newest.problem) message += '\n\nThe newest copy could not be reached (' + newest.problem + '), so this used the copy saved in the script.';
  SpreadsheetApp.getUi().alert(message);
}

// The bills as they stand in the project's own repository, so new wording never has to be pasted.
// They are checked first, and everything new still waits for approval. The pasted copy is the spare.
var BILLS_URL = 'https://raw.githubusercontent.com/IDCollective/policy-education-app/main/backend/bills/bills.json';
function newestBills_() {
  var problem = '';
  try {
    var response = UrlFetchApp.fetch(BILLS_URL, { muteHttpExceptions: true });
    if (response.getResponseCode() === 200) {
      var list = JSON.parse(response.getContentText());
      var wrong = checkBillSeed(list);
      if (list.length && !wrong.length) return { list: list, problem: '' };
      problem = wrong[0] || 'the list is empty';
    } else problem = 'error ' + response.getResponseCode();
  } catch (err) {
    problem = 'no connection';
  }
  return { list: typeof BILL_SEED === 'undefined' ? [] : BILL_SEED, problem: problem };
}

// Call with the lock held. Approved words are replaced only by a newer text_version.
function addBills_(seed) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var added = 0, replaced = 0, kept = 0, yours = [];
  // Read once and added in one go. A long list row by row would run past Google's six minutes.
  var bills = readBills_(ss), texts = readTexts_(ss);
  var newBills = [], newTexts = [];
  seed.forEach(function (bill) {
    var old = bills.byKey[billKey(bill.bill_id)];
    var replace = Boolean(old) && newerVersion(bill.text_version, old.version);
    if (replace && hasEdits_(bills, texts, old)) {
      yours.push(old.id);
      replace = false;
    }
    putTexts_(texts, bill, replace || !old, newTexts);
    var row = {
      bill_id: bill.bill_id, topic: bill.topics.join(', '), priority: bill.priority, title_plain: bill.title_plain,
      summary_plain: bill.summary_plain, who_it_affects_plain: bill.who_it_affects_plain, author_plain: bill.author_plain,
      status_plain: bill.status_plain, bill_url: bill.bill_url, history_url: bill.history_url,
      text_version: String(bill.text_version), matches: (bill.matches || []).join(', ')
    };
    if (!old) {
      row.approval = 'needs review';
      newBills.push(row);
      added++;
    } else if (replace) {
      delete row.bill_id;
      old.rows.forEach(function (r) {
        writeCells_(bills.table, r.row, [{ approval: 'needs review', approved_at: '' }]);
        writeCells_(bills.table, r.row, [row]);
      });
      replaced++;
    } else {
      old.rows.forEach(function (r) { writeCells_(bills.table, r.row, [{ priority: bill.priority, matches: row.matches }]); });
      kept++;
    }
  });
  // Texts are written before the bill rows, so a run that stops halfway is finished by the next one.
  if (newTexts.length) appendRows_(texts.table, newTexts);
  if (newBills.length) appendRows_(bills.table, newBills);
  var answered = saveReplies_(ss, seed);
  forgetBills_();
  return 'Added ' + added + ' new bill(s). Updated words on ' + replaced + '. Left ' + kept + ' as they were, apart from priority and matching bills.\n\n' +
    (yours.length ? 'These have newer words, and were left alone because you changed the wording yourself: ' + yours.join(', ') + '.\n\n' : '') +
    (answered ? 'Suggestions of yours with a new answer: ' + answered + '.\n\n' : '') +
    'New and updated bills need review. Choose AI Policy, then Review the bills.';
}

function hasEdits_(bills, texts, bill) {
  return bill.rows.some(function (r) { return cellText_(bills.table, r, 'note') === EDITED_NOTE; }) || TEXT_KINDS.some(function (kind) {
    var t = texts.map[bill.key + '|' + kind];
    return t && t.rows.some(function (r) { return cellText_(texts.table, r, 'note') === EDITED_NOTE; });
  });
}

// New rows go on "fresh" for the caller to add.
function putTexts_(texts, bill, replace, fresh) {
  TEXT_KINDS.forEach(function (kind) {
    var old = texts.map[billKey(bill.bill_id) + '|' + kind];
    if (old && !replace) return;
    var t = bill.texts[kind];
    var words = {
      body: t.body, source_url: t.source_url, source_excerpt: t.source_excerpt, lesson_headline: t.lesson_headline,
      lesson_body: t.lesson_body, bill_words: t.bill_words || '', bill_words_where: t.bill_words_where || '', plain_words: t.plain_words || ''
    };
    if (!old) {
      words.bill_id = bill.bill_id;
      words.kind = kind;
      words.approval = 'needs review';
      fresh.push(words);
      return;
    }
    old.rows.forEach(function (r) {
      // Unapprove first, so new words are never live under an old approval.
      writeCells_(texts.table, r.row, [{ approval: 'needs review', approved_at: '' }]);
      writeCells_(texts.table, r.row, [words]);
    });
  });
}

// The row the owner clicked, if it is on one of the named tabs.
function activeRow_(ss, names, idColumn) {
  idColumn = idColumn || 'bill_id';
  var range = SpreadsheetApp.getActiveRange();
  var name = range ? range.getSheet().getName() : '';
  if (names.indexOf(name) === -1) return null;
  if (name === 'Invites') idColumn = 'invite_id';
  var table = readTable_(ss, name, [idColumn]);
  var row = table.rows.filter(function (r) { return r.row === range.getRow(); })[0];
  return row && cellText_(table, row, idColumn) ? { table: table, row: row } : null;
}

function loadReview_(ss) {
  return { bills: readBills_(ss), texts: readTexts_(ss), siteUrl: readSettings_(ss).siteUrl };
}

// Call with the lock held. Sets the approval on a bill and its five days together.
function markBill_(shown, approval) {
  TEXT_KINDS.forEach(function (kind) {
    var t = shown.texts.map[shown.bill.key + '|' + kind];
    if (t) writeCells_(shown.texts.table, t.rows[0].row, [approval]);
  });
  writeCells_(shown.bills.table, shown.bill.rows[0].row, [approval]);
  forgetBills_();
}

// Everything the owner is asked to approve, and what stands in the way.
function reviewBill_(ss, key, loaded) {
  loaded = loaded || loadReview_(ss);
  var bills = loaded.bills, texts = loaded.texts;
  var bill = bills.byKey[key];
  if (!bill) return { bill: null, wrong: ['There is no row for this bill on the Bills tab.'] };
  var wrong = [];
  if (bill.rows.length > 1) wrong.push('It has more than one row on Bills.');
  if (!goodTopics_(bill.topics)) wrong.push('The topic column must hold one or two app topic ids, separated by a comma.');
  if (!BILL_ID_PATTERN.test(billIdText(bill.id))) wrong.push('bill_id must look like HB 605.');
  if (bill.priority === 999999) wrong.push('The priority must be a whole number from 1.');
  if (!isCapitolUrl(bill.url)) wrong.push('bill_url must start with https://capitol.texas.gov/');
  var lines = [bill.id + ' (' + bill.topics.join(', ') + ', priority ' + bill.priority + ')', bill.title, '', 'What it does: ' + bill.summary,
    'Who it affects: ' + bill.affects, 'Who wrote it: ' + bill.author, 'Where it is: ' + bill.status,
    'Bills that match it: ' + (bill.matches.join(', ') || 'none'), 'Bill: ' + bill.url, 'History: ' + bill.historyUrl];
  TEXT_KINDS.forEach(function (kind) {
    var t = texts.map[key + '|' + kind];
    var problem = textProblem(t, bill.url, bill.id, loaded.siteUrl) || lessonProblem(t);
    if (problem) wrong.push('The ' + kind + ' day: ' + problem + '.');
    if (!t) return;
    lines.push('', '--- ' + kind + ' ---', 'Text: ' + t.body, 'Source: ' + t.sourceUrl, 'Excerpt: ' + t.sourceExcerpt,
      'Lesson: ' + t.headline, t.lesson);
    if (t.words) lines.push('The bill says (' + t.wordsWhere + '): ' + t.words, 'In plain words: ' + t.plain);
  });
  return { bill: bill, bills: bills, texts: texts, siteUrl: loaded.siteUrl, wrong: wrong, words: lines.join('\n') };
}

function menuApproveBill() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var here = activeRow_(ss, ['Bills', 'BillTexts', 'Hearings']);
  if (!here) return ui.alert('Click a row on the Bills, BillTexts or Hearings tab first.');
  if (SpreadsheetApp.getActiveRange().getSheet().getName() === 'Hearings') return approveHearing_(ss, here.row.row);
  var key = billKey(here.table.get(here.row, 'bill_id'));
  var shown = reviewBill_(ss, key);
  if (shown.wrong.length) return ui.alert('This bill cannot be approved yet:\n- ' + shown.wrong.join('\n- '));
  var choice = ui.alert('Are you sure you want to approve this bill and its five texts and lessons?', shown.words, ui.ButtonSet.YES_NO);
  if (choice !== ui.Button.YES) return ui.alert('Nothing was approved.');
  var message = withLock_(function () {
    var current = reviewBill_(ss, key);
    if (current.wrong.length || current.words !== shown.words) {
      return 'The words changed while you were reading, so nothing was approved. Try again.';
    }
    markBill_(current, { approval: 'approved', approved_at: new Date() });
    return 'Approved ' + current.bill.id + '.';
  });
  ui.alert(typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.');
}

function hearingWords_(h) {
  return [billIdText(h.key), h.chamber + ' ' + h.committee, h.date + ' ' + h.time, 'Place: ' + h.place, 'Testimony: ' + h.testimony,
    'Notice: ' + h.noticeUrl, 'Comments: ' + h.commentUrl].join('\n');
}

// Approves the one hearing row that was clicked.
function approveHearing_(ss, rowNumber) {
  var ui = SpreadsheetApp.getUi();
  var h = readHearings_(ss).filter(function (x) { return x.row.row === rowNumber; })[0];
  if (!h) return ui.alert('Click a hearing on the Hearings tab first.');
  var bill = billsWithMatches_(readBills_(ss).list)[h.key];
  if (h.problem) return ui.alert('This hearing cannot be approved yet: ' + h.problem + '.');
  if (!bill) return ui.alert('This hearing cannot be approved yet: there is no row for this bill on the Bills tab.');
  if (h.date + ' ' + h.time <= austinMinute_()) return ui.alert('This hearing has already started, so there is nothing to approve.');
  var words = hearingWords_(h);
  var note = bill.approved ? '' : '\n\nThe bill itself is not approved yet, so this will wait.';
  var choice = ui.alert('Are you sure you want to approve this hearing?', words + note, ui.ButtonSet.YES_NO);
  if (choice !== ui.Button.YES) return ui.alert('Nothing was approved.');
  var message = withLock_(function () {
    // Found again by its words, since the tab may have been sorted or edited.
    var same = readHearings_(ss).filter(function (x) { return !x.problem && hearingWords_(x) === words; })[0];
    if (!same) return 'The words changed while you were reading, so nothing was approved. Try again.';
    writeCells_(same.table, same.row.row, [{ approval: 'approved', approved_at: new Date() }]);
    forgetBills_();
    return 'Approved the hearing for ' + billIdText(same.key) + '.';
  });
  ui.alert(typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.');
}

// A preview for the owner. It never touches People or Sends.
function menuTextMe() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var here = activeRow_(ss, ['BillTexts', 'Invites']);
  var body = here ? cellText_(here.table, here.row, 'body') : '';
  if (!body) return ui.alert('Click a message on the BillTexts or Invites tab first.');
  if (!twilioKeys_()) return ui.alert('The Twilio details are not saved in Script Properties yet, so no text can be sent.');
  var reply = ui.prompt('Text me this message', body + '\n\nWhat mobile number should it go to?', ui.ButtonSet.OK_CANCEL);
  if (reply.getSelectedButton() !== ui.Button.OK) return;
  var phone = normalizePhone(reply.getResponseText());
  if (!phone) return ui.alert('That does not look like a US mobile number. Nothing was sent.');
  var people = readTable_(ss, 'People', ['phone_e164', 'status']);
  var stopped = people.rows.some(function (r) {
    return samePhone_(people.get(r, 'phone_e164'), phone) && cellText_(people, r, 'status').toLowerCase() === 'opted_out';
  });
  if (stopped) return ui.alert('That number has opted out, so nothing was sent.');
  var result = twilioSend_(phone, body);
  withLock_(function () { recordText_(ss, phone, body, '', result); });
  ui.alert(result.status.indexOf('error') === 0 ? 'The text did not send (' + result.status + ').' : 'Sent. Check your phone.');
}

function menuShowNext() {
  SpreadsheetApp.getUi().alert(showNext_(SpreadsheetApp.getActiveSpreadsheet()));
}

function showNext_(ss) {
  var now = austinNow_();
  var date = nextSendDate(now.date, now.hour);
  var sending = Object.create(null), waiting = Object.create(null), done = 0, full = 0, resting = 0;
  planSends_(ss, date).entries.forEach(function (e) {
    var c = e.choice;
    if (e.lessonDone || e.lessonsOff) return;
    if (e.full) { full++; return; }
    if (e.resting) { resting++; return; }
    if (!c) { done++; return; }
    var label = c.kind === FINISHED ? 'You finished your bills' : c.billId + ' ' + c.kind;
    if (!c.wait) sending[label] = (sending[label] || 0) + 1;
    else {
      if (c.wait === 'rule') label += ' (' + c.problem + ')';
      (waiting[label] = waiting[label] || []).push(e.name);
    }
  });
  var lines = ['Next send day: ' + shortDate(date) + ', from 10 AM Austin time.'];
  if (!readSettings_(ss).textsLive) lines.push('Texts are off (texts_live is no), so nothing will send.');
  lines.push('', 'Ready to send:');
  Object.keys(sending).sort().forEach(function (k) { lines.push('- ' + k + ': ' + sending[k]); });
  if (!Object.keys(sending).length) lines.push('- Nothing.');
  lines.push('', 'Waiting on approval or a fix:');
  Object.keys(waiting).sort().forEach(function (k) {
    var names = waiting[k];
    lines.push('- ' + k + ': ' + names.length + ' (' + names.slice(0, 10).join(', ') + (names.length > 10 ? ' and more' : '') + ')');
  });
  if (!Object.keys(waiting).length) lines.push('- Nobody.');
  if (done) lines.push('', 'People with no new bill to start: ' + done);
  if (resting) lines.push('', 'People who had their ' + EDUCATION_LIMIT + ' education texts this month, and start again next month: ' + resting);
  if (full) lines.push('', 'People at the limit of ' + MONTH_LIMIT + ' texts this month: ' + full);
  return lines.concat(showAlerts_(ss, now)).join('\n');
}

function showAlerts_(ss, now) {
  var going = Object.create(null);
  planSends_(ss, now.date).entries.forEach(function (e) {
    e.alerts.forEach(function (a) {
      if (e.full) return;
      var label = a.label + ' (' + a.billIds.join(', ') + ')' + (a.problem ? ', needs a fix: ' + a.problem : '');
      going[label] = (going[label] || 0) + 1;
    });
  });
  var lines = ['', 'Hearing notices last read: ' + (PropertiesService.getScriptProperties().getProperty('HEARINGS_CHECKED_AT') || 'not yet') + '.', '',
    'Hearing alerts and invitations waiting to go (any day, 10 AM to 8 PM):'];
  Object.keys(going).sort().forEach(function (k) { lines.push('- ' + k + ': ' + going[k]); });
  if (!Object.keys(going).length) lines.push('- None.');
  var bills = billsWithMatches_(readBills_(ss).list);
  var minute = austinMinute_();
  var waiting = [];
  readHearings_(ss).forEach(function (h) {
    if (h.off || (h.date && h.time && h.date + ' ' + h.time <= minute)) return;
    var approval = cellText_(h.table, h.row, 'approval').toLowerCase();
    if (approval === 'hold') return;
    var why = h.problem ? h.problem : !h.approved ? 'the hearing is not approved' : !bills[h.key] || !bills[h.key].approved ? 'the bill is not approved' : '';
    if (why) waiting.push('- ' + billIdText(h.key) + ' ' + h.date + ' ' + h.time + ': ' + why);
  });
  lines.push('', 'Hearings waiting on approval or a fix:');
  return lines.concat(waiting.length ? waiting : ['- None.']);
}

function isTestRow_(table, r) {
  return String(table.get(r, 'source')).trim().toLowerCase() === 'test';
}

function menuRemoveTests() {
  var message = withLock_(removeTests_);
  SpreadsheetApp.getUi().alert(typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.');
}

function removeTests_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'source']);
  var ids = Object.create(null), phones = Object.create(null), realIds = Object.create(null), realPhones = Object.create(null);
  people.rows.forEach(function (r) {
    var test = isTestRow_(people, r);
    var id = String(people.get(r, 'person_id'));
    var phone = normalizePhone(String(people.get(r, 'phone_e164')));
    if (id) (test ? ids : realIds)[id] = true;
    if (phone) (test ? phones : realPhones)[phone] = true;
  });
  // Anything shared with a real person stays.
  function isTestId(id) { return Boolean(ids[id] && !realIds[id]); }

  var roster = readTable_(ss, 'Roster', ['person_id', 'calendar_invite_id']);
  var calendarId = readSettings_(ss).calendarId;
  var stuck = 0;
  var rosterRows = roster.rows.filter(function (r) { return isTestId(String(roster.get(r, 'person_id'))); });
  var calendar = null;
  rosterRows.forEach(function (r) {
    var eventId = String(roster.get(r, 'calendar_invite_id'));
    if (!eventId) return;
    try {
      calendar = calendar || CalendarApp.getCalendarById(calendarId);
      var event = calendar.getEventById(eventId);
      if (event) event.deleteEvent();
    } catch (err) {
      stuck++;
      addProblem_('remove test', String(roster.get(r, 'person_id')), err);
    }
  });
  deleteRows_(roster, rosterRows);

  ['Consent', 'Problems', 'Sends'].forEach(function (name) {
    var t = readTable_(ss, name, ['person_id']);
    deleteRows_(t, t.rows.filter(function (r) { return isTestId(String(t.get(r, 'person_id'))); }));
  });
  var log = readTable_(ss, 'TextLog', ['phone_e164']);
  deleteRows_(log, log.rows.filter(function (r) {
    var phone = normalizePhone(String(log.get(r, 'phone_e164')));
    return Boolean(phone && phones[phone] && !realPhones[phone]);
  }));
  var gone = people.rows.filter(function (r) { return isTestRow_(people, r) && !realIds[String(people.get(r, 'person_id'))]; });
  deleteRows_(people, gone);
  return 'Removed ' + gone.length + ' test sign-up(s).' + (stuck ? ' Some calendar events could not be removed. See Problems.' : '');
}

function deleteRows_(table, rows) {
  if (!rows.length) return;
  // A Sheet refuses to delete every unfrozen row, so keep a spare one.
  if (table.sheet.getMaxRows() - table.sheet.getFrozenRows() <= rows.length) {
    table.sheet.insertRowsAfter(table.sheet.getMaxRows(), 1);
  }
  rows.map(function (r) { return r.row; }).sort(function (a, b) { return b - a; })
    .forEach(function (n) { table.sheet.deleteRow(n); });
}
