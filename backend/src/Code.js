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
