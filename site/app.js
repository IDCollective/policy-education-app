// Sign-up page. No dependencies. Answers and server values only reach the page as text.
(function () {
  'use strict';

  const cfg = window.CAPITOL || {};
  // The address may wrap after the @ on a small phone, never inside a word.
  document.querySelectorAll('[data-contact]').forEach((el) => {
    const [name, domain] = cfg.CONTACT_EMAIL.split('@');
    const link = document.createElement('a');
    link.href = 'mailto:' + cfg.CONTACT_EMAIL;
    link.append(name + '@', document.createElement('wbr'), domain);
    el.replaceChildren(link);
  });
  document.querySelectorAll('[data-consent]').forEach((el) => { el.textContent = cfg.CONSENT_TEXT; });
  if (!document.getElementById('app')) return;

  const STEPS = ['start', 'support', 'topics', 'pick', 'how', 'texts', 'you', 'in', 'bills', 'bill', 'hearings', 'act', 'ai', 'report', 'basics'];
  const STORE = 'capitol-answers';
  const TIMEOUT_MS = 20000;
  const MINE = 'capitol-my-topics';
  const MY_BILLS = 'capitol-my-bills';
  const FINISHED_BILLS = 'capitol-finished-bills';
  const PER_TOPIC = 3;
  const SHOW_FIRST = 6;
  const SAVED_BILLS = 'capitol-bills';
  const SAVED_HEARINGS = 'capitol-hearings';
  const DONE = 'capitol-lessons-done';
  // The five days of a bill, in order.
  const DAYS_OF_A_BILL = [['bill_plain', 'What it would do'], ['who_it_affects', 'Who it affects'], ['who_wrote', "Who's behind it"],
    ['what_to_ask', 'Questions to ask'], ['speak_up', 'Where it stands, and how to speak up']];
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
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const TRY_AGAIN = "That didn't go through. Your answers are still here, so please try again.";
  const ERRORS = {
    first_name: 'Please add your first name, using letters only, up to 40.',
    last_initial: 'Please add one letter for your last initial.',
    phone: "That number doesn't look right. Use a 10-digit US mobile number.",
    email: "That email doesn't look right. Please check it.",
    topics: 'Please pick 1 to 3 topics.',
    bills: 'The list of bills changed. Please check your picks.',
    texts: 'Please keep at least one kind of text on.',
    consent: 'Please check the box so we can text you.',
    busy: TRY_AGAIN,
    server: TRY_AGAIN,
    bad_request: TRY_AGAIN,
    network: TRY_AGAIN
  };
  const FIELD_INPUTS = { first_name: 'first', last_initial: 'last', phone: 'phone', email: 'email', consent: 'ok' };
  const STEP_ERRORS = { topics: ['topics', 'topics'], bills: ['pick', 'bills'], texts: ['texts', 'texts'] };

  const $ = (id) => document.getElementById(id);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const answers = loadAnswers();
  const billsState = { status: 'loading', list: savedBills(), hearings: savedHearings() };
  let textsLive = false;
  let requireEmail = false;
  let result = null;
  let attempt = null;
  let sending = false;
  let currentStep = null;
  let currentBill = null;
  let actBills = '';
  let report = null;
  let telling = false;
  let reportAbout = '';
  let complaint = null;
  let reporting = false;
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

  // ---------- storage (choices only, never who the person is) ----------

  function knownTopics(list) {
    const known = (cfg.TOPICS || []).map((t) => t.id);
    return Array.isArray(list) ? list.filter((id, i) => known.includes(id) && list.indexOf(id) === i).slice(0, 3) : [];
  }

  function read(store, name) {
    try { return JSON.parse(window[store].getItem(name)); } catch (e) { return null; /* storage may be blocked */ }
  }

  function keep(store, name, data) {
    try { window[store].setItem(name, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }

  // Everything is on until someone turns it off.
  function knownTexts(list) {
    const all = cfg.TEXTS.map((t) => t.id);
    return Array.isArray(list) ? all.filter((id) => list.includes(id)) : all;
  }

  // By topic: the bill numbers someone picked, or 'ours' when they left it to us.
  function knownPicks(saved) {
    const picks = {};
    if (!saved || typeof saved !== 'object') return picks;
    (cfg.TOPICS || []).forEach(({ id }) => {
      if (saved[id] === 'ours') picks[id] = 'ours';
      else if (Array.isArray(saved[id])) picks[id] = saved[id].filter((b) => typeof b === 'string').slice(0, PER_TOPIC);
    });
    return picks;
  }

  function loadAnswers() {
    const saved = read('sessionStorage', STORE) || {};
    return { topics: knownTopics(saved.topics), picks: knownPicks(saved.picks), texts: knownTexts(saved.texts) };
  }

  function saveAnswers() {
    keep('sessionStorage', STORE, answers);
  }

  function clearAnswers() {
    answers.topics = [];
    answers.picks = {};
    answers.texts = knownTexts();
    try { window.sessionStorage.removeItem(STORE); } catch (e) { /* ignore */ }
  }

  // The topics someone signed up for, so the app can put their bills first. Never who the person is.
  function myTopics() {
    return knownTopics(read('localStorage', MINE));
  }

  // On iPhone the home screen app cannot see what Safari saved, so the address it opens carries the topics.
  function billsHash() {
    const mine = myTopics();
    return '#bills' + (IPHONE && mine.length ? '/' + mine.join('.') : '');
  }

  function takeTopicsFromAddress(asked) {
    if (!asked.startsWith('bills/') || myTopics().length) return;
    const topics = knownTopics(asked.slice(6).split('.'));
    if (topics.length) keep('localStorage', MINE, topics);
  }

  // ---------- steps and history ----------

  function firstMissing(step) {
    if (step === 'in') return result ? null : myTopics().length ? 'bills' : 'start';
    // The contact step opens on its own, so anyone can read what the checkbox says. Sending still asks for topics first.
    if (['pick', 'how', 'texts'].includes(step) && !answers.topics.length) return 'topics';
    if (step === 'you' && !answers.texts.length) return 'texts';
    return null;
  }

  // The text that says someone finished carries those bills, like #next/HB-605.SB-293, and opens the page for acting on them.
  function fromFinishText(asked) {
    if (!/^next(\/|$)/.test(asked)) return asked;
    const ids = billIds(asked.slice(5));
    const before = savedIds(FINISHED_BILLS);
    keep('localStorage', FINISHED_BILLS, before.concat(ids.filter((id) => !before.includes(id))));
    const to = 'act' + (ids.length ? '/' + ids.map(slug).join('.') : '');
    window.history.replaceState(null, '', '#' + to);
    return to;
  }

  const billIds = (text) => text.split('.').map((s) => s.toUpperCase().replace('-', ' ')).filter((id, i, all) => /^[HS](B|R|JR|CR) \d{1,5}$/.test(id) && all.indexOf(id) === i).slice(0, 20);

  function savedIds(name) {
    const list = read('localStorage', name);
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  }

  function route(moveFocus) {
    const asked = fromFinishText(window.location.hash.slice(1));
    const name = asked.split('/')[0];
    takeTopicsFromAddress(asked);
    const wanted = STEPS.includes(name) ? name : installed() && !asked ? 'bills' : 'start';
    const step = firstMissing(wanted) || wanted;
    const billId = step === 'bill' ? asked.slice(5) : null;
    const hash = step === 'bills' ? billsHash() : step === 'bill' || step === 'act' || step === 'report' ? '#' + asked : '#' + step;
    if (hash !== window.location.hash && (asked || step === 'bills')) window.history.replaceState(null, '', hash);
    const forBills = step === 'act' ? asked.slice(4) : '';
    const moved = forBills !== actBills;
    actBills = forBills;
    const about = step === 'report' ? asked.slice(7) : '';
    const otherReport = step === 'report' && about !== reportAbout;
    if (step === 'report') reportAbout = about;
    // From a bill or a lesson, the report link already knows which one.
    $('always-report').href = '#report' + (step === 'bill' ? '/' + billId : '');
    if (otherReport || step !== currentStep || billId !== currentBill || (step === 'act' && moved)) show(step, billId, moveFocus);
  }

  function show(step, billId, moveFocus) {
    currentStep = step;
    currentBill = billId;
    STEPS.forEach((name) => { $('step-' + name).hidden = name !== step; });
    window.scrollTo(0, 0);
    if (step === 'pick') renderPicks();
    if (step === 'in') renderDone();
    if (step === 'bills') renderBills();
    if (step === 'bill') renderBill();
    if (step === 'hearings') renderHearings();
    if (step === 'act') renderAct(true);
    if (step === 'report') renderReport(true);
    if (moveFocus) $('step-' + step).querySelector('h1').focus({ preventScroll: true });
  }

  function go(step) {
    window.location.hash = step === 'bills' ? billsHash().slice(1) : step;
  }

  // ---------- topics ----------

  function topicIcon(i) {
    return svg('svg', { class: 'icon', viewBox: '0 0 40 40', 'aria-hidden': 'true' },
      [stroke(ICONS[i][0], '#1E4A20', 3), stroke(ICONS[i][1], '#E87722', 3)]);
  }

  function buildTopics() {
    cfg.TOPICS.forEach((topic, i) => {
      const button = el('button', 'topic');
      button.type = 'button';
      button.dataset.id = topic.id;
      button.style.animationDelay = (i * 0.04) + 's';
      button.append(topicIcon(i), el('span', '', topic.label));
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

  // ---------- which bills ----------

  // A bill can sit in two topics. It shows under the first one this person chose, the same way the texts work.
  function pickGroups() {
    const finished = savedIds(FINISHED_BILLS);
    return answers.topics.map((id) => {
      const i = cfg.TOPICS.findIndex((t) => t.id === id);
      return { id: id, label: cfg.TOPICS[i].label, icon: i, bills: billsState.list.filter((b) => !finished.includes(b.id) && b.topics.find((t) => answers.topics.includes(t)) === id) };
    });
  }

  const ours = (group) => group.bills.slice(0, PER_TOPIC).map((b) => b.id);

  // With 3 or fewer bills there is nothing to choose, so they start on.
  function leftToUs(group) {
    return answers.picks[group.id] === 'ours' || (!answers.picks[group.id] && group.bills.length <= PER_TOPIC);
  }

  function pickedIn(group) {
    if (leftToUs(group)) return ours(group);
    return (answers.picks[group.id] || []).filter((id) => group.bills.some((b) => b.id === id));
  }

  const picksReady = () => pickGroups().every((g) => !g.bills.length || pickedIn(g).length > 0);

  function pickBill(group, id) {
    const now = pickedIn(group);
    let line = '';
    $('err-bills').textContent = '';
    if (now.includes(id)) answers.picks[group.id] = now.filter((x) => x !== id);
    else if (now.length < PER_TOPIC) answers.picks[group.id] = now.concat(id);
    else line = "That's 3. Tap one off to swap it.";
    saveAnswers();
    paintPicks();
    $('picks').querySelector('[data-line="' + group.id + '"]').textContent = line;
  }

  function pickRow(group, bill) {
    const label = el('label', 'choice');
    const box = el('span', 'box');
    const input = el('input');
    input.type = 'checkbox';
    input.dataset.id = bill.id;
    input.addEventListener('change', () => pickBill(group, bill.id));
    box.append(input, svg('svg', { 'aria-hidden': 'true', width: 52, height: 48, viewBox: '0 0 52 48' }, [stroke('M10 28 L21 39 L47 6', '#E87722', 7)]));
    const words = el('span', 'choice-words');
    words.append(el('strong', '', bill.title), el('span', 'bill-no', bill.id));
    label.append(box, words);
    return label;
  }

  function pickSection(group) {
    const section = el('fieldset', 'pick');
    section.dataset.topic = group.id;
    const title = el('legend');
    title.append(topicIcon(group.icon), el('span', '', group.label));
    section.append(title);
    if (!group.bills.length) {
      section.append(el('p', 'none', 'Nothing new here yet. We\'ll pick for you when more bills are ready.'));
      return section;
    }
    const count = el('p', 'pick-count');
    count.setAttribute('role', 'status');
    const top = el('div', 'pick-top');
    top.append(count);
    section.append(top);
    if (group.bills.length > PER_TOPIC) {
      const us = el('button', 'link', 'Pick for me');
      us.type = 'button';
      us.addEventListener('click', () => { answers.picks[group.id] = 'ours'; $('err-bills').textContent = ''; saveAnswers(); paintPicks(); });
      top.append(us);
    }
    const rows = group.bills.map((bill) => pickRow(group, bill));
    section.append(...rows);
    // A long list opens in two parts. Anything already picked stays in sight.
    const late = group.bills.length > SHOW_FIRST + 2 ? rows.slice(SHOW_FIRST).filter((r) => !pickedIn(group).includes(r.querySelector('input').dataset.id)) : [];
    if (late.length) {
      late.forEach((r) => { r.hidden = true; });
      const more = el('button', 'link', 'Show all ' + group.bills.length + ' bills');
      more.type = 'button';
      more.addEventListener('click', () => {
        late.forEach((r) => { r.hidden = false; });
        late[0].querySelector('input').focus();
        more.remove();
      });
      section.append(more);
    }
    const line = el('p', 'pick-line');
    line.dataset.line = group.id;
    line.setAttribute('aria-live', 'polite');
    section.append(line);
    return section;
  }

  function renderPicks() {
    const none = !billsState.list.length;
    $('pick-status').textContent = !none ? '' : billsState.status === 'loading' ? 'Loading the bills.'
      : "We couldn't load the bills, so we'll pick for you. You can change them any time.";
    $('past-note').hidden = none || !savedIds(FINISHED_BILLS).length;
    $('picks').replaceChildren(...(none ? [] : pickGroups().map(pickSection)));
    paintPicks();
  }

  function paintPicks() {
    if (billsState.list.length) pickGroups().forEach((group) => {
      const section = $('picks').querySelector('[data-topic="' + group.id + '"]');
      if (!section || !group.bills.length) return;
      const on = pickedIn(group);
      section.querySelectorAll('input').forEach((input) => { input.checked = on.includes(input.dataset.id); if (input.checked) input.closest('label').hidden = false; });
      section.querySelector('.pick-count').textContent = on.length + ' of ' + Math.min(PER_TOPIC, group.bills.length) + ' picked';
      section.querySelector('.pick-line').textContent = '';
    });
    const wait = !billsState.list.length && billsState.status === 'loading';
    const ready = !wait && picksReady();
    $('next-pick').disabled = !ready;
    $('next-pick').textContent = ready || wait ? 'Next' : answers.topics.length > 1 ? 'Pick at least one in each' : 'Pick at least one';
  }

  // Only the topics they chose for themselves. The Sheet picks the rest.
  function picksToSend() {
    const picks = {};
    pickGroups().forEach((g) => { if (g.bills.length && !leftToUs(g)) picks[g.id] = pickedIn(g); });
    return picks;
  }

  // ---------- which texts ----------

  function buildChoices() {
    cfg.TEXTS.forEach((kind) => {
      const label = el('label', 'choice');
      const box = el('span', 'box');
      const input = el('input');
      input.type = 'checkbox';
      input.dataset.id = kind.id;
      input.addEventListener('change', () => {
        answers.texts = knownTexts(input.checked ? answers.texts.concat(kind.id) : answers.texts.filter((id) => id !== kind.id));
        $('err-texts').textContent = '';
        saveAnswers();
        paintChoices();
      });
      box.append(input, svg('svg', { 'aria-hidden': 'true', width: 52, height: 48, viewBox: '0 0 52 48' }, [stroke('M10 28 L21 39 L47 6', '#E87722', 7)]));
      const words = el('span', 'choice-words');
      words.append(el('strong', '', kind.label), el('span', '', kind.line));
      label.append(box, words);
      $('choices').appendChild(label);
    });
    paintChoices();
  }

  function paintChoices() {
    $('choices').querySelectorAll('input').forEach((input) => { input.checked = answers.texts.includes(input.dataset.id); });
    const any = answers.texts.length > 0;
    $('next-texts').disabled = !any;
    $('next-texts').textContent = any ? 'Next' : 'Keep at least one on';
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

  // ---------- the bills ----------

  const slug = (id) => id.replace(' ', '-');

  function isBill(b) {
    return b && /^[HS](B|R|JR|CR) \d+$/.test(b.id) && Array.isArray(b.topics) && typeof b.title === 'string' && b.title !== '' &&
      typeof b.summary === 'string' && /^https:\/\/capitol\.texas\.gov\//.test(b.url);
  }

  // The last copy, so the bills can be read without a signal.
  function savedBills() {
    const list = read('localStorage', SAVED_BILLS);
    return Array.isArray(list) ? list.filter(isBill) : [];
  }

  async function loadBills() {
    billsState.status = 'loading';
    paintBills();
    try {
      if (!cfg.ENDPOINT) throw new Error('not open yet');
      const data = await requestJson(cfg.ENDPOINT + (cfg.ENDPOINT.includes('?') ? '&' : '?') + 'action=bills');
      if (!data || data.ok !== true || !Array.isArray(data.bills)) throw new Error('bad answer');
      textsLive = data.textsLive === true;
      requireEmail = data.requireEmail === true;
      billsState.list = data.bills.filter(isBill);
      billsState.status = 'ready';
      billsState.hearings = Array.isArray(data.hearings) ? data.hearings.filter(isHearing) : [];
      keep('localStorage', SAVED_BILLS, billsState.list);
      keep('localStorage', SAVED_HEARINGS, billsState.hearings);
    } catch (e) {
      billsState.status = 'failed';
    }
    paintEmailLabel();
    paintSend();
    paintBills();
  }

  function paintBills() {
    if (currentStep === 'pick') renderPicks();
    if (currentStep === 'bills') renderBills();
    if (currentStep === 'bill') renderBill();
    if (currentStep === 'hearings') renderHearings();
    if (currentStep === 'act') renderAct(false);
    if (currentStep === 'report') renderReport(false);
  }

  function billsMessage() {
    if (billsState.list.length) return '';
    if (billsState.status === 'loading') return 'Loading the bills.';
    if (billsState.status === 'failed' && cfg.ENDPOINT && cfg.SIGNUP_OPEN) return "We couldn't load the bills.";
    return 'The first bills are on the way. Please check back soon.';
  }

  // Each bill shows once, under the first of its topics on the page. The person's own topics come first.
  function billGroups() {
    const mine = myTopics();
    const order = cfg.TOPICS.map((t, i) => ({ id: t.id, label: t.label, icon: i, mine: mine.includes(t.id), bills: [] }))
      .sort((a, b) => b.mine - a.mine || a.icon - b.icon);
    billsState.list.forEach((bill) => {
      const home = bill.topics.find((t) => mine.includes(t));
      const group = order.find((g) => (home ? g.id === home : bill.topics.includes(g.id)));
      if (group) group.bills.push(bill);
    });
    const following = myBills();
    order.forEach((g) => g.bills.sort((a, b) => following.includes(b.id) - following.includes(a.id)));
    return order.filter((g) => g.bills.length || g.mine);
  }

  const myBills = () => savedIds(MY_BILLS);

  function billRow(bill) {
    const link = el('a', 'bill-row');
    link.href = '#bill/' + slug(bill.id);
    link.append(el('span', 'bill-name', bill.title), el('span', 'bill-no', bill.id));
    const total = lessonsOf(bill).length;
    const done = doneDays(bill).length;
    const facts = savedIds(FINISHED_BILLS).includes(bill.id) ? ['You finished this by text'] : myBills().includes(bill.id) ? ['You follow this'] : [];
    if (hearingsFor(bill).length) facts.push('Hearing ' + longDate(hearingsFor(bill)[0].date));
    if (total) facts.push(done >= total ? 'Finished' : done ? done + ' of ' + total + ' lessons done' : total + ' lessons');
    if (facts.length) link.append(el('span', 'bill-facts', facts.join('. ')));
    const item = el('li');
    item.appendChild(link);
    return item;
  }

  function renderBills() {
    const mine = myTopics();
    $('bills-intro').textContent = mine.length ? 'Yours come first' : 'Tap one to learn it, a day at a time or all at once';
    $('bills-status').textContent = billsMessage();
    $('bills-retry').hidden = !(cfg.ENDPOINT && billsState.status === 'failed' && !billsState.list.length);
    $('bills-signup').textContent = mine.length ? 'Change my topics, bills or texts' : 'Get these by text';
    $('bill-list').replaceChildren(...(billsState.list.length ? billGroups() : []).map((group) => {
      const section = el('section', 'bill-group' + (group.mine ? ' mine' : ''));
      const title = el('h2');
      title.append(topicIcon(group.icon), el('span', '', group.label));
      const list = el('ul');
      list.append(...group.bills.map(billRow));
      if (!group.bills.length) list.append(el('li', 'none', 'Nothing here yet. We will add bills as we get to them.'));
      section.append(title, list);
      return section;
    }));
  }

  const isCapitol = (url) => /^https:\/\/((www\.)?(house|senate)\.texas\.gov|capitol\.texas\.gov)\//.test(url);

  // currentBill is "HB-605" for the bill's own page, or "HB-605/2" for its second lesson.
  function openBill() {
    const id = String(currentBill).split('/')[0].toLowerCase();
    return billsState.list.find((b) => slug(b.id).toLowerCase() === id) || null;
  }

  function lessonsOf(bill) {
    const list = Array.isArray(bill.lessons) ? bill.lessons : [];
    return DAYS_OF_A_BILL.map(([kind, label], i) => ({ day: i + 1, label: label, data: list.find((l) => l && l.kind === kind && l.headline && l.body) }))
      .filter((l) => l.data);
  }

  function doneDays(bill) {
    const done = read('localStorage', DONE) || {};
    return Array.isArray(done[slug(bill.id)]) ? done[slug(bill.id)] : [];
  }

  function markDone(bill, day) {
    const done = read('localStorage', DONE) || {};
    done[slug(bill.id)] = doneDays(bill).filter((d) => d !== day).concat(day);
    keep('localStorage', DONE, done);
  }

  function outLink(text, url) {
    const link = el('a', '', text);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    return link;
  }

  function check() {
    return svg('svg', { class: 'check', width: 30, height: 28, viewBox: '0 0 52 48', role: 'img', 'aria-label': 'Finished' }, [stroke('M10 28 L21 39 L47 6', '#E87722', 8)]);
  }

  // A blank line starts a paragraph and a line starting with "- " is a list item. Everything lands as plain text.
  function writeBody(text) {
    const out = [];
    String(text).replace(/\r/g, '').split(/\n\s*\n/).forEach((block) => {
      let list = null;
      let words = [];
      const flush = () => { if (words.length) out.push(el('p', '', words.join(' '))); words = []; };
      block.split('\n').map((line) => line.trim()).filter(Boolean).forEach((line) => {
        if (line.startsWith('- ')) {
          flush();
          if (!list) { list = el('ul'); out.push(list); }
          list.append(el('li', '', line.slice(2)));
        } else {
          list = null;
          words.push(line);
        }
      });
      flush();
    });
    return out;
  }

  function sideBySide(data) {
    if (!data.quote || !data.plain) return [];
    const box = el('figure', 'words');
    const bill = el('blockquote', 'bill-words');
    bill.append(el('p', 'words-label', "The bill's own words"), el('p', '', data.quote));
    if (data.where) bill.append(el('p', 'words-where', data.where));
    const plain = el('figcaption', 'plain-words');
    plain.append(el('p', 'words-label', 'In plain words'), el('p', '', data.plain));
    box.append(bill, plain);
    return [box];
  }

  // What the letters in this bill's number mean, and what that changes.
  function letters(bill) {
    const kind = bill.id.split(' ')[0];
    const house = kind[0] === 'H';
    const chamber = house ? 'House' : 'Senate';
    const names = { B: ' Bill', JR: ' Joint Resolution', CR: ' Concurrent Resolution', R: ' Resolution' };
    const rest = {
      B: 'It starts in the Texas ' + chamber + ', then has to pass the ' + (house ? 'Senate' : 'House') + ' too before the governor decides.',
      JR: 'It starts in the Texas ' + chamber + '. Two thirds of each chamber has to agree, and then Texas voters decide.',
      CR: 'It starts in the Texas ' + chamber + ' and both chambers vote on it. It does not make a new law.',
      R: 'Only the Texas ' + chamber + ' votes on it. It does not make a new law.'
    };
    const type = kind.slice(1);
    const box = el('details', 'letters');
    box.append(el('summary', '', 'What does ' + kind + ' mean?'), el('p', '', kind + ' stands for ' + chamber + names[type] + '. ' + rest[type]));
    if (type === 'B') {
      box.append(el('p', '', house
        ? 'For you, that means House members hear it first. When it gets a House hearing, you can comment online from home. In the Senate, you call, write or go in person.'
        : 'For you, that means senators hear it first, and the Senate has no online comment page. Early on, you call, write or go in person. If it reaches the House, you can comment online from home.'));
    }
    const more = el('p');
    const link = el('a', '', 'More on HB, SB and how a bill moves');
    link.href = '#basics';
    more.append(link);
    box.append(more);
    return box;
  }

  function renderOverview(bill, lessons) {
    const done = doneDays(bill);
    const parts = [letters(bill), el('p', 'lead', bill.summary)];
    hearingsFor(bill).forEach((h) => parts.push(hearingCard(h, bill)));
    if (lessons.length) {
      const list = el('ol', 'days');
      lessons.forEach((lesson) => {
        const link = el('a');
        link.href = '#bill/' + slug(bill.id) + '/' + lesson.day;
        const words = el('span', 'day-words');
        words.append(el('span', 'day-label', lesson.label), el('span', 'day-headline', lesson.data.headline));
        link.append(el('span', 'day-no', String(lesson.day)), words);
        if (done.includes(lesson.day)) link.append(check());
        const item = el('li');
        item.append(link);
        list.append(item);
      });
      parts.push(el('h2', '', lessons.length === 5 ? 'Learn it in five days, or all at once' : 'Learn it'), list);
    } else {
      [['Who it affects', bill.affects], ['Who wrote it', bill.author]].forEach(([label, text]) => { if (text) parts.push(el('h2', '', label), el('p', '', text)); });
    }
    parts.push(...matchList(bill));
    if (bill.status) parts.push(el('h2', '', 'Where it stands'), el('p', '', bill.status));
    if (isCapitol(bill.historyUrl)) { const p = el('p'); p.append(outLink("Follow it on the Legislature's site", bill.historyUrl)); parts.push(p); }
    return parts;
  }

  function renderLesson(bill, lesson) {
    const data = lesson.data;
    const parts = writeBody(data.body).concat(sideBySide(data));
    if (lesson.day === 5) {
      hearingsFor(bill).forEach((h) => parts.push(hearingCard(h, bill)));
      const p = el('p');
      const link = el('a', '', 'See every way to speak up');
      link.href = '#hearings';
      const act = el('a', '', 'Take action, and tell us what you did');
      act.href = '#act/' + slug(bill.id);
      const more = el('p');
      more.append(act);
      p.append(link);
      parts.push(more, p);
    }
    if (isCapitol(data.source)) {
      const p = el('p', 'source', 'Where this comes from: ');
      p.append(outLink(lesson.day === 3 && !data.source.includes('capitol.texas.gov') ? 'the official member page' : 'the bill on the Legislature\'s site', data.source));
      parts.push(p);
    }
    return parts;
  }

  function renderBill() {
    const bill = openBill();
    const page = $('step-bill');
    const lessons = bill ? lessonsOf(bill) : [];
    const day = Number(String(currentBill).split('/')[1]) || 0;
    const lesson = lessons.find((l) => l.day === day) || null;
    const after = lesson ? lessons.find((l) => l.day > day) : null;
    ['bill-url', 'bill-next', 'bill-go'].forEach((id) => { $(id).hidden = !bill; });
    page.querySelector('[data-share]').hidden = !bill;
    page.querySelector('[data-share-status]').textContent = '';
    $('bill-back').textContent = lesson ? 'All of ' + bill.id : 'All the bills';
    $('bill-back').href = lesson ? '#bill/' + slug(bill.id) : billsHash();
    $('bill-title').textContent = lesson ? lesson.data.headline : bill ? bill.title : billsState.status === 'loading' ? 'Getting the bill' : "We don't have that bill here";
    $('bill-id').textContent = !bill ? '' : lesson ? bill.id + ', day ' + lesson.day + ': ' + lesson.label : bill.id;
    $('bill-body').replaceChildren(...(!bill ? [] : lesson ? renderLesson(bill, lesson) : renderOverview(bill, lessons)));
    if (!bill) return;
    $('bill-url').href = bill.url;
    const next = nextBill(bill);
    $('bill-next').hidden = !next || !!lesson;
    if (next) $('bill-next').href = '#bill/' + slug(next.id);
    // The main button always moves the learning forward.
    const todo = lessons.find((l) => !doneDays(bill).includes(l.day));
    const target = lesson ? after : todo || lessons[0];
    $('bill-go').hidden = !target && !lesson;
    $('bill-go').textContent = lesson ? (after ? 'Next: ' + after.label.toLowerCase().replace(', and how to speak up', '') : 'Finish this bill') : todo && todo.day > 1 ? 'Keep going' : 'Start learning';
    $('bill-go').href = '#bill/' + slug(bill.id) + (target ? '/' + target.day : '');
    $('bill-go').onclick = lesson ? () => markDone(bill, lesson.day) : null;
  }

  function nextBill(bill) {
    const all = billGroups().reduce((list, g) => list.concat(g.bills), []);
    return all.length < 2 ? null : all[(all.indexOf(bill) + 1) % all.length];
  }

  // ---------- hearings ----------

  function isHearing(h) {
    return h && Array.isArray(h.billIds) && h.billIds.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(h.date) && /^\d{2}:\d{2}$/.test(h.time) &&
      (h.chamber === 'House' || h.chamber === 'Senate') && typeof h.committee === 'string';
  }

  // A saved copy can be old, so anything already over is left out.
  function savedHearings() {
    const list = read('localStorage', SAVED_HEARINGS);
    return Array.isArray(list) ? list.filter(isHearing) : [];
  }

  function upcoming() {
    const now = austinToday();
    return billsState.hearings.filter((h) => h.date >= now);
  }

  // Other bills with the same idea. They are taught through this one.
  function matchesOf(bill) {
    return Array.isArray(bill.matches) ? bill.matches.filter((id) => /^[HS](B|R|JR|CR) \d{1,5}$/.test(id)) : [];
  }

  // The first version of a bill always sits at the same kind of address.
  function firstText(bill, id) {
    const [kind, number] = id.split(' ');
    return bill.url.replace(/[^/]+$/, kind + number.padStart(5, '0') + 'I.htm');
  }

  function matchList(bill) {
    const list = el('ul', 'matches');
    matchesOf(bill).forEach((id) => {
      const item = el('li');
      item.append(outLink('Read ' + id, firstText(bill, id)));
      list.append(item);
    });
    return list.children.length ? [el('h2', '', 'Bills with the same idea'),
      el('p', '', "They aren't always word for word the same. Day 1 tells you what's different. If one of these gets a hearing, we'll text you about it too."), list] : [];
  }

  function hearingsFor(bill) {
    return upcoming().filter((h) => h.billIds.some((id) => id === bill.id || matchesOf(bill).includes(id)));
  }

  function clock(text) {
    const [h, m] = text.split(':').map(Number);
    return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? 'am' : 'pm');
  }

  function hearingCard(h, bill) {
    const card = el('div', 'hearing');
    card.append(el('p', 'hearing-when', longDate(h.date) + ', ' + clock(h.time) + (h.later ? ' or later' : '')),
      el('p', '', 'Texas ' + h.chamber + ', ' + h.committee + (h.place ? ', ' + h.place : '')));
    const others = bill && !h.billIds.includes(bill.id) ? h.billIds.filter((id) => matchesOf(bill).includes(id)) : [];
    if (others.length) card.append(el('p', '', 'This hearing is on ' + others.join(' and ') + (others.length > 1 ? ', bills' : ', a bill') + ' with the same idea as ' + bill.id + '.'));
    if (currentStep === 'hearings') {
      const list = el('p', 'hearing-bills');
      h.billIds.forEach((id, i) => {
        const bill = billsState.list.find((b) => b.id === id) || billsState.list.find((b) => matchesOf(b).includes(id));
        if (!bill) return;
        const link = el('a', '', id + ': ' + bill.title);
        link.href = '#bill/' + slug(bill.id);
        list.append(link);
      });
      card.append(list);
    }
    const videoLink = h.video && /^https:\/\/([\w-]+\.)*(zoom\.us|texas\.gov)\//.test(h.videoUrl);
    card.append(el('p', '', h.video
      ? 'You can sign up to speak by video at this one.' + (h.chamber === 'House' ? ' You can also comment from home.' : '')
      : h.invited
      ? 'Only invited speakers will talk at this one. ' + (h.chamber === 'House' ? 'You can still comment from home.' : 'You can still call or write before then.')
      : h.chamber === 'House' ? 'You can comment from home, or speak in person.' : 'You can speak in person, or call or write before then.'));
    const links = el('p', 'hearing-links');
    if (videoLink) links.append(outLink('Sign up to speak by video', h.videoUrl));
    if (/^https:\/\/comments\.house\.texas\.gov\//.test(h.commentUrl)) links.append(outLink('Write a comment', h.commentUrl));
    if (isCapitol(h.noticeUrl)) links.append(outLink('Official notice', h.noticeUrl));
    card.append(links);
    return card;
  }

  function renderHearings() {
    const list = upcoming();
    $('hearing-list').replaceChildren(...(list.length ? list.map((h) => hearingCard(h))
      : [el('p', '', "No hearings on our bills yet. If you get hearing alerts, we'll text you when we find one on a bill you follow.")]));
  }

  // ---------- taking action ----------

  // The bills in the address come first. Without any, the ones they follow or finished, and then every bill.
  function actChoices() {
    const named = billIds(actBills);
    const mine = named.length ? named : myBills().concat(savedIds(FINISHED_BILLS));
    const some = billsState.list.filter((b) => mine.includes(b.id));
    return some.length ? some : billsState.list;
  }

  const actBill = () => billsState.list.find((b) => b.id === $('act-bill').value) || null;

  function renderAct(fresh) {
    const list = actChoices();
    const named = billIds(actBills);
    const finished = savedIds(FINISHED_BILLS);
    const was = $('act-bill').value;
    $('act-title').textContent = named.length && named.every((id) => finished.includes(id)) ? 'You finished your bills!' : 'Take action';
    $('act-status').textContent = billsMessage();
    $('act-body').hidden = !list.length;
    $('act-bill').replaceChildren(...list.map((b) => { const o = el('option', '', b.id + ': ' + b.title); o.value = b.id; return o; }));
    if (!fresh && list.some((b) => b.id === was)) $('act-bill').value = was;
    if (fresh) { $('did-thanks').textContent = ''; $('err-did').textContent = ''; }
    paintWays();
  }

  function way(title, words, links) {
    const body = el('dd', '', words + ' ');
    links.forEach((link) => body.append(link, ' '));
    return [el('dt', '', title), body];
  }

  function paintWays() {
    const bill = actBill();
    if (!bill) return;
    const house = bill.id[0] === 'H';
    const speak = el('a', '', 'Every way to speak up');
    speak.href = '#hearings';
    const page = (lessonsOf(bill).find((l) => l.day === 3) || { data: {} }).data.source;
    const next = hearingsFor(bill)[0];
    $('act-ways').replaceChildren(
      ...way('Call or write your lawmakers', "You could start with: \u201cHi, I live in [your city] and I'm reaching out about " + bill.id + ". Here's how it would touch my life.\u201d A few honest sentences are enough.",
        [outLink('Find your lawmakers', 'https://wrm.capitol.texas.gov/home')]),
      ...way('Write to who filed it', (bill.author ? bill.author.replace(/\.$/, '') + '. ' : '') + 'Tell their office what the bill would mean for you.',
        page && isCapitol(page) && !page.includes('capitol.texas.gov') ? [outLink('Open their official page', page)] : []),
      ...way('Speak up at a hearing', next ? 'The next one is ' + longDate(next.date) + ' at ' + clock(next.time) + (next.later ? ' or later' : '') + '. ' + (next.chamber === 'House' ? 'You can comment from home too.' : '')
        : 'None is set for this bill that we know of. ' + (house ? 'When it gets a House hearing, you can also comment from home.' : ''), [speak]),
      ...way('Talk about it', 'Tell one person what you learned, or send them the bill.', []));
  }

  function buildDid() {
    cfg.ACTIONS.forEach((action) => {
      const label = el('label', 'choice');
      const box = el('span', 'box');
      const input = el('input');
      input.type = 'checkbox';
      input.dataset.id = action.id;
      input.addEventListener('change', () => { $('did-thanks').textContent = ''; $('err-did').textContent = ''; paintDid(); });
      box.append(input, svg('svg', { 'aria-hidden': 'true', width: 52, height: 48, viewBox: '0 0 52 48' }, [stroke('M10 28 L21 39 L47 6', '#E87722', 7)]));
      const words = el('span', 'choice-words');
      words.append(el('strong', '', action.label));
      label.append(box, words);
      $('did').appendChild(label);
    });
  }

  const didThese = () => Array.from($('did').querySelectorAll('input:checked'), (i) => i.dataset.id);

  function paintDid() {
    $('did-send').disabled = telling || !didThese().length;
    $('did-send').textContent = telling ? 'Sending' : didThese().length ? 'Tell us' : 'Check what you did';
  }

  async function tell(event) {
    event.preventDefault();
    const bill = actBill();
    if (telling || !bill || !didThese().length) return;
    const body = { action: 'did', billId: bill.id, did: didThese(), note: value('did-note'), website: $('did-website').value };
    const key = JSON.stringify(body);
    // The same answer sent twice is saved once.
    if (!report || report.key !== key) report = { key: key, id: newId() };
    telling = true;
    $('err-did').textContent = '';
    paintDid();
    let data = null;
    try {
      data = await requestJson(cfg.ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ requestId: report.id }, body)) });
    } catch (e) { /* network, timeout or unreadable answer */ }
    telling = false;
    if (data && data.ok === true) {
      report = null;
      $('did-form').reset();
      $('did-thanks').textContent = 'Thank you. We saved what you did on ' + bill.id + '. Did something on another bill? Choose it at the top and tell us too.';
    } else {
      $('err-did').textContent = TRY_AGAIN;
    }
    paintDid();
  }

  // ---------- reporting a mistake ----------

  function option(value, text) {
    const o = el('option', '', text);
    o.value = value;
    return o;
  }

  // "HB-605/2" is the second lesson of HB 605.
  function reportTarget() {
    const [bill, day] = reportAbout.split('/');
    return { id: billIds(bill)[0] || '', day: /^[1-5]$/.test(day) ? Number(day) : 0 };
  }

  function renderReport(fresh) {
    const target = reportTarget();
    const was = $('report-bill').value;
    const list = billsState.list.map((b) => option(b.id, b.id + ': ' + b.title));
    // The bill they came from stays on the list even when the list did not load.
    if (target.id && !billsState.list.some((b) => b.id === target.id)) list.unshift(option(target.id, target.id));
    $('report-bill').replaceChildren(option('', 'The app, a text or something else'), ...list);
    $('report-bill').value = fresh ? target.id : was || target.id;
    if (fresh) ['report-thanks', 'err-report', 'err-report-words', 'err-report-email'].forEach((id) => { $(id).textContent = ''; });
    paintReport();
  }

  function paintReport() {
    const target = reportTarget();
    const day = target.day && $('report-bill').value === target.id ? target.day : 0;
    $('report-day').textContent = day ? 'Day ' + day + ': ' + DAYS_OF_A_BILL[day - 1][1] : '';
    $('report-send').disabled = reporting || !value('report-words');
    $('report-send').textContent = reporting ? 'Sending' : value('report-words') ? 'Send it' : 'Tell us what you found';
    return day;
  }

  async function sendReport(event) {
    event.preventDefault();
    if (reporting || !value('report-words')) return;
    ['err-report', 'err-report-words', 'err-report-email'].forEach((id) => { $(id).textContent = ''; });
    const email = value('report-email');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('err-report-email').textContent = ERRORS.email; $('report-email').focus(); return; }
    const body = { action: 'report', billId: $('report-bill').value, day: paintReport(), kind: $('report-kind').value, words: value('report-words'), email: email, website: $('report-website').value };
    const key = JSON.stringify(body);
    if (!complaint || complaint.key !== key) complaint = { key: key, id: newId() };
    reporting = true;
    paintReport();
    let data = null;
    try {
      data = await requestJson(cfg.ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ requestId: complaint.id }, body)) });
    } catch (e) { /* network, timeout or unreadable answer */ }
    reporting = false;
    if (data && data.ok === true) {
      complaint = null;
      ['report-words', 'report-email'].forEach((id) => { $(id).value = ''; });
      $('report-thanks').textContent = 'Thank you. We got it, and a person will look at it.' + (email ? ' We will write back to the email you gave.' : '');
    } else if (data && data.error === 'email') {
      $('err-report-email').textContent = ERRORS.email;
    } else {
      $('err-report').textContent = "That didn't go through. What you wrote is still here. Try again, or email us at the address below.";
    }
    paintReport();
  }

  // ---------- contact details ----------

  const value = (id) => $(id).value.trim();

  const signupOpen = () => !!cfg.ENDPOINT && cfg.SIGNUP_OPEN === true;

  function paintEmailLabel() {
    document.querySelector('label[for="email"]').textContent = requireEmail ? 'Email' : 'Email (optional)';
    $('email').required = requireEmail;
    $('hint').textContent = !signupOpen() ? 'Sign-up opens soon' : requireEmail
      ? 'Add your name, your number, your email and a check'
      : 'Add your name, your number and a check';
  }

  function isReady() {
    return signupOpen() && !!value('first') && !!value('last') && $('phone').value.replace(/\D/g, '').length >= 10 &&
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
    ['form', 'topics', 'bills', 'texts'].forEach((name) => { $('err-' + name).textContent = ''; });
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
      picks: picksToSend(),
      texts: answers.texts.slice(),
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
      $('err-' + box).textContent = ERRORS[known];
      go(step);
    } else {
      $('err-form').textContent = ERRORS[known];
      if (currentStep === 'you') $('send').focus();
    }
    if (known === 'bills') loadBills();
  }

  async function submit(event) {
    event.preventDefault();
    if (sending || !isReady()) return;
    clearErrors();
    if (!answers.topics.length) { showFailure('topics'); return; }
    if (!picksReady()) { go('pick'); return; }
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
    result = {
      first: payload.firstName,
      topics: payload.topics,
      texts: payload.texts,
      textsLive: data.textsLive === true,
      needsStart: data.needsStart === true,
      hello: data.hello === true
    };
    attempt = null;
    keep('localStorage', MINE, payload.topics);
    keep('localStorage', MY_BILLS, pickGroups().reduce((list, g) => list.concat(pickedIn(g)), []));
    clearAnswers();
    $('form').reset();
    $('topic-line').textContent = '';
    paintTopics();
    paintChoices();
    paintSend();
    window.history.replaceState(null, '', '#in');
    currentStep = null;
    route(true);
    if (IPHONE) window.history.replaceState(null, '', billsHash());
  }

  // ---------- you're in ----------

  function parseDate(text) {
    const [y, m, d] = String(text).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }

  function austinToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  // Lessons go out on weekdays, Austin time.
  function nextSendDay() {
    const date = parseDate(austinToday());
    do { date.setUTCDate(date.getUTCDate() + 1); } while ([0, 6].includes(date.getUTCDay()));
    return date;
  }

  function longDate(text) {
    const date = parseDate(text);
    return DAYS[date.getUTCDay()] + ' ' + MONTHS[date.getUTCMonth()] + ' ' + date.getUTCDate();
  }

  function hasBills() {
    return billsState.list.some((b) => b.topics.some((t) => result.topics.includes(t)));
  }

  function doneLine() {
    if (result.needsStart) return 'Texts are off for your number. To get them again, text START to the number our texts came from, then sign up here again.';
    if (!result.textsLive) return "Texts start soon. Until then, your bills are ready to read here.";
    return (result.hello ? 'Watch for a hello from us in the next minute.' : 'Your choices are saved.') + (hasBills() || !result.texts.includes('lessons') ? '' : " We're still working on the bills in your topics. We'll text you as soon as they're ready.");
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

  function boardText(date) {
    return [DAYS[date.getUTCDay()].slice(0, 3), MONTHS[date.getUTCMonth()].slice(0, 3), String(date.getUTCDate()).padStart(2, ' ')].join(' ').toUpperCase();
  }

  // Split-flap board: letters spin, then each lands on the real one.
  function flapBoard(board, date) {
    window.clearInterval(flapTimer);
    const row = el('div', 'flaps');
    row.setAttribute('aria-hidden', 'true');
    const cells = boardText(date).split('').map((ch, i) => {
      const cell = el('span', 'flap');
      row.appendChild(cell);
      return { node: cell, ch: ch.trim(), stop: 6 + i, seed: i * 5 };
    });
    board.replaceChildren(row);
    board.setAttribute('aria-label', DAYS[date.getUTCDay()] + ' ' + MONTHS[date.getUTCMonth()] + ' ' + date.getUTCDate());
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
    const texting = result.textsLive && !result.needsStart && hasBills() && result.texts.includes('lessons');
    $('in-capitol').hidden = !result.texts.includes('capitol');
    $('board-wrap').hidden = !texting;
    if (texting) flapBoard($('board'), nextSendDay());
    $('in-line').textContent = doneLine();
    $('step-in').querySelector('[data-share-status]').textContent = '';
    window.requestAnimationFrame(fitTitle);
    if (document.fonts) document.fonts.ready.then(fitTitle);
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
    $('install-steps').replaceChildren(...installSteps().map((line) => el('li', '', line)));
    $('install-copy').hidden = !INSIDE_ANOTHER_APP;
    $('install-status').textContent = '';
    $('install').showModal();
  }

  function setUpInstall() {
    // Without a manifest an iPhone app opens the address it was added from, which is how the topics carry over.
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
    });
    document.querySelectorAll('[data-install]').forEach((b) => b.addEventListener('click', install));
    $('install-close').addEventListener('click', () => $('install').close());
    $('install-copy').addEventListener('click', () => copyLink(window.location.href, $('install-status')));
    paintInstall();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the page works without it */ });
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
    const bill = currentStep === 'bill' ? openBill() : currentStep === 'act' ? actBill() : null;
    const url = window.location.origin + window.location.pathname + (bill ? '#bill/' + slug(bill.id) : '');
    if (navigator.share) {
      try { await navigator.share({ title: bill ? bill.id + ': ' + bill.title : 'AI policy, in plain words', url: url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    await copyLink(url, status);
  }

  // ---------- start ----------

  function buildConsent() {
    const bold = cfg.CONSENT_BOLD;
    const text = cfg.CONSENT_TEXT;
    const startsBold = text.startsWith(bold);
    $('consent-text').replaceChildren(el('strong', '', startsBold ? bold : ''), startsBold ? text.slice(bold.length) : text);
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
    $('did-form').addEventListener('submit', tell);
    $('report-form').addEventListener('submit', sendReport);
    $('report-words').addEventListener('input', () => { $('report-thanks').textContent = ''; paintReport(); });
    $('report-bill').addEventListener('change', paintReport);
    cfg.REPORTS.forEach((r) => $('report-kind').append(option(r.id, r.label)));
    $('act-bill').addEventListener('change', () => { $('did-thanks').textContent = ''; paintWays(); });
    $('bills-retry').addEventListener('click', () => { loadBills(); $('step-bills').querySelector('h1').focus(); });
    document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', share));
    window.addEventListener('hashchange', () => route(true));
    window.addEventListener('resize', () => { if (currentStep === 'in') fitTitle(); });
  }

  buildTopics();
  buildChoices();
  buildDid();
  paintDid();
  buildConsent();
  listen();
  setUpInstall();
  paintEmailLabel();
  paintSend();
  route(false);
  loadBills();
})();
