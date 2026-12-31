// Pure logic and constants. No Google services here, so Node can test it directly.

var TIME_ZONE = 'America/Chicago';
var CALENDAR_NAME = 'Capitol visits';
var ORG_NAME = 'Intentional Data Collective';

// Must match site/config.js word for word (a test checks).
var CONSENT_VERSION = '2026-12-22';
var CONSENT_TEXT = 'Yes, Intentional Data Collective can text me about my topics and Capitol visits. Up to 5 texts per visit. Msg and data rates may apply. Reply STOP to opt out, HELP for help.';

var TOPICS = [
  { id: 'data-centers', tracker: 'Data centers' },
  { id: 'surveillance', tracker: 'Surveillance, license plate readers and automated enforcement' },
  { id: 'education', tracker: 'Education' },
  { id: 'pricing', tracker: 'Algorithmic pricing and rent' },
  { id: 'elections', tracker: 'Elections, synthetic media and provenance' },
  { id: 'health-care', tracker: 'Health care' },
  { id: 'jobs', tracker: 'Employment and workforce' },
  { id: 'kids-online', tracker: 'Online safety and minors' },
  { id: 'state-ai', tracker: 'State agency AI governance and oversight' },
  { id: 'labels', tracker: 'Consumer disclosure, labeling and AI vendor contracts' },
  { id: 'high-risk', tracker: 'AI safety, high-risk systems and incident reporting' },
  { id: 'driverless', tracker: 'Autonomous vehicles' },
  { id: 'insurance', tracker: 'Insurance and financial services' },
  { id: 'checking-ai', tracker: 'Evaluation, audit and accountability (any topic)' }
];

var SPEAK_MODES = ['hearing', 'office', 'either'];
var SEAT_STATES = ['held', 'matched', 'confirmed'];
var MAX_BODY_BYTES = 20 * 1024;
var MAX_TOPICS = 3;
var TEXT_LIMIT = 320;
var RATE_LIMIT = 60;
var RATE_WINDOW_SECONDS = 600;
var REQUEST_MEMORY_SECONDS = 600;
var TEST_PHONE = '+15125550142';

var TABS = [
  { name: 'People', headers: ['person_id', 'first_name', 'last_initial', 'phone_e164', 'email', 'speak_mode', 'zip', 'topics', 'available_dates', 'source', 'created_at', 'status', 'visits_attended', 'last_active_at'] },
  { name: 'Consent', headers: ['person_id', 'phone_e164', 'consent_text_version', 'consent_text', 'consent_checked', 'page_url', 'created_at', 'opted_out_at'] },
  { name: 'Visits', headers: ['visit_id', 'date', 'type', 'start_time', 'end_time', 'meeting_point', 'topics', 'default_bill_id', 'default_legislator_id', 'meeting_list', 'seat_limit', 'status', 'transport_amount'] },
  { name: 'Roster', headers: ['visit_id', 'person_id', 'state', 'held_at', 'matched_at', 'replied_at', 'calendar_invite_id', 'wants_support_call', 'going_with'] },
  { name: 'TextLog', headers: ['text_id', 'direction', 'phone_e164', 'body', 'twilio_sid', 'status', 'at'] },
  { name: 'Settings', headers: ['key', 'value', 'what_it_does'] },
  { name: 'Problems', headers: ['at', 'where', 'person_id', 'what_happened', 'fixed'] }
];

// Columns kept as plain text so the Sheet cannot turn them into dates, numbers or formulas.
var TEXT_COLUMNS = ['person_id', 'first_name', 'last_initial', 'phone_e164', 'email', 'speak_mode', 'zip', 'topics',
  'available_dates', 'source', 'status', 'consent_text_version', 'consent_text', 'page_url', 'visit_id', 'date', 'type',
  'start_time', 'end_time', 'meeting_point', 'default_bill_id', 'default_legislator_id', 'meeting_list', 'state',
  'calendar_invite_id', 'going_with', 'text_id', 'direction', 'body', 'twilio_sid', 'key', 'value', 'where', 'what_happened'];

var SETTINGS_DEFAULTS = [
  ['texts_live', 'no', 'yes sends real text messages through Twilio'],
  ['require_email', 'no', 'yes makes email required on the sign-up page'],
  ['calendar_id', '', 'The Capitol visits calendar. Setup fills this in'],
  ['site_url', 'https://capitol.intentionaldata.org', 'Where the sign-up page lives'],
  ['help_email', '', 'Replies to confirmation emails go here']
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

// Returns { value: cleanData } or { error: answer }.
function validateSignup(data, requireEmail) {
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
  // Commas and brackets are refused because the calendar guest list is comma separated.
  if (email && (email.length > 254 || !/^[^\s@,;<>()"\\]+@[^\s@,;<>()"\\]+\.[^\s@,;<>()"\\]+$/.test(email))) return bad('email', 'email');
  if (!email && requireEmail) return bad('email', 'email');

  var topics = Array.isArray(data.topics) && data.topics.length <= 50 ? uniqueStrings(data.topics) : null;
  var known = TOPICS.map(function (t) { return t.id; });
  if (!topics || topics.length < 1 || topics.length > MAX_TOPICS ||
      !topics.every(function (t) { return known.indexOf(t) !== -1; })) return bad('topics', 'topics');

  if (SPEAK_MODES.indexOf(data.speakMode) === -1) return bad('speak_mode', 'speakMode');

  var visitIds = Array.isArray(data.visitIds) && data.visitIds.length <= 100 ? uniqueStrings(data.visitIds) : null;
  if (!visitIds || visitIds.length < 1) return bad('dates', 'visitIds');

  if (data.consent !== true || data.consentVersion !== CONSENT_VERSION) return bad('consent', 'consent');

  return {
    value: {
      requestId: data.requestId, firstName: first, lastInitial: initial, phone: phone, email: email,
      topics: topics, speakMode: data.speakMode, visitIds: visitIds,
      source: cleanSource(data.source), pageUrl: cleanLine(data.pageUrl, 500)
    }
  };
}

// Newest topics win when there are more than three.
function mergeTopics(existing, added) {
  return existing.filter(function (t) { return t && added.indexOf(t) === -1; }).concat(added).slice(-MAX_TOPICS);
}

function splitList(v) {
  return String(v === undefined || v === null ? '' : v).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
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

// Problems rows must not carry anyone's details, even inside an error message.
function scrubMessage(message) {
  return String(message)
    .replace(/\S+@\S+/g, '[email]')
    .replace(/\+?\d[\d\s().\-]{5,}\d/g, '[number]')
    .replace(/(["'])(?:(?!\1).)*\1/g, '[value]')
    .slice(0, 200);
}

if (typeof module !== 'undefined') module.exports = { TIME_ZONE, CALENDAR_NAME, CONSENT_VERSION, CONSENT_TEXT, TOPICS, TABS, TEXT_COLUMNS, SETTINGS_DEFAULTS, MAX_BODY_BYTES, TEXT_LIMIT, TEST_PHONE, seedVisits, parseYes, utf8Length, normalizePhone, safeCell, cleanSource, looksLikeName, validateSignup, mergeTopics, parseDateText, parseTimeText, shortDate, clockTime, welcomeText, confirmationEmail, eventTitle, eventDescription, scrubMessage };
