// Sign-up page. No dependencies. Answers and server values only reach the page as text.
(function () {
  'use strict';

  const cfg = window.CAPITOL || {};
  document.querySelectorAll('[data-contact]').forEach((el) => { el.textContent = cfg.CONTACT_EMAIL; });
  if (!document.getElementById('app')) return;

  const STEPS = ['start', 'support', 'topics', 'speak', 'dates', 'how', 'you', 'in', 'mine'];
  const STORE = 'capitol-answers';
  const TIMEOUT_MS = 20000;
  const MINE = 'capitol-my-dates';
  const AGENT = navigator.userAgent;
  const IPHONE = /iPhone|iPad|iPod/.test(AGENT) || (/Macintosh/.test(AGENT) && navigator.maxTouchPoints > 1);
  const ANDROID = /Android/.test(AGENT);
  const INSIDE_ANOTHER_APP = /FBAN|FBAV|Instagram|LinkedInApp|Twitter|TikTok|musical_ly|BytedanceWebview|; wv\)/.test(AGENT);
  // Line drawings, one pair per topic, in the order of cfg.TOPICS (from the approved design).
  const ICONS = [
    ['M8 6 H32 V34 H8 Z M8 15 H32 M8 25 H32', 'M24 10.5 H28 M24 20 H28 M24 29.5 H28'],
    ['M5 12 L28 6 L32 17 L9 23 Z M16 21 L19 30 H6 M6 25 V35', 'M35 11 L39 9 M36 17 L39 18'],
    ['M20 11 C 15 7, 9 7, 4 9 V32 C 9 30, 15 30, 20 34 C 25 30, 31 30, 36 32 V9 C 31 7, 25 7, 20 11 V34', 'M9 16 L15 17 M9 22 L15 23 M25 17 L31 16 M25 23 L31 22'],
    ['M5 7 H20 L36 23 L23 36 L5 19 Z', 'M12 13 H12.1 M26 20 C 21 16, 17 20, 21 23 C 25 26, 22 30, 17 27'],
    ['M5 20 H35 V35 H5 Z M12 20 V5 H28 V20', 'M16 12 L19 16 L25 9'],
    ['M20 34 C 8 25, 4 19, 5 13 C 7 5, 17 5, 20 12 C 23 5, 33 5, 35 13 C 36 19, 32 25, 20 34 Z', 'M11 18 H16 L19 14 L22 23 L25 18 H29'],
    ['M5 13 H35 V33 H5 Z M14 13 V7 H26 V13', 'M6 21 H34 M20 19 V24'],
    ['M9 4 H31 V36 H9 Z', 'M16 14 V16 M24 14 V16 M14 22 C 17 27, 23 27, 26 22'],
    ['M4 35 H36 M8 35 V23 H32 V35 M13 23 C 13 13, 27 13, 27 23 M16 28 V35 M24 28 V35', 'M20 15 V4 L27 7 L20 9'],
    ['M5 6 H35 V27 H19 L11 35 V27 H5 Z', 'M16 13 C 17 9, 24 9, 24 13 C 24 16, 20 15, 20 18 M20 22.5 V22.6'],
    ['M20 5 L37 34 H3 Z', 'M20 16 V23 M20 28.5 V28.6'],
    ['M4 28 V20 L10 18 L14 10 H27 L32 18 L36 20 V28 Z M10 18 H32', 'M8 29 A 4 4 0 1 0 16 29 A 4 4 0 1 0 8 29 M24 29 A 4 4 0 1 0 32 29 A 4 4 0 1 0 24 29'],
    ['M4 20 C 5 2, 35 2, 36 20 Z M20 20 V32 C 20 37, 13 37, 13 32', 'M13 20 C 13 14, 16 10, 20 7 M27 20 C 27 14, 24 10, 20 7'],
    ['M6 17 A 11 11 0 1 0 28 17 A 11 11 0 1 0 6 17 M25 25 L36 36', 'M12 17 L16 21 L22 13']
  ];
  const WAYS = [
    ['hearing', 'Speak at a committee hearing', 'Testify or register your position when a bill you care about is heard'],
    ['office', 'Talk with legislators in their offices', 'A smaller conversation with them or their staff'],
    ['either', 'Either works', "We'll send you both"]
  ];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const TRY_AGAIN = "That didn't go through. Your answers are still here, so please try again.";
  const ERRORS = {
    first_name: 'Please add your first name, using letters only, up to 40.',
    last_initial: 'Please add one letter for your last initial.',
    phone: "That number doesn't look right. Use a 10-digit US mobile number.",
    email: "That email doesn't look right. Please check it.",
    topics: 'Please pick 1 to 3 topics.',
    speak_mode: 'Please pick how you want to speak up.',
    dates: 'Please pick your dates again.',
    dates_full: 'Those dates just filled up. Please pick another.',
    consent: 'Please check the box so we can text you.',
    busy: TRY_AGAIN,
    server: TRY_AGAIN,
    bad_request: TRY_AGAIN,
    network: TRY_AGAIN
  };
  const FIELD_INPUTS = { first_name: 'first', last_initial: 'last', phone: 'phone', email: 'email', consent: 'ok' };
  const STEP_ERRORS = { topics: ['topics', 'topics'], speak_mode: ['speak', 'speak'], dates: ['dates', 'dates'], dates_full: ['dates', 'dates'] };

  const $ = (id) => document.getElementById(id);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const answers = loadAnswers();
  const visitsState = { status: 'loading', list: [] };
  let textsLive = false;
  let requireEmail = false;
  let result = null;
  let attempt = null;
  let sending = false;
  let currentStep = null;
  let flapTimer = null;
  let installPrompt = null;

  // ---------- small DOM helpers ----------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svg(tag, attrs, children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach((name) => node.setAttribute(name, attrs[name]));
    (children || []).forEach((child) => node.appendChild(child));
    return node;
  }

  function stroke(d, color, width) {
    return svg('path', { d: d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  }

  // ---------- storage (topics, how to speak up and dates only) ----------

  function loadAnswers() {
    const fresh = { topics: [], speakMode: '', visitIds: [] };
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(STORE)) || {};
      const known = (cfg.TOPICS || []).map((t) => t.id);
      if (Array.isArray(saved.topics)) fresh.topics = saved.topics.filter((id) => known.includes(id)).slice(0, 3);
      if (['hearing', 'office', 'either'].includes(saved.speakMode)) fresh.speakMode = saved.speakMode;
      if (Array.isArray(saved.visitIds)) fresh.visitIds = saved.visitIds.filter((id) => typeof id === 'string');
    } catch (e) { /* storage may be blocked */ }
    return fresh;
  }

  function saveAnswers() {
    try { window.sessionStorage.setItem(STORE, JSON.stringify(answers)); } catch (e) { /* ignore */ }
  }

  function clearAnswers() {
    answers.topics = [];
    answers.speakMode = '';
    answers.visitIds = [];
    try { window.sessionStorage.removeItem(STORE); } catch (e) { /* ignore */ }
  }

  // ---------- my dates (dates only, never who the person is) ----------

  function today() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  function visitFromDate(date) {
    const friday = parseDate(date).getUTCDay() === 5;
    return { id: date, date: date, type: friday ? 'friday_followup' : 'tuesday_visit' };
  }

  function myDates() {
    let list = [];
    try { list = JSON.parse(window.localStorage.getItem(MINE)) || []; } catch (e) { /* storage may be blocked */ }
    if (!Array.isArray(list)) return [];
    const now = today();
    return list.filter((v) => isVisit(v) && v.date >= now).sort((a, b) => a.date.localeCompare(b.date));
  }

  function keepDates(dates) {
    const byId = new Map(myDates().map((v) => [v.id, v]));
    dates.forEach((v) => byId.set(v.id, { id: v.id, date: v.date, type: v.type, start: v.start, end: v.end }));
    try { window.localStorage.setItem(MINE, JSON.stringify(Array.from(byId.values()))); } catch (e) { /* ignore */ }
    paintMineLink();
  }

  // On iPhone the home screen app cannot see what Safari saved, so the address it opens carries the dates.
  function mineHash() {
    const dates = myDates().map((v) => v.date);
    return '#mine' + (IPHONE && dates.length ? '/' + dates.join('.') : '');
  }

  function takeDatesFromAddress(asked) {
    if (!asked.startsWith('mine/') || myDates().length) return;
    const dates = asked.slice(5).split('.').filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && parseDate(d).toISOString().slice(0, 10) === d);
    keepDates(dates.slice(0, 40).map(visitFromDate));
  }

  // The Sheet may have moved a time since these were saved.
  function refreshMyDates() {
    const mine = myDates().map((v) => v.id);
    const fresh = visitsState.list.filter((v) => mine.includes(v.id));
    if (!fresh.length) return;
    keepDates(fresh);
    if (currentStep === 'mine') paintNext();
  }

  function paintMineLink() {
    $('see-mine').hidden = !myDates().length;
  }

  // ---------- steps and history ----------

  function firstMissing(step) {
    if (step === 'in') return result ? 'in' : myDates().length ? 'mine' : firstMissing('you') || 'you';
    if (step === 'mine') return myDates().length ? null : 'start';
    const at = STEPS.indexOf(step);
    if (at > STEPS.indexOf('topics') && !answers.topics.length) return 'topics';
    if (at > STEPS.indexOf('speak') && !answers.speakMode) return 'speak';
    if (at > STEPS.indexOf('dates') && !answers.visitIds.length) return 'dates';
    return null;
  }

  function route(moveFocus) {
    const asked = window.location.hash.slice(1);
    takeDatesFromAddress(asked);
    const opened = installed() && !asked && !currentStep ? 'mine' : 'start';
    const wanted = STEPS.includes(asked) ? asked : asked.startsWith('mine/') ? 'mine' : opened;
    const step = firstMissing(wanted) || wanted;
    const hash = step === 'mine' ? mineHash() : '#' + step;
    if (hash !== window.location.hash && (asked || step === 'mine')) window.history.replaceState(null, '', hash);
    if (step !== currentStep) show(step, moveFocus);
  }

  function show(step, moveFocus) {
    currentStep = step;
    STEPS.forEach((name) => { $('step-' + name).hidden = name !== step; });
    window.scrollTo(0, 0);
    if (step === 'in') renderDone();
    if (step === 'mine') renderMine();
    if (moveFocus) $('step-' + step).querySelector('h1').focus({ preventScroll: true });
  }

  function go(step) {
    window.location.hash = step;
  }

  // ---------- topics ----------

  function buildTopics() {
    cfg.TOPICS.forEach((topic, i) => {
      const button = el('button', 'topic');
      button.type = 'button';
      button.dataset.id = topic.id;
      button.style.animationDelay = (i * 0.04) + 's';
      const icon = svg('svg', { class: 'icon', viewBox: '0 0 40 40', 'aria-hidden': 'true' },
        [stroke(ICONS[i][0], '#1E4A20', 3), stroke(ICONS[i][1], '#E87722', 3)]);
      button.append(icon, el('span', '', topic.label));
      button.addEventListener('click', () => pickTopic(topic));
      $('topics').appendChild(button);
    });
    paintTopics();
  }

  function pickTopic(topic) {
    let line = '';
    if (answers.topics.includes(topic.id)) {
      answers.topics = answers.topics.filter((id) => id !== topic.id);
    } else if (answers.topics.length < 3) {
      answers.topics.push(topic.id);
      line = topic.line;
    } else {
      line = "That's 3. Tap one off to swap it.";
    }
    $('topic-line').textContent = line;
    $('err-topics').textContent = '';
    saveAnswers();
    paintTopics();
  }

  function topicRing() {
    const path = stroke('M96 4 C 40 1, 6 6, 5 38 C 4 72, 40 76, 96 76 C 150 76, 174 70, 173 38 C 172 8, 138 1, 58 9', '#E87722', 4.5);
    return svg('svg', { class: 'ring', viewBox: '0 0 178 80', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [path]);
  }

  function paintTopics() {
    $('topics').querySelectorAll('.topic').forEach((button) => {
      const on = answers.topics.includes(button.dataset.id);
      button.setAttribute('aria-pressed', String(on));
      const ring = button.querySelector('.ring');
      if (on && !ring) button.appendChild(topicRing());
      if (!on && ring) ring.remove();
    });
    const any = answers.topics.length > 0;
    $('next-topics').disabled = !any;
    $('next-topics').textContent = any ? 'Next' : 'Pick at least one';
  }

  // ---------- how to speak up ----------

  function buildWays() {
    WAYS.forEach(([id, label, line]) => {
      const button = el('button', 'way');
      button.type = 'button';
      button.dataset.id = id;
      const circle = stroke('M21 4 C 9 3, 3 12, 4 21 C 5 32, 14 37, 23 35 C 33 33, 38 24, 35 14 C 32 6, 24 3, 15 6', '#1E4A20', 3);
      circle.setAttribute('fill', '#FFFFFF');
      button.append(
        svg('svg', { class: 'dot', width: 40, height: 40, viewBox: '0 0 40 40', 'aria-hidden': 'true' }, [circle]),
        el('span', 'label', label), el('span', 'line', line));
      button.addEventListener('click', () => {
        answers.speakMode = id;
        $('err-speak').textContent = '';
        saveAnswers();
        paintWays();
      });
      $('ways').appendChild(button);
    });
    paintWays();
  }

  function paintWays() {
    $('ways').querySelectorAll('.way').forEach((button) => {
      const on = answers.speakMode === button.dataset.id;
      button.setAttribute('aria-pressed', String(on));
      const check = button.querySelector('.check');
      if (on && !check) {
        button.appendChild(svg('svg', { class: 'check', width: 52, height: 48, viewBox: '0 0 52 48', 'aria-hidden': 'true' },
          [stroke('M10 28 L21 39 L47 6', '#E87722', 7)]));
      }
      if (!on && check) check.remove();
    });
    $('next-speak').disabled = !answers.speakMode;
  }

  // ---------- dates ----------

  function parseDate(text) {
    const [y, m, d] = String(text).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }

  function longDate(text) {
    const date = parseDate(text);
    if (Number.isNaN(date.getTime())) return String(text);
    return DAYS[date.getUTCDay()] + ' ' + MONTHS[date.getUTCMonth()] + ' ' + date.getUTCDate();
  }

  function weekKey(text) {
    const date = parseDate(text);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }

  function groupWeeks(list) {
    const weeks = new Map();
    list.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach((visit) => {
      const key = weekKey(visit.date);
      if (!weeks.has(key)) weeks.set(key, { first: visit.date, tue: null, fri: null });
      weeks.get(key)[visit.type === 'friday_followup' ? 'fri' : 'tue'] = visit;
    });
    return Array.from(weeks.values());
  }

  function dayButton(visit) {
    if (!visit) return el('span');
    const button = el('button', 'day', String(parseDate(visit.date).getUTCDate()));
    button.type = 'button';
    button.dataset.id = visit.id;
    button.setAttribute('aria-label', longDate(visit.date));
    button.addEventListener('click', () => {
      const has = answers.visitIds.includes(visit.id);
      answers.visitIds = has ? answers.visitIds.filter((id) => id !== visit.id) : answers.visitIds.concat(visit.id);
      $('err-dates').textContent = '';
      saveAnswers();
      paintDates();
    });
    return button;
  }

  function buildWeeks() {
    let previous = '';
    const rows = groupWeeks(visitsState.list).map((week) => {
      const month = MONTHS[parseDate(week.first).getUTCMonth()].slice(0, 3);
      const row = el('div', 'week');
      row.append(el('span', 'month', month === previous ? '' : month), dayButton(week.tue), dayButton(week.fri));
      previous = month;
      return row;
    });
    $('weeks').replaceChildren(...rows);
  }

  function dayRing() {
    const path = stroke('M58 7 C 30 0, 8 12, 9 29 C 10 47, 36 54, 57 49 C 78 44, 82 22, 66 11 C 56 5, 42 5, 32 9', '#E87722', 4.5);
    return svg('svg', { width: 86, height: 56, viewBox: '0 0 86 56', 'aria-hidden': 'true' }, [path]);
  }

  function paintDates() {
    $('weeks').querySelectorAll('.day').forEach((button) => {
      const on = answers.visitIds.includes(button.dataset.id);
      button.setAttribute('aria-pressed', String(on));
      const ring = button.querySelector('svg');
      if (on && !ring) button.appendChild(dayRing());
      if (!on && ring) ring.remove();
    });
    $('next-dates').disabled = visitsState.status !== 'ready' || !answers.visitIds.length;
  }

  function datesMessage() {
    if (!cfg.ENDPOINT) return 'Sign-up opens soon';
    if (visitsState.status === 'loading') return 'Loading the dates.';
    if (visitsState.status === 'failed') return "We couldn't load the dates.";
    return visitsState.list.length ? '' : 'No open dates right now. Please check back soon.';
  }

  function paintDatesStep() {
    $('dates-status').textContent = datesMessage();
    $('dates-retry').hidden = !(cfg.ENDPOINT && visitsState.status === 'failed');
    $('dates-card').hidden = !(visitsState.status === 'ready' && visitsState.list.length);
    paintDates();
  }

  // ---------- talking to the server ----------

  async function requestJson(url, options) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await window.fetch(url, Object.assign({ signal: controller.signal }, options));
      if (!response.ok) throw new Error('http ' + response.status);
      return await response.json();
    } finally {
      window.clearTimeout(timer);
    }
  }

  function isVisit(v) {
    return v && typeof v.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date);
  }

  async function loadVisits() {
    visitsState.status = 'loading';
    if (!cfg.ENDPOINT) { paintDatesStep(); return; }
    paintDatesStep();
    try {
      const url = cfg.ENDPOINT + (cfg.ENDPOINT.includes('?') ? '&' : '?') + 'action=visits';
      const data = await requestJson(url);
      if (!data || data.ok !== true || !Array.isArray(data.visits)) throw new Error('bad answer');
      textsLive = data.textsLive === true;
      requireEmail = data.requireEmail === true;
      visitsState.list = data.visits.filter(isVisit);
      visitsState.status = 'ready';
      const open = visitsState.list.map((v) => v.id);
      answers.visitIds = answers.visitIds.filter((id) => open.includes(id));
      if (!result) saveAnswers();
      buildWeeks();
      refreshMyDates();
    } catch (e) {
      visitsState.status = 'failed';
    }
    paintEmailLabel();
    paintDatesStep();
    paintSend();
    route(true);
  }

  // ---------- contact details ----------

  const value = (id) => $(id).value.trim();

  function paintEmailLabel() {
    document.querySelector('label[for="email"]').textContent = requireEmail ? 'Email' : 'Email (optional)';
    $('email').required = requireEmail;
    $('hint').textContent = requireEmail
      ? 'Add your name, your number, your email and a check'
      : 'Add your name, your number and a check';
  }

  function isReady() {
    return !!value('first') && !!value('last') && $('phone').value.replace(/\D/g, '').length >= 10 &&
      (!requireEmail || !!value('email')) && $('ok').checked;
  }

  function paintSend() {
    $('send').disabled = sending || !isReady();
    $('send').textContent = sending ? 'Signing you up' : 'Sign me up';
    $('hint').hidden = sending || isReady();
  }

  function normalPhone(text) {
    if (/[^\d\s().+-]/.test(text)) return null;
    let digits = text.replace(/\D/g, '');
    if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? '+1' + digits : null;
  }

  // Same rule as the server: letters, spaces, hyphens, apostrophes and periods, and never a web address.
  function isName(text) {
    return /^[\p{L}\p{M}' \u2019.\-]+$/u.test(text) && /\p{L}/u.test(text) && !/\.\p{L}{2,}/u.test(text);
  }

  function checkFields() {
    const bad = [];
    if (!isName(value('first')) || value('first').length > 40) bad.push('first_name');
    if (!/^\p{L}$/u.test(value('last').normalize('NFC'))) bad.push('last_initial');
    if (!normalPhone(value('phone'))) bad.push('phone');
    const email = value('email');
    if ((requireEmail && !email) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) bad.push('email');
    return bad;
  }

  function setFieldError(code, message) {
    $('err-' + code).textContent = message;
    $(FIELD_INPUTS[code]).setAttribute('aria-invalid', String(!!message));
  }

  function clearErrors() {
    Object.keys(FIELD_INPUTS).forEach((code) => setFieldError(code, ''));
    ['form', 'topics', 'speak', 'dates'].forEach((name) => { $('err-' + name).textContent = ''; });
  }

  // ---------- sending ----------

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function sourceTag() {
    const from = new URLSearchParams(window.location.search).get('from') || '';
    return from.replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
  }

  function buildPayload() {
    const body = {
      action: 'signup',
      firstName: value('first'),
      lastInitial: value('last').normalize('NFC').toUpperCase(),
      phone: normalPhone(value('phone')),
      email: value('email'),
      topics: answers.topics.slice(),
      speakMode: answers.speakMode,
      visitIds: answers.visitIds.slice(),
      consent: $('ok').checked,
      consentVersion: cfg.CONSENT_VERSION,
      source: sourceTag(),
      pageUrl: window.location.origin + window.location.pathname,
      website: $('website').value
    };
    const key = JSON.stringify(body);
    if (!attempt || attempt.key !== key) attempt = { key: key, id: newId() };
    return Object.assign({ requestId: attempt.id }, body);
  }

  function showFailure(code) {
    const known = Object.prototype.hasOwnProperty.call(ERRORS, code) ? code : 'server';
    if (FIELD_INPUTS[known]) {
      setFieldError(known, ERRORS[known]);
      go('you');
      $(FIELD_INPUTS[known]).focus();
    } else if (STEP_ERRORS[known]) {
      const [step, box] = STEP_ERRORS[known];
      if (step === 'dates') loadVisits();
      $('err-' + box).textContent = ERRORS[known];
      go(step);
    } else {
      $('err-form').textContent = ERRORS[known];
      if (currentStep === 'you') $('send').focus();
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (sending || !isReady()) return;
    clearErrors();
    const bad = checkFields();
    if (bad.length) {
      bad.forEach((code) => setFieldError(code, ERRORS[code]));
      $(FIELD_INPUTS[bad[0]]).focus();
      return;
    }
    const payload = buildPayload();
    sending = true;
    paintSend();
    let data = null;
    try {
      data = await requestJson(cfg.ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
    } catch (e) { /* network, timeout or unreadable answer */ }
    sending = false;
    paintSend();
    if (data && data.ok === true) succeed(data, payload);
    else showFailure(data ? data.error : 'network');
  }

  function succeed(data, payload) {
    const dates = Array.isArray(data.dates) ? data.dates.filter(isVisit) : [];
    const picked = visitsState.list.filter((v) => payload.visitIds.includes(v.id));
    const full = Array.isArray(data.full) ? data.full : [];
    result = {
      first: payload.firstName,
      dates: dates.length || full.length ? dates : picked,
      full: full.map((id) => {
        const visit = visitsState.list.find((v) => v.id === id);
        return longDate(visit ? visit.date : id);
      }),
      invites: data.invites === true && !!payload.email,
      textsLive: data.textsLive === true,
      needsStart: data.needsStart === true
    };
    attempt = null;
    keepDates(result.dates);
    clearAnswers();
    $('form').reset();
    $('topic-line').textContent = '';
    paintTopics();
    paintWays();
    paintDates();
    paintSend();
    window.history.replaceState(null, '', '#in');
    currentStep = null;
    route(true);
    if (IPHONE && result.dates.length) window.history.replaceState(null, '', mineHash());
  }

  // ---------- you're in ----------

  function doneLine() {
    const lines = [];
    if (result.invites) lines.push(result.textsLive ? 'Your calendar invites are on the way.' : 'Your calendar invites are on the way to your email.');
    if (result.needsStart) lines.push('Texts are off for your number. To get them again, text START to the number our texts came from.');
    else if (result.textsLive) lines.push('Watch for a text from us in the next minute.');
    return lines.join(' ');
  }

  function fitTitle() {
    const title = $('in-title');
    title.classList.remove('wrap');
    title.style.fontSize = '';
    let size = parseFloat(window.getComputedStyle(title).fontSize);
    while (title.scrollWidth > title.clientWidth && size > 30) {
      size -= 2;
      title.style.fontSize = size + 'px';
    }
    if (title.scrollWidth > title.clientWidth) title.classList.add('wrap');
  }

  function boardText(visit) {
    const date = parseDate(visit.date);
    return [DAYS[date.getUTCDay()].slice(0, 3), MONTHS[date.getUTCMonth()].slice(0, 3),
      String(date.getUTCDate()).padStart(2, ' ')].join(' ').toUpperCase();
  }

  // Split-flap board: letters spin, then each lands on the real one.
  function flapBoard(board, dates) {
    window.clearInterval(flapTimer);
    const cells = [];
    const rows = dates.slice(0, 6).map((visit, r) => {
      const row = el('div', 'flaps');
      row.setAttribute('aria-hidden', 'true');
      boardText(visit).split('').forEach((ch, i) => {
        const cell = el('span', 'flap');
        cells.push({ node: cell, ch: ch.trim(), stop: 6 + r * 6 + i, seed: i * 5 + r * 11 });
        row.appendChild(cell);
      });
      return row;
    });
    board.replaceChildren(...rows);
    const more = dates.length - 6;
    if (more > 0) board.appendChild(el('div', 'more', 'and ' + more + ' more'));
    const labels = dates.slice(0, 6).map((v) => longDate(v.date));
    if (more > 0) labels.push('and ' + more + ' more');
    board.setAttribute('aria-label', 'Your dates: ' + labels.join(', '));
    board.hidden = !dates.length;
    spin(cells, reducedMotion() ? Infinity : 0);
  }

  function spin(cells, start) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let t = start;
    const paint = () => {
      let moving = false;
      cells.forEach((c) => {
        const landed = !c.ch || t >= c.stop;
        c.node.textContent = landed ? c.ch : letters[(t * 7 + c.seed) % letters.length];
        if (!landed) moving = true;
      });
      return moving;
    };
    if (!paint()) return;
    flapTimer = window.setInterval(() => {
      t += 1;
      if (!paint()) window.clearInterval(flapTimer);
    }, 65);
  }

  function renderDone() {
    $('in-title').textContent = "You're in, " + result.first;
    flapBoard($('board'), result.dates);
    $('full-note').hidden = !result.full.length;
    $('full-note').textContent = result.full.length
      ? "These dates filled up, so we couldn't hold them: " + result.full.join(', ') + '.' : '';
    $('in-note').textContent = '5 days before each visit, we\'ll ' + (result.textsLive && !result.needsStart ? 'text' : 'send') + " you what's on the schedule";
    $('in-line').textContent = doneLine();
    $('step-in').querySelector('[data-ics]').hidden = !result.dates.length;
    $('step-in').querySelector('[data-share-status]').textContent = '';
    window.requestAnimationFrame(fitTitle);
    if (document.fonts) document.fonts.ready.then(fitTitle);
  }

  // ---------- your visits ----------

  function clock(text) {
    const [h, m] = String(text).split(':').map(Number);
    return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? 'am' : 'pm');
  }

  function timesOf(visit) {
    const followup = visit.type === 'friday_followup';
    return [visit.start || (followup ? '16:00' : '09:30'), visit.end || (followup ? '17:30' : '11:30')];
  }

  function paintNext() {
    const next = myDates()[0];
    if (next) $('mine-next').textContent = 'Next up: ' + longDate(next.date) + ', ' + timesOf(next).map(clock).join(' to ') + ' at the Texas Capitol';
  }

  function renderMine() {
    flapBoard($('mine-board'), myDates());
    paintNext();
    $('step-mine').querySelector('[data-share-status]').textContent = '';
  }

  // ---------- put the app on the phone ----------

  function installed() {
    return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  }

  function paintInstall() {
    const show = !installed() && (IPHONE || ANDROID || !!installPrompt);
    document.querySelectorAll('[data-install]').forEach((b) => {
      b.hidden = !show;
      b.textContent = 'Put this app on my ' + (IPHONE || ANDROID ? 'phone' : 'computer');
    });
    // One main button: installing, or sharing once the app is on the phone.
    $('step-in').querySelector('[data-share]').className = show ? 'link' : 'cut big';
  }

  function installSteps() {
    if (INSIDE_ANOTHER_APP) {
      const browser = IPHONE ? 'Safari' : 'Chrome';
      return ['This page opened inside another app. Copy the link below.', 'Open ' + browser + ' and paste it in the address bar.',
        'Tap "Put this app on my phone" there.'];
    }
    if (IPHONE) {
      const first = /CriOS|FxiOS|EdgiOS/.test(AGENT) ? 'Tap the Share button in the address bar or menu.'
        : 'Tap the three dots next to the address bar, then Share. On an older iPhone, Share is at the bottom of the screen.';
      return [first, 'Tap "Add to Home Screen". You may need to scroll down or tap "View More" to see it.',
        'Leave "Open as Web App" on if you see it, then tap Add.'];
    }
    return ['Open your browser menu. It is usually three dots in a corner.', 'Tap "Add to Home screen" or "Install app".', 'Tap Install or Add.'];
  }

  async function install() {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      prompt.prompt();
      await prompt.userChoice;
      paintInstall();
      return;
    }
    if (IPHONE && myDates().length && ['in', 'mine'].includes(currentStep)) window.history.replaceState(null, '', mineHash());
    $('install-steps').replaceChildren(...installSteps().map((line) => el('li', '', line)));
    $('install-copy').hidden = !INSIDE_ANOTHER_APP;
    $('install-status').textContent = '';
    $('install').showModal();
  }

  function setUpInstall() {
    // Without a manifest an iPhone app opens the address it was added from, which is how the dates carry over.
    if (!IPHONE) {
      const link = el('link');
      link.rel = 'manifest';
      link.href = 'app.webmanifest';
      document.head.appendChild(link);
    }
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      installPrompt = event;
      paintInstall();
    });
    window.addEventListener('appinstalled', () => {
      installPrompt = null;
      document.querySelectorAll('[data-install]').forEach((b) => { b.hidden = true; });
      $('step-in').querySelector('[data-share]').className = 'cut big';
    });
    document.querySelectorAll('[data-install]').forEach((b) => b.addEventListener('click', install));
    $('install-close').addEventListener('click', () => $('install').close());
    $('install-copy').addEventListener('click', () => copyLink(window.location.href, $('install-status')));
    paintInstall();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the page works without it */ });
  }

  // ---------- calendar file ----------

  function icsText(text) {
    return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  }

  // Lines longer than 75 bytes continue on the next line after a space.
  function fold(line) {
    const encoder = new TextEncoder();
    let out = '';
    let size = 0;
    for (const ch of line) {
      const bytes = encoder.encode(ch).length;
      if (size + bytes > 75) { out += '\r\n '; size = 1; }
      out += ch;
      size += bytes;
    }
    return out;
  }

  function icsStamp(date, time) {
    return date.replace(/-/g, '') + 'T' + String(time).replace(':', '').padStart(4, '0') + '00';
  }

  function icsEvent(visit, now) {
    const followup = visit.type === 'friday_followup';
    const [start, end] = timesOf(visit);
    const about = "You're coming to the Texas Capitol with Intentional Data Collective. " +
      "We'll send you what's on the schedule 5 days before. We'll send the meeting point before your visit.";
    return [
      'BEGIN:VEVENT',
      'UID:visit-' + visit.date + '-' + (followup ? 'followup' : 'visit') + '@capitol.intentionaldata.org',
      'DTSTAMP:' + now,
      'DTSTART;TZID=America/Chicago:' + icsStamp(visit.date, start),
      'DTEND;TZID=America/Chicago:' + icsStamp(visit.date, end),
      'SUMMARY:' + icsText(followup ? 'Capitol follow-up' : 'Capitol visit'),
      'LOCATION:' + icsText('Texas Capitol, Austin, TX'),
      'DESCRIPTION:' + icsText(about),
      'END:VEVENT'
    ];
  }

  function buildIcs(dates) {
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const zone = [
      'BEGIN:VTIMEZONE', 'TZID:America/Chicago',
      'BEGIN:DAYLIGHT', 'DTSTART:20070311T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
      'TZOFFSETFROM:-0600', 'TZOFFSETTO:-0500', 'TZNAME:CDT', 'END:DAYLIGHT',
      'BEGIN:STANDARD', 'DTSTART:20071104T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
      'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0600', 'TZNAME:CST', 'END:STANDARD',
      'END:VTIMEZONE'
    ];
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Intentional Data Collective//Capitol visits//EN',
      'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
      .concat(zone, ...dates.map((visit) => icsEvent(visit, now)), 'END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  function downloadIcs() {
    const blob = new Blob([buildIcs(currentStep === 'in' ? result.dates : myDates())], { type: 'text/calendar;charset=utf-8' });
    const link = el('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'capitol-visits.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  // ---------- share ----------

  async function copyLink(url, status) {
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied.';
    } catch (e) {
      status.textContent = 'Copy this link: ' + url;
    }
  }

  async function share(event) {
    const status = event.currentTarget.parentNode.querySelector('[data-share-status]');
    const url = window.location.origin + window.location.pathname;
    if (navigator.share) {
      try { await navigator.share({ title: 'Talk to your legislators about AI', url: url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    await copyLink(url, status);
  }

  // ---------- start ----------

  function buildConsent() {
    const bold = cfg.CONSENT_BOLD;
    const text = cfg.CONSENT_TEXT;
    const startsBold = text.startsWith(bold);
    $('consent-text').append(el('strong', '', startsBold ? bold : ''), startsBold ? text.slice(bold.length) : text);
  }

  function listen() {
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
    Object.keys(FIELD_INPUTS).forEach((code) => {
      $(FIELD_INPUTS[code]).addEventListener('input', () => {
        setFieldError(code, '');
        $('err-form').textContent = '';
        paintSend();
      });
      $(FIELD_INPUTS[code]).addEventListener('change', paintSend);
    });
    $('form').addEventListener('submit', submit);
    $('dates-retry').addEventListener('click', () => { loadVisits(); $('h-dates').focus(); });
    document.querySelectorAll('[data-ics]').forEach((b) => b.addEventListener('click', downloadIcs));
    document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', share));
    window.addEventListener('hashchange', () => route(true));
    window.addEventListener('resize', () => { if (currentStep === 'in') fitTitle(); });
  }

  buildTopics();
  buildWays();
  buildConsent();
  listen();
  setUpInstall();
  paintMineLink();
  paintSend();
  route(false);
  loadVisits();
})();
