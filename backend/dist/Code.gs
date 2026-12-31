// Made by backend/build.mjs. Edit the files in backend/src, not this one.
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

// Everything that touches Google services. Core.js is joined above this file in dist/Code.gs.

// ---------- web app ----------

function doGet(e) {
  try {
    if (!e || !e.parameter || e.parameter.action !== 'visits') return json_(fail('bad_request'));
    return json_(listVisits_());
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
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.action !== 'signup') return fail('bad_request');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = readSettings_(ss);

  // Bots fill the hidden field. Tell them it worked and keep nothing.
  if (data.website !== undefined && data.website !== null && data.website !== '') {
    return { ok: true, dates: [], full: [], invites: false, textsLive: settings.textsLive, needsStart: false };
  }

  var checked = validateSignup(data, settings.requireEmail);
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

// ---------- sign-up ----------

function saveSignup_(ss, settings, input, isTest) {
  var cache = CacheService.getScriptCache();
  var cacheKey = 'request:' + input.requestId;
  var earlier = cache.get(cacheKey);
  if (earlier) return JSON.parse(earlier);

  var nowMs = Date.now();
  var recent = JSON.parse(cache.get('signups') || '[]').filter(function (t) { return nowMs - t < RATE_WINDOW_SECONDS * 1000; });
  if (!isTest && recent.length >= RATE_LIMIT) return fail('busy');

  var today = today_();
  var byId = Object.create(null);
  readVisits_(ss).forEach(function (v) { byId[v.id] = v; });
  var allOpen = input.visitIds.every(function (id) { return byId[id] && isOpen_(byId[id], today); });
  if (!allOpen) return fail('dates', 'visitIds');

  var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'status']);
  var roster = readTable_(ss, 'Roster', ['visit_id', 'person_id', 'state']);
  var consent = readTable_(ss, 'Consent', ['person_id', 'consent_text_version', 'consent_text']);

  var person = people.rows.filter(function (r) { return samePhone_(people.get(r, 'phone_e164'), input.phone); })[0] || null;
  var personId = person ? String(people.get(person, 'person_id')) : '';
  if (!personId) personId = Utilities.getUuid();

  var tz = ss.getSpreadsheetTimeZone();
  var mine = Object.create(null);
  roster.rows.forEach(function (r) {
    if (String(roster.get(r, 'person_id')) === personId) mine[dateText_(roster.get(r, 'visit_id'), tz)] = r;
  });

  var taken = seatCounts_(roster, ss);
  var held = [], full = [], fresh = [], revived = [];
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

  var now = new Date();
  var status = person ? String(people.get(person, 'status')).trim().toLowerCase() : 'active';
  var email = input.email || (person ? String(people.get(person, 'email')).trim() : '');
  var oldDates = person ? splitList(dateText_(people.get(person, 'available_dates'), tz)) : [];
  var allDates = oldDates.concat(held.filter(function (id) { return oldDates.indexOf(id) === -1; })).sort();
  var fields = {
    first_name: input.firstName,
    last_initial: input.lastInitial,
    email: email,
    speak_mode: input.speakMode,
    topics: mergeTopics(person ? splitList(people.get(person, 'topics')) : [], input.topics).join(', '),
    available_dates: allDates.join(', '),
    last_active_at: now
  };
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
  var needsStart = status === 'opted_out';
  var visits = held.map(function (id) { return byId[id]; });
  var answer = {
    ok: true, dates: visits.map(publicVisit_), full: full, invites: false,
    textsLive: settings.textsLive, needsStart: needsStart
  };
  cache.put(cacheKey, JSON.stringify(answer), REQUEST_MEMORY_SECONDS);

  if (email) {
    var needs = [];
    held.forEach(function (id) {
      var row = mine[id];
      if (row && roster.get(row, 'calendar_invite_id')) return;
      needs.push({ visit: byId[id], row: row ? row.row : firstNewRow + fresh.indexOf(id) });
    });
    answer.invites = sendInvites_(settings, roster, needs, email, personId);
  }

  // The test number is made up, so the menu test never texts it.
  if (settings.textsLive && !needsStart && !isTest) {
    sendText_(ss, input.phone, welcomeText(input.firstName, held, answer.invites), personId);
  } else if (email) {
    sendEmail_(settings, email, confirmationEmail(input.firstName, visits, answer.invites), personId);
  }

  cache.put(cacheKey, JSON.stringify(answer), REQUEST_MEMORY_SECONDS);
  return answer;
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
  var sid = '', status = '';
  try {
    var props = PropertiesService.getScriptProperties();
    var account = props.getProperty('TWILIO_SID');
    var token = props.getProperty('TWILIO_TOKEN');
    var from = props.getProperty('TWILIO_FROM');
    if (!account || !token || !from) {
      status = 'error not_configured';
    } else {
      var response = UrlFetchApp.fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(account) + '/Messages.json', {
        method: 'post',
        headers: { Authorization: 'Basic ' + Utilities.base64Encode(account + ':' + token) },
        payload: { To: to, From: from, Body: body },
        muteHttpExceptions: true
      });
      var code = response.getResponseCode();
      var reply = {};
      try { reply = JSON.parse(response.getContentText()); } catch (err) { reply = {}; }
      if (code >= 200 && code < 300) {
        sid = String(reply.sid || '');
        status = String(reply.status || 'sent');
      } else {
        status = 'error ' + (reply.code || code);
      }
    }
  } catch (err) {
    // The message of a fetch error can hold the account id, so it is not kept.
    status = 'error network';
  }
  try {
    appendRows_(readTable_(ss, 'TextLog', ['text_id', 'phone_e164']), [{
      text_id: Utilities.getUuid(), direction: 'out', phone_e164: to, body: body, twilio_sid: sid, status: status, at: new Date()
    }]);
  } catch (err) {
    addProblem_('textlog', personId, err);
  }
  if (status.indexOf('error') === 0) addProblem_('text', personId, new Error('Text not sent: ' + status), true);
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

function readVisits_(ss) {
  var t = readTable_(ss, 'Visits', ['visit_id', 'date', 'type', 'start_time', 'end_time', 'seat_limit', 'status']);
  var tz = ss.getSpreadsheetTimeZone();
  var shown = null;
  function timeText(r, key) {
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
  }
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
  SpreadsheetApp.getUi().createMenu('Capitol visits')
    .addItem('Finish setup', 'menuFinishSetup')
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
  if (!visits.rows.length) appendRows_(visits, seedVisits());

  var ready = ['All tabs and columns are in place.'];
  var missing = [];
  try {
    setupCalendar_(ss);
    ready.push('The "' + CALENDAR_NAME + '" calendar is connected.');
  } catch (err) {
    addProblem_('setup', '', err);
    missing.push('The calendar could not be created. See the Problems tab.');
  }

  var now = readSettings_(ss);
  var all = readVisits_(ss);
  var today = today_();
  var open = all.filter(function (v) { return isOpen_(v, today); });
  if (open.length) ready.push(open.length + ' visit dates are open.');
  else missing.push('No visit dates are open.');
  var noPlace = open.filter(function (v) { return !v.meetingPoint; }).length;
  if (noPlace) missing.push('Meeting point is blank for ' + noPlace + ' open dates.');
  if (!now.helpEmail) missing.push('help_email is blank on the Settings tab.');
  var props = PropertiesService.getScriptProperties();
  var noTwilio = ['TWILIO_SID', 'TWILIO_TOKEN', 'TWILIO_FROM'].filter(function (k) { return !props.getProperty(k); });
  if (noTwilio.length) missing.push('Script Properties not set: ' + noTwilio.join(', ') + ' (needed before texts go live).');
  else ready.push('Twilio details are saved.');
  ready.push(now.textsLive ? 'Texts are live.' : 'Texts are off. Confirmations go by email.');

  return 'Ready:\n- ' + ready.join('\n- ') + '\n\nStill missing:\n- ' + (missing.length ? missing.join('\n- ') : 'Nothing.');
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
    if (last > 0 && ['visit_id', 'date', 'start_time', 'end_time'].indexOf(h) !== -1) {
      var block = sheet.getRange(2, i + 1, last, 1);
      var values = block.getValues();
      if (values.some(function (v) { return isDate_(v[0]); })) {
        var shown = block.getDisplayValues();
        values.forEach(function (v, n) {
          if (!isDate_(v[0])) return;
          var isTime = h === 'start_time' || h === 'end_time';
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
    var open = listVisits_().visits;
    if (!open.length) return { message: 'No visit dates are open, so there is nothing to sign up for.' };
    var checked = validateSignup({
      requestId: Utilities.getUuid(), firstName: 'Test', lastInitial: 'T', phone: TEST_PHONE, email: email,
      topics: [TOPICS[0].id], speakMode: 'either', visitIds: [open[0].id],
      consent: true, consentVersion: CONSENT_VERSION
    }, false);
    if (checked.error) return { message: 'The test could not run: ' + checked.error.error + '.' };
    return { answer: saveSignup_(ss, readSettings_(ss), checked.value, true), date: open[0].date };
  });
  if (result.message) return ui.alert(result.message);
  if (!result.answer) return ui.alert('The Sheet is busy. Try again in a minute.');
  if (!result.answer.ok) return ui.alert('The test did not save: ' + result.answer.error + '.');
  ui.alert('Test sign-up saved for ' + shortDate(result.date) + '.\n\nLook for:\n' +
    '- A row on People (source test), Consent and Roster.\n' +
    (email ? '- A confirmation email and a calendar invite at your own address. A repeat test sends no new invite.\n' : '- Your email could not be read, so no email or invite was sent.\n') +
    '- Nothing new on the Problems tab.\n- No text is sent to the made-up test number.\n\n' +
    'When you are done, choose Remove test sign-ups.');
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

  ['Consent', 'Problems'].forEach(function (name) {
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
