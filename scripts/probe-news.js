// npm run news:probe  ->  saves the official news list page to scripts/.cache/news-list.html and prints how it is built.
const fs = require('fs'), path = require('path');
const URL_ = 'https://endfield.gryphline.com/en-us/news';
(async () => {
  const r = await fetch(URL_, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Talos-II-Archives/1.2; fan site)', 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' } });
  const html = await r.text();
  const dir = path.join(__dirname, '.cache'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'news-list.html'), html);
  const uniq = a => [...new Set(a)];
  console.log('status', r.status, '| bytes', html.length, '| saved scripts/.cache/news-list.html');
  console.log('hg-cdn images:', (html.match(/web-static\.hg-cdn\.com\/upload\/image\/[^"'\s)]+/g) || []).length);
  console.log('hrefs with "news":', uniq([...html.matchAll(/href="([^"]*news[^"]*)"/gi)].map(m => m[1])).slice(0, 25));
  console.log('/news/<number> anywhere:', uniq((html.match(/\/news\/\d+/g) || [])).slice(0, 25));
  console.log('id-like fields:', uniq((html.match(/"(?:id|newsId|articleId|noticeId|nid|contentId)"\s*:\s*"?\d+"?/g) || [])).slice(0, 25));
  console.log('script files:', uniq([...html.matchAll(/<script[^>]+src="([^"]+)"/gi)].map(m => m[1])).slice(0, 15));
  console.log('api-looking strings:', uniq((html.match(/https?:\/\/[^"'\s\\]*(?:api|news|notice|article)[^"'\s\\]*/gi) || [])).slice(0, 25));
  const t = html.indexOf('Special Thanks'); console.log('\ncontext around first notice title:\n' + (t >= 0 ? html.slice(Math.max(0, t - 700), t + 500).replace(/\s+/g, ' ') : '(title not in the HTML at all: the list is loaded by JavaScript)'));
})().catch(e => console.error('failed:', e.message));
