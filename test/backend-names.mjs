import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
const m = { exports: {} };
vm.runInNewContext(fs.readFileSync(new URL('../backend/src/Core.js', import.meta.url), 'utf8'), { module: m });
const { looksLikeName } = m.exports;
test('real names pass', () => {
  for (const n of ['Maya', 'Zo\u00eb', 'J.R.', "D'Andre", 'D\u2019Andre', 'Mary Ann', 'Ana-Luc\u00eda', '\u674e', '\u0645\u0631\u064a\u0645', 'St. John']) assert.ok(looksLikeName(n), n);
});
test('web addresses and code do not', () => {
  for (const n of ['spam.com', 'win at bit.ly', 'http://x.io', 'www.x.com', 'Hi 555', '<b>Bo</b>', 'a@b.co', '=SUM', '...', '-']) assert.ok(!looksLikeName(n), n);
});
