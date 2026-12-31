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
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.action !== 'signup') return fail('bad_request');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = readSettings_(ss);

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
  return {
    ok: true,
    textsLive: settings.textsLive,
    requireEmail: settings.requireEmail,
    visitsOpen: settings.visitsOpen,
    bills: publicBills_(ss)
  };
}

// Only the bill list is cached, so a settings change shows at once. A cache failure just means reading the Sheet.
function publicBills_(ss) {
  try {
    var hit = CacheService.getScriptCache().get('bills');
    if (hit) return JSON.parse(hit);
  } catch (ignored) {}
  var bills = readBills_(ss).list.filter(function (b) {
    return b.approved && goodTopics_(b.topics) && isCapitolUrl(b.url);
  }).sort(byPriority).map(function (b) {
    return {
      id: billIdText(b.id), topics: b.topics, priority: b.priority, title: b.title, summary: b.summary, affects: b.affects,
      author: b.author, status: b.status, url: b.url, historyUrl: isCapitolUrl(b.historyUrl) ? b.historyUrl : ''
    };
  });
  try { CacheService.getScriptCache().put('bills', JSON.stringify(bills), BILLS_CACHE_SECONDS); } catch (ignored) {}
  return bills;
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
  var fields = {
    first_name: input.firstName,
    last_initial: input.lastInitial,
    email: email,
    topics: topics.join(', '),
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
  if (settings.textsLive && !isTest && (mayBeBack || (mayText && (visitsOpen || !welcomedRecently_(ss, input.phone))))) {
    var body = visitsOpen ? welcomeText(input.firstName, held, answer.invites) : welcomeBillsText(input.firstName, topics, settings.siteUrl);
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
      : billsEmail(input.firstName, topics, settings.siteUrl, settings.textsLive, answer.needsStart), personId);
  }

  cache.put(cacheKey, JSON.stringify(answer), REQUEST_MEMORY_SECONDS);
  return answer;
}

// The consent allows one welcome on top of the bill texts, so signing up again does not send another.
function welcomedRecently_(ss, phone) {
  try {
    var log = readTable_(ss, 'TextLog', ['phone_e164', 'body', 'status', 'at']);
    var since = Date.now() - WELCOME_GAP_DAYS * 86400000;
    return log.rows.some(function (r) {
      var at = log.get(r, 'at');
      return samePhone_(log.get(r, 'phone_e164'), phone) && isDate_(at) && at.getTime() > since &&
        String(log.get(r, 'body')).indexOf("We'll text you about AI bills") !== -1 &&
        String(log.get(r, 'status')).indexOf('error') !== 0;
    });
  } catch (err) {
    addProblem_('textlog', '', err);
    return true;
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
      status: cellText_(t, r, 'status_plain'), url: cellText_(t, r, 'bill_url'), historyUrl: cellText_(t, r, 'history_url')
    };
    list.push(byKey[key]);
  });
  return { table: t, list: list, byKey: byKey };
}

// Texts by bill and kind.
function readTexts_(ss) {
  var t = readTable_(ss, 'BillTexts', ['bill_id', 'kind', 'body', 'source_url', 'source_excerpt', 'approval']);
  var map = Object.create(null);
  t.rows.forEach(function (r) {
    var key = billKey(t.get(r, 'bill_id')) + '|' + cellText_(t, r, 'kind').toLowerCase();
    if (map[key]) {
      map[key].count++;
      map[key].approved = map[key].approved && isApproved_(t, r);
      map[key].rows.push(r);
      return;
    }
    map[key] = {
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

function sendWindowOpen_() {
  var now = austinNow_();
  return inSendWindow(now.date, now.hour);
}

// Reads the tabs fresh and works out, for each phone number, what it would get on "date".
// Everything is matched by id and number, never by row, so sorting a tab changes nothing.
function planSends_(ss, date, onlyPhone) {
  var people = readTable_(ss, 'People', ['person_id', 'phone_e164', 'status', 'topics', 'source']);
  var bills = readBills_(ss).list;
  var texts = readTexts_(ss).map;
  var sends = readTable_(ss, 'Sends', ['person_id', 'bill_id', 'kind', 'status', 'at']);

  var history = Object.create(null);
  sends.rows.forEach(function (r) {
    var id = cellText_(sends, r, 'person_id');
    (history[id] = history[id] || []).push({
      key: billKey(sends.get(r, 'bill_id')), kind: cellText_(sends, r, 'kind').toLowerCase(),
      // "stopped" means Twilio refused it, so they never got it.
      had: cellText_(sends, r, 'status').toLowerCase() !== 'stopped',
      date: dateText_(sends.get(r, 'at'), TIME_ZONE)
    });
  });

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
    var had = Object.create(null), sentThatDay = false;
    rows.forEach(function (x) {
      (history[x.id] || []).forEach(function (s) {
        if (s.date === date) sentThatDay = true;
        if (s.had) (had[s.key] = had[s.key] || Object.create(null))[s.kind] = true;
      });
    });
    if (sentThatDay) return;
    var first = rows[0].row;
    var topics = splitList(people.get(first, 'topics')).map(function (t) { return t.toLowerCase(); });
    plan.push({
      phone: phone, personId: rows[0].id,
      name: cellText_(people, first, 'first_name') + ' ' + cellText_(people, first, 'last_initial'),
      choice: chooseText(topics, bills, texts, had)
    });
  });
  return { entries: plan, sends: sends };
}

// Run by the hourly trigger.
function hourlyTick() {
  try {
    sendDueTexts_();
  } catch (err) {
    addProblem_('hourlyTick', '', err);
  }
}

function sendDueTexts_() {
  var started = Date.now();
  if (!sendWindowOpen_()) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!readSettings_(ss).textsLive) return;
  // Without this, everyone's text would be marked failed and lost.
  if (!twilioKeys_()) {
    withLock_(function () { reportOnce_('send', 'Texts are live but the Twilio details are missing, so nothing was sent.'); });
    return;
  }

  var entries = planSends_(ss, austinNow_().date).entries;
  var broken = entries.filter(function (e) { return e.choice && e.choice.wait === 'rule'; });
  if (broken.length) {
    withLock_(function () {
      broken.forEach(function (e) {
        reportOnce_('bill text', e.choice.billId + ' ' + e.choice.kind + ' does not send: ' + e.choice.problem + '.');
      });
    });
  }

  var due = entries.filter(function (e) { return e.choice && !e.choice.wait; });
  var failures = 0;
  for (var i = 0; i < due.length; i++) {
    if (Date.now() - started >= SEND_BUDGET_MS) break;
    var claim = withLock_(function () { return claimSend_(ss, due[i].phone); });
    // A busy Sheet or a closed window: the next hour carries on.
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

// Call with the lock held. Writes the "sending" row before anything goes out, so a crash can never cause a second copy.
function claimSend_(ss, phone) {
  if (!sendWindowOpen_() || !readSettings_(ss).textsLive) return { stop: true };
  var date = austinNow_().date;
  var plan = planSends_(ss, date, phone);
  var entry = plan.entries[0];
  if (!entry || !entry.choice || entry.choice.wait) return null;
  appendRows_(plan.sends, [{ person_id: entry.personId, bill_id: entry.choice.billId, kind: entry.choice.kind, status: 'sending', at: new Date() }]);
  SpreadsheetApp.flush();
  return { phone: entry.phone, personId: entry.personId, key: entry.choice.key, kind: entry.choice.kind, body: entry.choice.body };
}

function finishSend_(ss, claim, result) {
  function record() {
    var status = result.status === STOPPED_STATUS ? 'stopped' : result.status.indexOf('error') === 0 ? 'failed' : 'sent';
    // The row is found again, since the tab may have been sorted meanwhile.
    var sends = readTable_(ss, 'Sends', ['person_id', 'bill_id', 'kind', 'status']);
    var mine = sends.rows.filter(function (r) {
      return cellText_(sends, r, 'person_id') === claim.personId && billKey(sends.get(r, 'bill_id')) === claim.key &&
        cellText_(sends, r, 'kind') === claim.kind && cellText_(sends, r, 'status') === 'sending';
    });
    if (mine.length) writeCells_(sends, mine[mine.length - 1].row, [{ status: status }]);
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
  SpreadsheetApp.getUi().createMenu('AI Policy')
    .addItem('Finish setup', 'menuFinishSetup')
    .addItem('Add bills to review', 'menuAddBills')
    .addItem('Approve the bill on this row', 'menuApproveBill')
    .addItem('Text me the message on this row', 'menuTextMe')
    .addItem('Show what sends next', 'menuShowNext')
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
  var message = typeof BILL_SEED === 'undefined' || !BILL_SEED.length
    ? 'There are no bills to add. Paste the newest Bills.gs into the script first.'
    : withLock_(function () { return addBills_(BILL_SEED); });
  SpreadsheetApp.getUi().alert(typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.');
}

// Call with the lock held. Approved words are replaced only by a newer text_version.
function addBills_(seed) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var added = 0, replaced = 0, kept = 0;
  seed.forEach(function (bill) {
    var bills = readBills_(ss);
    var old = bills.byKey[billKey(bill.bill_id)];
    var replace = Boolean(old) && newerVersion(bill.text_version, old.version);
    // Texts are written before the bill row, so a run that stops halfway is finished by the next one.
    putTexts_(ss, bill, replace || !old);
    var row = {
      bill_id: bill.bill_id, topic: bill.topics.join(', '), priority: bill.priority, title_plain: bill.title_plain,
      summary_plain: bill.summary_plain, who_it_affects_plain: bill.who_it_affects_plain, author_plain: bill.author_plain,
      status_plain: bill.status_plain, bill_url: bill.bill_url, history_url: bill.history_url,
      text_version: String(bill.text_version)
    };
    if (!old) {
      row.approval = 'needs review';
      appendRows_(bills.table, [row]);
      added++;
    } else if (replace) {
      delete row.bill_id;
      old.rows.forEach(function (r) {
        writeCells_(bills.table, r.row, [{ approval: 'needs review', approved_at: '' }]);
        writeCells_(bills.table, r.row, [row]);
      });
      replaced++;
    } else {
      old.rows.forEach(function (r) { writeCells_(bills.table, r.row, [{ priority: bill.priority }]); });
      kept++;
    }
  });
  forgetBills_();
  return 'Added ' + added + ' new bill(s). Updated words on ' + replaced + '. Left ' + kept + ' as they were, apart from priority.\n\n' +
    'New and updated bills need review. Open the Bills tab, click a row, then choose Approve the bill on this row.';
}

function putTexts_(ss, bill, replace) {
  TEXT_KINDS.forEach(function (kind) {
    var texts = readTexts_(ss);
    var old = texts.map[billKey(bill.bill_id) + '|' + kind];
    if (old && !replace) return;
    var t = bill.texts[kind];
    var words = { body: t.body, source_url: t.source_url, source_excerpt: t.source_excerpt };
    if (!old) {
      words.bill_id = bill.bill_id;
      words.kind = kind;
      words.approval = 'needs review';
      appendRows_(texts.table, [words]);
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
function activeRow_(ss, names) {
  var range = SpreadsheetApp.getActiveRange();
  var name = range ? range.getSheet().getName() : '';
  if (names.indexOf(name) === -1) return null;
  var table = readTable_(ss, name, ['bill_id']);
  var row = table.rows.filter(function (r) { return r.row === range.getRow(); })[0];
  return row && cellText_(table, row, 'bill_id') ? { table: table, row: row } : null;
}

// Everything the owner is asked to approve, and what stands in the way.
function reviewBill_(ss, key) {
  var bills = readBills_(ss);
  var texts = readTexts_(ss);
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
    'Bill: ' + bill.url, 'History: ' + bill.historyUrl];
  TEXT_KINDS.forEach(function (kind) {
    var t = texts.map[key + '|' + kind];
    var problem = textProblem(t, bill.url);
    if (problem) wrong.push('The ' + kind + ' text: ' + problem + '.');
    if (t) lines.push('', 'Text, ' + kind + ':', t.body, 'Source: ' + t.sourceUrl, 'Excerpt: ' + t.sourceExcerpt);
  });
  return { bill: bill, bills: bills, texts: texts, wrong: wrong, words: lines.join('\n') };
}

function menuApproveBill() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var here = activeRow_(ss, ['Bills', 'BillTexts']);
  if (!here) return ui.alert('Click a bill on the Bills or BillTexts tab first.');
  var key = billKey(here.table.get(here.row, 'bill_id'));
  var shown = reviewBill_(ss, key);
  if (shown.wrong.length) return ui.alert('This bill cannot be approved yet:\n- ' + shown.wrong.join('\n- '));
  var choice = ui.alert('Are you sure you want to approve this bill and its three texts?', shown.words, ui.ButtonSet.YES_NO);
  if (choice !== ui.Button.YES) return ui.alert('Nothing was approved.');
  var message = withLock_(function () {
    var current = reviewBill_(ss, key);
    if (current.wrong.length || current.words !== shown.words) {
      return 'The words changed while you were reading, so nothing was approved. Try again.';
    }
    var approval = { approval: 'approved', approved_at: new Date() };
    TEXT_KINDS.forEach(function (kind) {
      writeCells_(current.texts.table, current.texts.map[key + '|' + kind].rows[0].row, [approval]);
    });
    writeCells_(current.bills.table, current.bill.rows[0].row, [approval]);
    forgetBills_();
    return 'Approved ' + current.bill.id + '.';
  });
  ui.alert(typeof message === 'string' ? message : 'The Sheet is busy. Try again in a minute.');
}

// A preview for the owner. It never touches People or Sends.
function menuTextMe() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var here = activeRow_(ss, ['BillTexts']);
  var body = here ? cellText_(here.table, here.row, 'body') : '';
  if (!body) return ui.alert('Click a message on the BillTexts tab first.');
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
  var sending = Object.create(null), waiting = Object.create(null), done = 0;
  planSends_(ss, date).entries.forEach(function (e) {
    var c = e.choice;
    if (!c) { done++; return; }
    var label = c.billId + ' ' + c.kind;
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
  if (done) lines.push('', 'People with no new bill in their topics: ' + done);
  return lines.join('\n');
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
