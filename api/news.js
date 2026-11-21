// GET /api/news  ->  the latest official Arknights: Endfield news, read live from endfield.gryphline.com (the publisher's own site).
// Each item carries its official art (hosted on Hypergryph's CDN), category, date, title and the article text, in the same shape as
// /data/news.json, so the landing carousel and the /news page use it unchanged. Cached at the edge for 15 minutes.
// Add `?debug=1` to see how many cards were found and why an article body came back empty.
const BASE = 'https://endfield.gryphline.com';
const LOCALE = 'en-us';
const UA = 'Mozilla/5.0 (compatible; Talos-II-Archives/1.2; fan site)';
const CDN = /https?:\/\/web-static\.hg-cdn\.com\/upload\/image\/[A-Za-z0-9_\/.\-]+?\.(?:png|jpe?g|webp|gif)/i;
const TAGS = { notices: 'NOTICE', notice: 'NOTICE', events: 'EVENT', event: 'EVENT', news: 'NEWS' };
const NO_FEATURE = /suspension|account linking/i;   // housekeeping notices stay on /news but never lead the carousel
const FALLBACK_BODY = 'The full text is on the official Arknights: Endfield site.';
let cache = { at: 0, data: null };

const dec = s => { try { return decodeURIComponent(s) } catch { return s } };
const decode = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const text = h => decode(String(h).replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr|section)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n[ \n]*/g, '\n').trim();
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';

async function get(url, ms) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

// The listing is server-rendered: one card per news item = art (hg-cdn image whose alt is the title), a category, a date and a link to /news/<id>.
// Found by walking the art images, so it holds whether or not the whole card is wrapped in the link.
function parseList(html) {
  const b = bulletins(html);
  if (b.length) return b.filter(x => x && x.title && x.cid).map(x => ({ title: String(x.title).trim(), date: new Date((x.displayTime || 0) * 1000).toISOString().slice(0, 10), tag: TAGS[String(x.tab || '').toLowerCase()] || 'NEWS', img: x.cover || x.extraCover || '', url: `${BASE}/${LOCALE}/news/${x.cid}`, brief: String(x.brief || '') }));
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].filter(m => CDN.test(dec(m[0])));
  const items = [], seen = new Set();
  imgs.forEach((m, i) => {
    const tag = m[0], end = m.index + tag.length, next = imgs[i + 1] ? imgs[i + 1].index : end + 1600;
    const art = dec(tag).match(CDN)[0];
    const chunk = html.slice(end, Math.min(next, end + 1600));
    const t = text(chunk);
    const date = t.match(/\b(20\d\d)[-./](\d\d)[-./](\d\d)\b/), cat = t.match(/\b(Notices?|Events?|News)\b/i);
    if (!date || !cat) return;                                               // not a news card (logo, banner, etc.)
    const alt = decode((tag.match(/\balt="([^"]*)"/i) || [])[1] || '').trim();
    const title = alt || t.split('\n').map(s => s.trim()).find(s => s && !/^(Notices?|Events?|News|20\d\d[-./]\d\d[-./]\d\d)$/i.test(s)) || '';
    if (!title) return;
    const HREF = /href="([^"]*\/news\/([A-Za-z0-9_-]+))[^"]*"/g;          // the card's link sits just after the art, or wraps it
    const after = [...chunk.split('</a>')[0].matchAll(HREF)][0], before = [...html.slice(Math.max(0, m.index - 900), m.index).matchAll(HREF)].pop();
    const pick = after || before;
    let id = pick ? pick[2] : '';
    if (!id) {                                                               // JS router card: no <a href>. Look for a /news/<number> or an id field near the title text.
      const at = html.indexOf(alt || title);
      if (at >= 0) { const near = html.slice(Math.max(0, at - 500), at + 700), f = near.match(/\/news\/(\d{3,8})/) || near.match(/"(?:id|newsId|articleId|noticeId)"\s*:\s*"?(\d{3,8})/); if (f) id = f[1]; }
    }
    const url = id ? `${BASE}/${LOCALE}/news/${id}` : '';
    const iso = `${date[1]}-${date[2]}-${date[3]}`, key = title + '|' + iso;
    if (seen.has(key)) return;                                               // the page can repeat a card (desktop + mobile list)
    seen.add(key);
    items.push({ title, date: iso, tag: TAGS[cat[1].toLowerCase()] || 'NEWS', img: art, url });
  });
  return items;
}



// ---- Next.js "flight" data. The official site is a Next.js app: the notice list and each article's text are not in the visible markup but in
// self.__next_f.push([1,"..."]) blocks at the bottom of the page. That is where the notice ids (cid), titles, dates and article text live.
const unesc = t => t.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (_, c) => c[0] === 'u' && c.length === 5 ? String.fromCharCode(parseInt(c.slice(1), 16)) : ({ n: '\n', t: '\t', r: '', b: '', f: '' }[c] ?? c));
function flight(html) {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) { try { out += JSON.parse(m[1]) } catch {} }
  return out;
}
function arrayAt(t, from) {                                              // the balanced [...] that starts at t[from], string-aware
  let d = 0, str = false;
  for (let i = from; i < t.length; i++) {
    const c = t[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue }
    if (c === '"') str = true; else if (c === '[') d++; else if (c === ']' && --d === 0) return t.slice(from, i + 1);
  }
  return '';
}
function bulletins(html) {
  const fl = flight(html);
  for (const t of [fl, unesc(fl)]) {
    const i = t.indexOf('"bulletins":['); if (i < 0) continue;
    try { const a = JSON.parse(arrayAt(t, i + 12)); if (a.length) return a } catch {}
  }
  return [];
}
// text chunks look like  15:T79b,<79b bytes of text>  (hex length in BYTES); other long strings sit inside the JSON as "..." literals
function flightTexts(html) {
  const fl = flight(html), buf = Buffer.from(fl, 'utf8'), out = [];
  const re = /(?:^|\n)[0-9a-f]+:T([0-9a-f]+),/g; let m;
  while ((m = re.exec(fl))) { const start = Buffer.byteLength(fl.slice(0, m.index + m[0].length)), len = parseInt(m[1], 16); out.push({ v: buf.slice(start, start + len).toString('utf8'), k: 'chunk' }); re.lastIndex = m.index + m[0].length }
  for (const t of [fl, unesc(fl)]) for (const s of t.matchAll(/"((?:[^"\\]|\\.)*)"/g)) { if (s[1].length < 200) continue; let v; try { v = JSON.parse('"' + s[1] + '"') } catch { continue } out.push({ v, k: 'lit' }) }
  return out.filter(o => /<(p|br|div|li|h[1-6]|span)\b/i.test(o.v) && !/static\/chunks|function\s*\(|=>/.test(o.v.slice(0, 300))).sort((a, b) => b.v.length - a.v.length);
}

// The official article pages are rendered by JavaScript, so the visible HTML often has no article text at all. The text is still in the page,
// inside a <script> data blob (Next/Nuxt state, JSON-LD) or in the description meta tags, so look there when the markup comes back empty.
function walk(v, out, key) {
  if (typeof v === 'string') { if (v.length > 120 && /<(p|br|div|li|h[1-6])\b|\\n|\n/i.test(v) && !/function\s*\(|=>|\{\s*"|^\s*[.#@][\w-]+\s*\{/.test(v.slice(0, 200))) out.push({ v, k: String(key || '') }); return }
  if (Array.isArray(v)) { v.forEach(x => walk(x, out, key)); return }
  if (v && typeof v === 'object') for (const k in v) walk(v[k], out, k);
}
function embedded(html, title) {
  const found = [];
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const sc = m[1].trim(); if (sc.length < 150) continue;
    let j = null;
    if (/^[{\[]/.test(sc)) { try { j = JSON.parse(sc) } catch {} }
    if (!j) { const mm = sc.match(/(?:__NUXT__|__INITIAL_STATE__|__PRELOADED_STATE__)\s*=\s*(\{[\s\S]*\})\s*;?\s*$/); if (mm) { try { j = JSON.parse(mm[1]) } catch {} } }
    if (j) walk(j, found);
  }
  const good = found.filter(f => !/^(css|style|script|svg)/i.test(f.k)).sort((a, b) => (/content|body|detail|html|text|article/i.test(b.k) - /content|body|detail|html|text|article/i.test(a.k)) || b.v.length - a.v.length);
  const pick = good.find(f => /content|body|detail|html|text|article/i.test(f.k)) || good[0];
  if (pick) return clean(text(pick.v.replace(/\\n/g, '\n')), title);
  const meta = (html.match(/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]{40,})"/i) || [])[1];
  return meta ? [decode(meta).trim()] : [];
}
function clean(t, title) {
  const lines = String(t).split('\n').map(s => s.trim()).filter(Boolean);
  const at = lines.findIndex(l => l === title || (title.length > 12 && l.includes(title.slice(0, 24))));
  const body = (at >= 0 ? lines.slice(at + 1) : lines)
    .filter(l => !/^(Notices?|Events?|News|Latest|Share|Back|Return|Previous|Next|20\d\d[-./]\d\d[-./]\d\d)$/i.test(l))
    .map(l => (/^▼\s*\/*\s*/.test(l) ? '# ' + l.replace(/^▼\s*\/*\s*/, '') : l));
  let n = 0;
  return body.filter(l => (n += l.length) < 14000).slice(0, 140);
}

// Article text: the official notices use "▼// Section" markers for their headings, which become sub-headings here.
function parseBody(html, title) {
  const fx = flightTexts(html)[0];                                         // the article's HTML, from the page's flight data
  if (fx) { const b = clean(text(fx.v), title); if (b.join('').length > 150) return b }
  let h = html.replace(/<(script|style|noscript|svg|nav|header|footer)\b[\s\S]*?<\/\1>/gi, '');
  const m = h.match(/<(article|main)\b[\s\S]*<\/\1>/i); if (m) h = m[0];
  let body = clean(text(h), title);
  const chars = a => a.join('').length;
  if (chars(body) < 200) { const e = embedded(html, title); if (chars(e) > chars(body)) body = e; }   // page is JS-rendered: read the data blob instead
  return body;
}

const send = (res, data) => { res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=86400'); return res.status(200).json(data) };

module.exports = async (req, res) => {
  const debug = !!(req.query && req.query.debug);
  if (!debug && cache.data && Date.now() - cache.at < 15 * 60e3) return send(res, cache.data);
  try {
    const listUrl = `${BASE}/${LOCALE}/news`;
    const found = parseList(await get(listUrl, 7000));
    if (!found.length) throw new Error('no news cards found on the official page (its layout may have changed)');
    const items = found.slice(0, 12), errs = [];
    await Promise.all(items.map(async it => {
      if (!it.url) return;
      try { it.body = parseBody(await get(it.url, 8000), it.title); if (!it.body.length) errs.push('no text found: ' + it.url) } catch (e) { errs.push(String(e.message)) }
    }));
    let feats = 0; const ids = new Set();
    const out = items.map(it => {
      let id = slug(it.title); if (ids.has(id)) id += '-' + it.date; ids.add(id);
      const feature = !!it.img && !NO_FEATURE.test(it.title) && feats < 6;
      if (feature) feats++;
      return { id, tag: it.tag, date: it.date, feature, title: it.title, body: it.body && it.body.length ? it.body : [FALLBACK_BODY], source: { name: 'Arknights: Endfield, official site', url: it.url || listUrl }, img: it.img };
    });
    cache = { at: Date.now(), data: { updated: new Date().toISOString().slice(0, 10), note: 'Pulled live from the official Arknights: Endfield site (GRYPHLINE). Art and text belong to GRYPHLINE and Hypergryph.', items: out } };
    return send(res, debug ? { ...cache.data, _debug: { cards: found.length, bodyErrors: errs } } : cache.data);
  } catch (e) {
    if (cache.data) return send(res, cache.data);                            // last good copy beats an error
    return res.status(502).json({ error: String(e.message) });
  }
};
