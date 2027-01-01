// In-memory stand-ins for the Google services, close enough to catch real Sheet surprises.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const isDate = (v) => Object.prototype.toString.call(v) === '[object Date]';

function zoneParts(date, timeZone) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  return Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
}

export function formatDate(date, timeZone, pattern) {
  const p = zoneParts(date, timeZone);
  return pattern.replace(/yyyy|MM|dd|HH|mm|ss/g, (k) =>
    ({ yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second })[k]);
}

export function parseDate(text, timeZone, pattern) {
  if (pattern !== 'yyyy-MM-dd HH:mm') throw new Error('Fake parseDate does not know ' + pattern);
  const wall = Date.parse(text.replace(' ', 'T') + ':00Z');
  let t = wall;
  for (let i = 0; i < 3; i++) {
    const p = zoneParts(new Date(t), timeZone);
    t += wall - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  }
  return new Date(t);
}

// ---------- spreadsheet ----------

class Range {
  constructor(sheet, row, col, rows, cols) {
    if (row < 1 || col < 1 || rows < 1 || cols < 1 || row + rows - 1 > sheet.maxRows || col + cols - 1 > sheet.maxCols) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    Object.assign(this, { sheet, row, col, rows, cols });
  }
  map(fn) {
    return Array.from({ length: this.rows }, (_, r) =>
      Array.from({ length: this.cols }, (_, c) => fn(this.row + r - 1, this.col + c - 1)));
  }
  getValues() {
    this.sheet.reads++;
    return this.map((r, c) => this.sheet.value(r, c));
  }
  getValue() { return this.getValues()[0][0]; }
  getDisplayValues() {
    return this.map((r, c) => this.sheet.display(r, c));
  }
  setValues(values) {
    if (values.length !== this.rows || values.some((v) => v.length !== this.cols)) {
      throw new Error('The number of rows or columns in the data does not match the range.');
    }
    this.sheet.writes++;
    this.sheet.ss.dirty = true;
    this.map((r, c) => this.sheet.put(r, c, values[r - this.row + 1][c - this.col + 1]));
    return this;
  }
  setValue(v) { return this.setValues(Array.from({ length: this.rows }, () => Array(this.cols).fill(v))); }
  setNumberFormat(format) {
    this.map((r, c) => this.sheet.format(r, c, format));
    return this;
  }
  getNumberFormat() { return this.sheet.formats.get(`${this.row - 1},${this.col - 1}`) || ''; }
  setFontWeight(w) {
    this.map((r, c) => this.sheet.bold.set(`${r},${c}`, w));
    return this;
  }
  getFontWeight() { return this.sheet.bold.get(`${this.row - 1},${this.col - 1}`) || 'normal'; }
}

class Sheet {
  constructor(ss, name) {
    Object.assign(this, { ss, name, maxRows: 1000, maxCols: 26, frozen: 0, reads: 0, writes: 0 });
    this.cells = new Map();
    this.formats = new Map();
    this.bold = new Map();
  }
  getName() { return this.name; }
  value(r, c) {
    const cell = this.cells.get(`${r},${c}`);
    if (!cell) return '';
    // Like a real Sheet, a date is a calendar day: its instant follows the Sheet's zone.
    return cell.day ? parseDate(cell.day + ' 00:00', this.ss.timeZone, 'yyyy-MM-dd HH:mm') : cell.v;
  }
  display(r, c) {
    const v = this.value(r, c);
    if (!isDate(v)) return typeof v === 'boolean' ? String(v).toUpperCase() : String(v);
    const cell = this.cells.get(`${r},${c}`);
    if (cell.time) return cell.time;
    const [y, m, d] = formatDate(v, this.ss.timeZone, 'yyyy-MM-dd').split('-');
    return `${+m}/${+d}/${y}`;
  }
  // Mirrors what a Sheet does with typed-in text.
  put(r, c, v) {
    const key = `${r},${c}`;
    if (v === '' || v === null || v === undefined) { this.cells.delete(key); return; }
    if (typeof v !== 'string') { this.cells.set(key, { v }); return; }
    if (v.startsWith("'")) { this.cells.set(key, { v: v.slice(1) }); return; }
    if (this.formats.get(key) === '@') { this.cells.set(key, { v }); return; }
    let x;
    if (/^[+-]?\d+(\.\d+)?$/.test(v)) this.cells.set(key, { v: Number(v) });
    else if (/^[=+\-@]/.test(v)) this.cells.set(key, { v: '#ERROR!', formula: v });
    else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) this.cells.set(key, { day: v });
    else if ((x = /^(\d{1,2}):(\d{2})$/.exec(v))) {
      const h = +x[1];
      // Time-only values sit on 1899-12-30, like the real thing.
      this.cells.set(key, { v: new Date(Date.UTC(1899, 11, 30, h + 6, +x[2])), time: `${h % 12 || 12}:${x[2]}:00 ${h < 12 ? 'AM' : 'PM'}` });
    } else if (/^(true|false)$/i.test(v)) this.cells.set(key, { v: v.toLowerCase() === 'true' });
    else this.cells.set(key, { v });
  }
  format(r, c, format) {
    const key = `${r},${c}`;
    this.formats.set(key, format);
    const cell = this.cells.get(key);
    // A date cell made plain text reads back as its serial number.
    if (format !== '@' || !cell) return;
    if (cell.day) this.cells.set(key, { v: Date.parse(cell.day + 'T00:00:00Z') / 86400000 + 25569 });
    else if (isDate(cell.v)) this.cells.set(key, { v: cell.v.getTime() / 86400000 + 25569 });
  }
  last(axis) {
    let max = 0;
    for (const key of this.cells.keys()) max = Math.max(max, Number(key.split(',')[axis]) + 1);
    return max;
  }
  getLastRow() { return this.last(0); }
  getLastColumn() { return this.last(1); }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  getRange(r, c, rows = 1, cols = 1) { return new Range(this, r, c, rows, cols); }
  getDataRange() { return this.getRange(1, 1, this.getLastRow() || 1, this.getLastColumn() || 1); }
  getFrozenRows() { return this.frozen; }
  setFrozenRows(n) { this.frozen = n; }
  insertRowsAfter(after, n) {
    this.shift(0, after, n);
    this.maxRows += n;
  }
  insertColumnsAfter(after, n) {
    this.shift(1, after, n);
    this.maxCols += n;
  }
  // New rows and columns take the format of the one before them.
  shift(axis, after, n) {
    for (const map of [this.cells, this.formats, this.bold]) {
      const entries = [...map].map(([k, v]) => [k.split(',').map(Number), v]);
      map.clear();
      for (const [k, v] of entries) {
        if (map === this.formats && k[axis] === after - 1) {
          for (let i = 1; i <= n; i++) {
            const copy = [...k];
            copy[axis] += i;
            map.set(copy.join(','), v);
          }
        }
        if (k[axis] >= after) k[axis] += n;
        map.set(k.join(','), v);
      }
    }
  }
  deleteRow(row) {
    if (row > this.frozen && this.maxRows - this.frozen <= 1) throw new Error('Sorry, it is not possible to delete all non-frozen rows.');
    for (const map of [this.cells, this.formats, this.bold]) {
      const entries = [...map].map(([k, v]) => [k.split(',').map(Number), v]);
      map.clear();
      for (const [[r, c], v] of entries) {
        if (r === row - 1) continue;
        map.set(`${r > row - 1 ? r - 1 : r},${c}`, v);
      }
    }
    this.maxRows--;
  }
  formulas() { return [...this.cells.values()].filter((c) => c.formula).map((c) => c.formula); }
}

class Spreadsheet {
  constructor() {
    this.timeZone = 'America/New_York';
    this.sheets = [new Sheet(this, 'Sheet1')];
  }
  getSheetByName(name) { return this.sheets.find((s) => s.name === name) || null; }
  insertSheet(name) {
    if (this.getSheetByName(name)) throw new Error('A sheet with that name already exists.');
    const s = new Sheet(this, name);
    this.sheets.push(s);
    return s;
  }
  getSpreadsheetTimeZone() { return this.timeZone; }
  setSpreadsheetTimeZone(tz) { this.timeZone = tz; }
}

// ---------- everything else ----------

export function createFakes({ now } = {}) {
  // With `now` the clock is frozen until a test moves it. Without it, real time.
  const clock = { at: now ? Date.parse(now) : null, now() { return this.at === null ? Date.now() : this.at; } };
  const ss = new Spreadsheet();
  const state = {
    clock, ss, events: [], calendars: [], mail: [], fetches: [], alerts: [], menus: [],
    fail: { calendar: false, calendarDenied: false, mail: false, fetch: false, lock: false, cache: false, trigger: false },
    triggers: [],
    // What the owner clicked and typed, for the menu items.
    active: null, confirm: 'YES', prompts: [], promptReply: { button: 'OK', text: '' },
    // Runs while a text is "in flight", to play another run, a sign-up or the owner.
    onFetch: null, fetchTakesMs: 0, onConfirm: null,
    fetchReply: { code: 201, body: { sid: 'SM_fake_1', status: 'queued' } },
    // The Legislature's site: address -> page text or a code. Kept apart from texts.
    pages: {}, reads: [],
    activeEmail: 'owner@example.org'
  };

  const menu = (title) => {
    const m = { title, items: [] };
    return {
      addItem(label, fn) { m.items.push([label, fn]); return this; },
      addToUi() { state.menus.push(m); }
    };
  };
  const ui = {
    createMenu: menu,
    Button: { YES: 'YES', NO: 'NO', OK: 'OK', CANCEL: 'CANCEL' },
    ButtonSet: { YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' },
    alert(text, prompt, buttons) {
      state.alerts.push(buttons ? `${text}\n${prompt}` : text);
      if (buttons && state.onConfirm) state.onConfirm();
      return buttons ? state.confirm : 'OK';
    },
    prompt(title, text) {
      state.prompts.push(`${title}\n${text}`);
      return { getSelectedButton: () => state.promptReply.button, getResponseText: () => state.promptReply.text };
    }
  };

  const makeEvent = (calendar, title, start, end, options) => {
    const data = {
      id: `ev-${randomUUID()}@fake`, calendarId: calendar.id, title, start: start.toISOString(), end: end.toISOString(),
      ...options, guestsCanSeeGuests: true, guestsCanInviteOthers: true, guestsCanModify: false, deleted: false
    };
    state.events.push(data);
    return eventFor(data);
  };
  const eventFor = (data) => ({
    getId: () => data.id,
    setGuestsCanSeeGuests(v) { data.guestsCanSeeGuests = v; return this; },
    setGuestsCanInviteOthers(v) { data.guestsCanInviteOthers = v; return this; },
    setGuestsCanModify(v) { data.guestsCanModify = v; return this; },
    deleteEvent() { data.deleted = true; }
  });
  const calendarFor = (c) => ({
    getId: () => c.id,
    createEvent(title, start, end, options) {
      if (state.fail.calendar) throw new Error('Calendar is unavailable for someone@example.com');
      if (!(end > start)) throw new Error('Event start date must be before event end date.');
      return makeEvent(c, title, start, end, options);
    },
    getEventById(id) {
      const data = state.events.find((e) => e.id === id && !e.deleted);
      return data ? eventFor(data) : null;
    }
  });

  const cache = new Map();
  const props = new Map();
  state.properties = props;
  let locked = false;

  const services = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      getUi: () => ui,
      flush() { ss.dirty = false; },
      getActiveRange: () => state.active && {
        getSheet: () => ss.getSheetByName(state.active.tab),
        getRow: () => state.active.row
      }
    },
    CalendarApp: {
      getCalendarById(id) {
        const c = state.calendars.find((x) => x.id === id);
        return c ? calendarFor(c) : null;
      },
      getOwnedCalendarsByName(name) {
        if (state.fail.calendarDenied) throw new Error('Specified permissions are not sufficient to call CalendarApp.getOwnedCalendarsByName.');
        return state.calendars.filter((c) => c.name === name).map(calendarFor);
      },
      createCalendar(name, options = {}) {
        const c = { id: `cal-${state.calendars.length + 1}@fake`, name, ...options };
        state.calendars.push(c);
        return calendarFor(c);
      }
    },
    MailApp: {
      sendEmail(message) {
        if (state.fail.mail) throw new Error('Service invoked too many times: email');
        state.mail.push({ ...message });
      }
    },
    UrlFetchApp: {
      fetch(url, options) {
        if (url.startsWith('https://capitol.texas.gov/')) {
          state.reads.push({ url, locked });
          const page = state.pages[url] ?? (url.includes('MeetingsUpcoming') ? 'No meetings have been scheduled.' : 404);
          if (page === 0) throw new Error('Timed out');
          return { getResponseCode: () => (typeof page === 'number' ? page : 200), getContentText: () => (typeof page === 'number' ? '' : page) };
        }
        if (url.startsWith('https://raw.githubusercontent.com/')) {
          const list = state.newestBills;
          return { getResponseCode: () => (list === undefined ? 404 : 200), getContentText: () => (typeof list === 'string' ? list : JSON.stringify(list)) };
        }
        state.fetches.push({ url, options, locked, flushed: !ss.dirty, at: clock.now() });
        if (clock.at !== null) clock.at += state.fetchTakesMs;
        if (state.onFetch) state.onFetch(options.payload);
        if (state.fail.fetch) throw new Error('Request failed for ' + url);
        const { code, body } = typeof state.fetchReply === 'function' ? state.fetchReply(options.payload) : state.fetchReply;
        if (code >= 300 && !options.muteHttpExceptions) throw new Error('Request failed with code ' + code);
        return { getResponseCode: () => code, getContentText: () => JSON.stringify(body) };
      }
    },
    LockService: {
      getScriptLock: () => ({
        tryLock() {
          // Like the real lock, nobody else gets it while it is held.
          if (state.fail.lock || locked) return false;
          locked = true;
          return true;
        },
        releaseLock() { locked = false; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        remove(key) { cache.delete(key); },
        get(key) {
          if (state.fail.cache) throw new Error('Cache is unavailable');
          const hit = cache.get(key);
          return hit && hit.until > clock.now() ? hit.value : null;
        },
        put(key, value, seconds = 600) {
          if (state.fail.cache) throw new Error('Cache is unavailable');
          if (key.length > 250 || value.length > 100000) throw new Error('Argument too large');
          cache.set(key, { value, until: clock.now() + seconds * 1000 });
        }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => props.get(k) ?? null,
        setProperty: (k, v) => props.set(k, String(v))
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(text) {
        const out = { mime: 'text/plain', getContent: () => text, setMimeType(m) { out.mime = m; return out; }, getMimeType: () => out.mime };
        return out;
      }
    },
    Utilities: {
      formatDate, parseDate,
      getUuid: () => randomUUID(),
      base64Encode: (s) => Buffer.from(s, 'utf8').toString('base64')
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => state.activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => state.activeEmail })
    },
    ScriptApp: {
      getProjectTriggers: () => state.triggers.map((t) => ({ getHandlerFunction: () => t.handler })),
      newTrigger(handler) {
        const trigger = { handler };
        const builder = {
          timeBased() { return builder; },
          everyHours(n) { trigger.everyHours = n; return builder; },
          create() {
            if (state.fail.trigger) throw new Error('Not allowed to create triggers');
            state.triggers.push(trigger);
          }
        };
        return builder;
      }
    }
  };
  state.services = services;
  state.isLocked = () => locked;
  return state;
}

// Runs the joined script, exactly as it would be pasted, against the fakes.
export function loadBackend(fakes, code = readFileSync(new URL('../backend/dist/Code.gs', import.meta.url), 'utf8')) {
  const clock = fakes.clock;
  class ClockDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(clock.now());
    }
    static now() { return clock.now(); }
  }
  const context = vm.createContext({ ...fakes.services, Date: ClockDate });
  vm.runInContext(code, context, { filename: 'Code.gs' });
  return context;
}

// Rows of a tab as objects keyed by header.
export function tab(fakes, name) {
  const sheet = fakes.ss.getSheetByName(name);
  const last = sheet.getLastRow();
  if (!last) return [];
  const [head, ...rows] = sheet.getRange(1, 1, last, sheet.getLastColumn()).getValues();
  return rows.filter((r) => r.some((v) => v !== '')).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

export function setCell(fakes, tabName, match, column, value) {
  const sheet = fakes.ss.getSheetByName(tabName);
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const [key, want] = Object.entries(match)[0];
  for (let r = 2; r <= sheet.getLastRow(); r++) {
    if (String(sheet.getRange(r, head.indexOf(key) + 1).getValue()) === want) {
      sheet.getRange(r, head.indexOf(column) + 1).setValue(value);
      return;
    }
  }
  throw new Error(`No ${tabName} row with ${key}=${want}`);
}

// What the owner does with Data > Sort: whole rows move, formats stay with the column.
export function sortRows(fakes, tabName, column, descending = true) {
  const sheet = fakes.ss.getSheetByName(tabName);
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const col = head.indexOf(column);
  const rows = [];
  for (let r = 1; r < sheet.getLastRow(); r++) rows.push(head.map((_, c) => sheet.cells.get(`${r},${c}`)));
  const text = (row) => String(row[col]?.v ?? '');
  rows.sort((a, b) => (descending ? -1 : 1) * text(a).localeCompare(text(b)));
  rows.forEach((row, i) => row.forEach((cell, c) => {
    if (cell) sheet.cells.set(`${i + 1},${c}`, cell);
    else sheet.cells.delete(`${i + 1},${c}`);
  }));
}
