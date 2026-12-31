// Joins the two source files into the single file that gets pasted into Apps Script.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));

export function build() {
  const core = readFileSync(at('./src/Core.js'), 'utf8').replace(/^if \(typeof module !== 'undefined'\).*\n?/m, '');
  const code = readFileSync(at('./src/Code.js'), 'utf8');
  return '// Made by backend/build.mjs. Edit the files in backend/src, not this one.\n' + core.trimEnd() + '\n\n' + code;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(at('./dist'), { recursive: true });
  writeFileSync(at('./dist/Code.gs'), build());
  console.log('Wrote ' + at('./dist/Code.gs'));
}
