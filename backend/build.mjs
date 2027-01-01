// Joins the source files into the single file that gets pasted into Apps Script.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));

// The bills the owner loads from the menu, as their own file so Code.gs works without it.
export function buildBills(list = JSON.parse(readFileSync(at('./bills/bills.json'), 'utf8'))) {
  const errors = createRequire(import.meta.url)('./src/Core.js').checkBillSeed(list);
  if (errors.length) throw new Error('bills.json needs fixing:\n- ' + errors.join('\n- '));
  return '// Made by backend/build.mjs from backend/bills/bills.json.\nvar BILL_SEED = ' + JSON.stringify(list, null, 2) + ';\n';
}

export function build() {
  const core = readFileSync(at('./src/Core.js'), 'utf8').replace(/^if \(typeof module !== 'undefined'\).*\n?/m, '');
  const hearings = readFileSync(at('./src/Hearings.js'), 'utf8');
  const code = readFileSync(at('./src/Code.js'), 'utf8');
  const review = readFileSync(at('./src/Review.js'), 'utf8');
  // The review window travels inside the code, so there is no extra file to paste.
  const page = 'var REVIEW_PAGE = ' + JSON.stringify(readFileSync(at('./src/review.html'), 'utf8')).replace(/<\//g, '<\\/').replace(/[\u2028\u2029]/g, '') + ';\n';
  return '// Made by backend/build.mjs. Edit the files in backend/src, not this one.\n' + [core, hearings, review, page, code].map((s) => s.trimEnd()).join('\n\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(at('./dist'), { recursive: true });
  const bills = buildBills();
  writeFileSync(at('./dist/Code.gs'), build());
  writeFileSync(at('./dist/Bills.gs'), bills);
  console.log('Wrote ' + at('./dist/Code.gs') + ' and Bills.gs');
}
