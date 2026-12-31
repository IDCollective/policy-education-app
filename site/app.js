// Sign-up page. No dependencies. Answers and server values only reach the page as text.
(function () {
  'use strict';

  const cfg = window.CAPITOL || {};
  document.querySelectorAll('[data-contact]').forEach((el) => { el.textContent = cfg.CONTACT_EMAIL; });
  document.querySelectorAll('[data-consent]').forEach((el) => { el.textContent = cfg.CONSENT_TEXT; });
  if (!document.getElementById('app')) return;

  const STEPS = ['start', 'support', 'topics', 'how', 'you', 'in', 'bills', 'bill'];
  const STORE = 'capitol-answers';
  const TIMEOUT_MS = 20000;
  const MINE = 'capitol-my-topics';
  const SAVED_BILLS = 'capitol-bills';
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
    consent: 'Please check the box so we can text you.',
    busy: TRY_AGAIN,
    server: TRY_AGAIN,
    bad_request: TRY_AGAIN,
    network: TRY_AGAIN
  };
  const FIELD_INPUTS = { first_name: 'first', last_initial: 'last', phone: 'phone', email: 'email', consent: 'ok' };
  const STEP_ERRORS = { topics: ['topics', 'topics'] };

  const $ = (id) => document.getElementById(id);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const answers = loadAnswers();
  const billsState = { status: 'loading', list: savedBills() };
  let textsLive = false;
  let requireEmail = false;
  let result = null;
  let attempt = null;
  let sending = false;
  let currentStep = null;
  let currentBill = null;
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

  // ---------- storage (topics only) ----------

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

  function loadAnswers() {
    return { topics: knownTopics((read('sessionStorage', STORE) || {}).topics) };
  }

  function saveAnswers() {
    keep('sessionStorage', STORE, answers);
  }

  function clearAnswers() {
    answers.topics = [];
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
    if (step === 'you' && !answers.topics.length) return 'topics';
    return null;
  }

  function route(moveFocus) {
    const asked = window.location.hash.slice(1);
    const name = asked.split('/')[0];
    takeTopicsFromAddress(asked);
    const wanted = STEPS.includes(name) ? name : installed() && !asked ? 'bills' : 'start';
    const step = firstMissing(wanted) || wanted;
    const billId = step === 'bill' ? asked.slice(5) : null;
    const hash = step === 'bills' ? billsHash() : step === 'bill' ? '#' + asked : '#' + step;
    if (hash !== window.location.hash && (asked || step === 'bills')) window.history.replaceState(null, '', hash);
    if (step !== currentStep || billId !== currentBill) show(step, billId, moveFocus);
  }

  function show(step, billId, moveFocus) {
    currentStep = step;
    currentBill = billId;
    STEPS.forEach((name) => { $('step-' + name).hidden = name !== step; });
    window.scrollTo(0, 0);
    if (step === 'in') renderDone();
    if (step === 'bills') renderBills();
    if (step === 'bill') renderBill();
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
      keep('localStorage', SAVED_BILLS, billsState.list);
    } catch (e) {
      billsState.status = 'failed';
    }
    paintEmailLabel();
    paintSend();
    paintBills();
  }

  function paintBills() {
    if (currentStep === 'bills') renderBills();
    if (currentStep === 'bill') renderBill();
  }

  function billsMessage() {
    if (billsState.list.length) return '';
    if (billsState.status === 'loading') return 'Loading the bills.';
    if (billsState.status === 'failed' && cfg.ENDPOINT) return "We couldn't load the bills.";
    return 'The first bills are on the way. Please check back soon.';
  }

  // Each bill shows once, under the first of its topics on the page. The person's own topics come first.
  function billGroups() {
    const mine = myTopics();
    const order = cfg.TOPICS.map((t, i) => ({ id: t.id, label: t.label, icon: i, mine: mine.includes(t.id), bills: [] }))
      .sort((a, b) => b.mine - a.mine || a.icon - b.icon);
    billsState.list.forEach((bill) => {
      const group = order.find((g) => bill.topics.includes(g.id));
      if (group) group.bills.push(bill);
    });
    return order.filter((g) => g.bills.length || g.mine);
  }

  function billRow(bill) {
    const link = el('a', 'bill-row');
    link.href = '#bill/' + slug(bill.id);
    link.append(el('span', 'bill-name', bill.title), el('span', 'bill-no', bill.id));
    const item = el('li');
    item.appendChild(link);
    return item;
  }

  function renderBills() {
    const mine = myTopics();
    $('bills-intro').textContent = mine.length ? 'Yours come first' : 'Tap one to see what it would do and who it affects';
    $('bills-status').textContent = billsMessage();
    $('bills-retry').hidden = !(cfg.ENDPOINT && billsState.status === 'failed' && !billsState.list.length);
    $('bills-signup').textContent = mine.length ? 'Pick other topics' : 'Get these by text';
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

  function openBill() {
    return billsState.list.find((b) => slug(b.id).toLowerCase() === String(currentBill).toLowerCase()) || null;
  }

  function renderBill() {
    const bill = openBill();
    const page = $('step-bill');
    const waiting = billsState.status === 'loading';
    page.classList.toggle('missing', !bill);
    page.querySelector('.bill-body').hidden = !bill;
    ['bill-url', 'bill-next'].forEach((id) => { $(id).hidden = !bill; });
    page.querySelector('[data-share]').hidden = !bill;
    page.querySelector('[data-share-status]').textContent = '';
    $('bill-id').textContent = bill ? bill.id : '';
    $('bill-title').textContent = bill ? bill.title : waiting ? 'Getting the bill' : "We don't have that bill here";
    if (!bill) return;
    $('bill-summary').textContent = bill.summary;
    [['bill-affects', bill.affects], ['bill-author', bill.author], ['bill-status', bill.status]].forEach(([id, text]) => {
      $(id).textContent = text || '';
      $(id).hidden = !text;
      $(id).previousElementSibling.hidden = !text;
    });
    $('bill-url').href = bill.url;
    const history = /^https:\/\/capitol\.texas\.gov\//.test(bill.historyUrl) ? bill.historyUrl : '';
    $('bill-history').hidden = !history;
    if (history) $('bill-history').href = history;
    $('bill-next').hidden = billsState.list.length < 2;
  }

  function nextBill() {
    const all = billGroups().reduce((list, g) => list.concat(g.bills), []);
    const at = all.indexOf(openBill());
    window.location.hash = 'bill/' + slug(all[(at + 1) % all.length].id);
  }

  // ---------- contact details ----------

  const value = (id) => $(id).value.trim();

  function paintEmailLabel() {
    document.querySelector('label[for="email"]').textContent = requireEmail ? 'Email' : 'Email (optional)';
    $('email').required = requireEmail;
    $('hint').textContent = !cfg.ENDPOINT ? 'Sign-up opens soon' : requireEmail
      ? 'Add your name, your number, your email and a check'
      : 'Add your name, your number and a check';
  }

  function isReady() {
    return !!cfg.ENDPOINT && !!value('first') && !!value('last') && $('phone').value.replace(/\D/g, '').length >= 10 &&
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
    ['form', 'topics'].forEach((name) => { $('err-' + name).textContent = ''; });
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
    result = {
      first: payload.firstName,
      topics: payload.topics,
      textsLive: data.textsLive === true,
      needsStart: data.needsStart === true,
      hello: data.hello === true
    };
    attempt = null;
    keep('localStorage', MINE, payload.topics);
    clearAnswers();
    $('form').reset();
    $('topic-line').textContent = '';
    paintTopics();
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

  // Bill texts go out Mondays, Wednesdays and Fridays, Austin time.
  function nextSendDay() {
    const date = parseDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
    do { date.setUTCDate(date.getUTCDate() + 1); } while (![1, 3, 5].includes(date.getUTCDay()));
    return date;
  }

  function hasBills() {
    return billsState.list.some((b) => b.topics.some((t) => result.topics.includes(t)));
  }

  function doneLine() {
    if (result.needsStart) return 'Texts are off for your number. To get them again, text START to the number our texts came from, then sign up here again.';
    if (!result.textsLive) return "Texts start soon. Until then, your bills are ready to read here.";
    return (result.hello ? 'Watch for a hello from us in the next minute.' : 'Your topics are saved.') + (hasBills() ? '' : " We're still working on the bills in your topics. We'll text you as soon as they're ready.");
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
    const texting = result.textsLive && !result.needsStart && hasBills();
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
    const bill = currentStep === 'bill' ? openBill() : null;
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
    $('bills-retry').addEventListener('click', () => { loadBills(); $('step-bills').querySelector('h1').focus(); });
    $('bill-next').addEventListener('click', nextBill);
    document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', share));
    window.addEventListener('hashchange', () => route(true));
    window.addEventListener('resize', () => { if (currentStep === 'in') fitTitle(); });
  }

  buildTopics();
  buildConsent();
  listen();
  setUpInstall();
  paintEmailLabel();
  paintSend();
  route(false);
  loadBills();
})();
