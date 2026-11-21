// npm run news  ->  downloads the official Arknights: Endfield news (with full text) and writes public/data/news.json.
// Runs api/news.js's own parser from the command line, so it needs no dev server. Node 20+, internet required.
const fs = require('fs'), path = require('path');
const handler = require('../api/news.js');
const OUT = path.join(__dirname, '..', 'public', 'data', 'news.json');
const FALLBACK = /^The full text is on the official/i;

const res = { code: 200, data: null, setHeader() {}, status(c) { this.code = c; return this }, json(d) { this.data = d; return this } };
(async () => {
  await handler({ query: { debug: '1' } }, res);
  if (res.code !== 200 || !res.data || !res.data.items) { console.error('Could not read the official news page:', JSON.stringify(res.data)); process.exit(1) }
  const { _debug, ...data } = res.data;
  let ok = 0, bad = [];
  data.items.forEach(it => { const real = (it.body || []).some(t => !FALLBACK.test(t)); real ? ok++ : bad.push(it) });
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1));
  console.log(`Wrote ${data.items.length} notices to public/data/news.json  (${ok} with full text, ${bad.length} without)`);
  if (_debug && _debug.bodyErrors.length) console.log('Problems:\n  ' + _debug.bodyErrors.join('\n  '));
  if (bad.length) {
    console.log('\nNo text found for:\n' + bad.map(b => `  - ${b.title}  ${b.source && b.source.url}`).join('\n'));
    const dir = path.join(__dirname, '.cache'); fs.mkdirSync(dir, { recursive: true });
    for (const b of bad) { try { if (b.source && /\/news\/\d+/.test(b.source.url)) { const r = await fetch(b.source.url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US' } }); fs.writeFileSync(path.join(dir, 'news-' + b.id + '.html'), await r.text()) } } catch {} }
    console.log('\nThe raw pages of those were saved in scripts/.cache/news-*.html. Send me one of them and I will match the parser to it.');
  }
})();
