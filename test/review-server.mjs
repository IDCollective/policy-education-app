// The review window against the real saving code and the real bills, with a stand-in for Google's own bridge.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createFakes, loadBackend, tab } from './fakes.mjs';
const fakes = createFakes();
const app = loadBackend(fakes);
app.setup();
fakes.newestBills = JSON.parse(readFileSync(new URL('../backend/bills/bills.json', import.meta.url), 'utf8'));
app.menuAddBills();
const BRIDGE = `<script>window.google={script:{run:(function make(ok,bad){return new Proxy({},{get:(_,n)=>n==='withSuccessHandler'?f=>make(f,bad):n==='withFailureHandler'?f=>make(ok,f):(...a)=>{fetch('/call/'+n,{method:'POST',body:JSON.stringify(a)}).then(r=>r.ok?r.text():Promise.reject(new Error('x'))).then(ok,bad)}})})()}}</script>`;
createServer(async (req, res) => {
  const body = []; for await (const c of req) body.push(c);
  if (req.url.startsWith('/call/')) {
    const name = req.url.slice(6);
    if (!/^review(Load|Approve|TakeBack|Save|Suggest|Unsuggest)$/.test(name)) { res.writeHead(404); return res.end(); }
    try { return res.end(app[name](...JSON.parse(Buffer.concat(body)))); } catch (e) { console.error(e); res.writeHead(500); return res.end(); }
  }
  if (req.url === '/state') return res.end(JSON.stringify({ Bills: tab(fakes, 'Bills'), BillTexts: tab(fakes, 'BillTexts'), Suggestions: tab(fakes, 'Suggestions') }));
  // Plays Claude answering every open suggestion, and the owner running Add bills to review.
  if (req.url === '/answer') {
    tab(fakes, 'Suggestions').forEach((s) => {
      const bill = fakes.newestBills.find((b) => b.bill_id === s.bill_id);
      bill.replies = { ...bill.replies, [s.suggestion_id]: 'Done. Tuesday now says it.' };
      bill.text_version += '9';
    });
    app.menuAddBills();
    return res.end('ok');
  }
  if (req.url !== '/') { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // From the built file, so the copy that gets pasted is the copy that is tested.
  res.end(app.REVIEW_PAGE.replace('<style>', () => BRIDGE + '<style>'));
}).listen(Number(process.argv[2]), '127.0.0.1');
