// node scripts/sync-catalog.mjs <weapons|gear|items|all> [options] [Name ...]      (npm run weapons / gear / items / catalog)
//
// Reads the wiki's Weapons, Gear or Items list page and then every page it links, through the MediaWiki API
// (api.php?action=parse), and writes:
//   public/data/weapons.json | gear.json | items.json     the /weapons, /gear and /items pages read only these files
//   public/img/wiki/<file>                                 every entry's icon, referenced as /img/wiki/<file>
// Run it whenever the wiki changes; commit the result. The site never calls the wiki at request time.
//
//   Forgeborn Scathe "Wedge"   only those (of the chosen kind); everything else in the file is kept
//   --refresh      ignore the saved wiki HTML in scripts/.cache/<kind> and fetch again
//   --no-icons     skip icon downloads (the page then loads icons from the wiki)
//   --offline      never touch the network: read pages from scripts/.cache/<kind> only
//   --debug        also write scripts/.cache/<kind>/<slug>.tokens.txt, the line-by-line view the reader sees
//   --delay=<ms>   pause between wiki requests (default 500)
//   --limit=<n>    only the first n entries of the list (to try a run quickly)
//
// A page that fails keeps its previous record. Needs Node 20+. No packages.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { parseIndex, parseEntry, slugOf, KINDS } from './lib/parse-entry.mjs';
import { BASE } from './lib/parse-operator.mjs';
import { parseHTML, tokens } from './lib/wiki-dom.mjs';

const root = new URL('../', import.meta.url), ICON_DIR = new URL('public/img/wiki/', root);
const args = process.argv.slice(2), flag = n => args.includes('--' + n), opt = (n, d) => (args.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1] ?? d;
const words = args.filter(a => !a.startsWith('--'));
const which = (words[0] || '').toLowerCase();
const kinds = which === 'all' ? Object.keys(KINDS) : KINDS[which] ? [which] : null;
if (!kinds) { console.error('Usage: node scripts/sync-catalog.mjs <weapons|gear|items|all> [options] [Name ...]'); process.exit(1) }
const names = words.slice(1), OFFLINE = flag('offline'), LIMIT = +opt('limit', 0);
const DELAY = +opt('delay', 500), UA = process.env.WIKI_UA || 'Talos-II-Archives-sync/1.0 (unofficial Endfield fan site; catalog sync)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(ICON_DIR, { recursive: true });

async function http(url, tries = 4) {
  for (let t = 1; ; t++) {
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': '*/*' } }) } catch (e) { if (t >= tries) throw e; await sleep(1000 * t); continue }
    if (r.ok) return r;
    if ((r.status === 429 || r.status >= 500) && t < tries) { await sleep((+r.headers.get('retry-after') || 2 * t) * 1000); continue }
    throw new Error(`HTTP ${r.status} for ${url}${r.status === 403 ? ' (the wiki may be blocking this client: set WIKI_UA to a descriptive User-Agent)' : ''}`);
  }
}
async function pageHtml(cache, title, file) {
  const f = new URL(file + '.html', cache);
  if (!flag('refresh') && existsSync(f)) return readFileSync(f, 'utf8');
  if (OFFLINE) throw new Error('no saved page (--offline)');
  const u = `${BASE}/api.php?action=parse&page=${encodeURIComponent(title.replace(/ /g, '_'))}&prop=text&format=json&formatversion=2&redirects=1&maxlag=5`;
  const j = await (await http(u)).json();
  if (j.error) throw new Error(`${j.error.code}: ${j.error.info}`);
  const html = j.parse?.text; if (!html) throw new Error('empty parse result');
  writeFileSync(f, html); await sleep(DELAY);
  return html;
}
const localName = u => decodeURIComponent(u.split('/').pop()).replace(/[^A-Za-z0-9._-]+/g, '_');
async function icon(u) {
  if (!u || flag('no-icons') || !u.startsWith(BASE)) return '';
  const f = localName(u), file = new URL(f, ICON_DIR);
  if (existsSync(file)) return '/img/wiki/' + f;
  if (OFFLINE) return '';
  try {
    const r = await http(u, 3), type = r.headers.get('content-type') || '';
    if (!/^image\//.test(type)) throw new Error('not an image: ' + type);
    writeFileSync(file, Buffer.from(await r.arrayBuffer())); await sleep(80);
    return '/img/wiki/' + f;
  } catch (e) { return '' }
}
const dump = html => tokens(parseHTML(html)).map(t => t.k === 'h' ? `\n## h${t.level} #${t.id}  ${t.text}` : t.k === 'i' ? `  [img ${t.imgs.map(i => i.alt || i.src).join(' | ')}]${t.tbl ? ' (table)' : ''}`
  : `  ${t.t.slice(0, 160)}${t.imgs.length ? '   [img ' + t.imgs.map(i => i.alt || i.src).join(' | ') + ']' : ''}${t.tbl ? ' (table)' : ''}`).join('\n');
const titleOf = e => decodeURIComponent((e.page || e.wiki || '').split('/wiki/')[1] || e.name.replace(/ /g, '_')).replace(/_/g, ' ');

for (const kind of kinds) {
  const K = KINDS[kind], OUT = new URL(`public/data/${kind}.json`, root), CACHE = new URL(`scripts/.cache/${kind}/`, root);
  mkdirSync(CACHE, { recursive: true });
  const prev = existsSync(OUT) ? (() => { try { return JSON.parse(readFileSync(OUT, 'utf8')) } catch { return null } })() : null;
  const before = new Map((prev?.entries || []).filter(e => !e.name.includes('/')).map(e => [e.slug, e]));   // "Item/Gatherables" was a category link, not an entry
  console.log(`\n=== ${kind.toUpperCase()} ===`);

  // 1. the list page
  let list = [...before.values()].map(e => ({ name: e.name, group: e.group, sub: e.sub, icon: e.iconUrl, page: e.wiki }));
  try {
    const html = await pageHtml(CACHE, K.page, '_index');
    if (flag('debug')) writeFileSync(new URL('_index.tokens.txt', CACHE), dump(html));
    const got = [...parseIndex(html, kind)], subs = parseIndex(html, kind).subpages || [];
    console.log(`${K.page} page: ${got.length} entries in ${new Set(got.map(e => e.group)).size} groups`);
    // each category's own page ("Item/Gatherables") lists everything in it; read them all so no category is cut short
    for (const sp of subs) {
      const title = decodeURIComponent(sp.page.split('/wiki/')[1] || '').replace(/_/g, ' ');
      try {
        const h = await pageHtml(CACHE, title, '_group-' + slugOf(title));
        if (flag('debug')) writeFileSync(new URL('_group-' + slugOf(title) + '.tokens.txt', CACHE), dump(h));
        const more = parseIndex(h, kind, { group: sp.group }), have = new Set(got.map(e => slugOf(e.name)));
        const add = more.filter(e => !have.has(slugOf(e.name)));
        // the category page knows the subgroup better than the overview: take it for entries that had none
        for (const e of more) { const o = got.find(x => slugOf(x.name) === slugOf(e.name)); if (o && !o.sub && e.sub) o.sub = e.sub }
        got.push(...add);
        console.log(`  ${title}: ${more.length} listed, ${add.length} new`);
      } catch (e) { console.log(`  ${title}: failed (${e.message})`) }
    }
    if (got.length >= 5) { const known = new Set(got.map(e => slugOf(e.name))); list = [...got, ...list.filter(e => !known.has(slugOf(e.name)))] }
    else console.log(`  too few found; keeping the list already in ${kind}.json (run with --debug and check scripts/.cache/${kind}/_index.tokens.txt)`);
  } catch (e) { console.log(`${K.page} page failed (${e.message}); keeping the list already in ${kind}.json`) }
  let todo = names.length ? names.map(n => list.find(e => slugOf(e.name) === slugOf(n)) || { name: n, group: '', sub: '' }) : list;
  if (LIMIT) todo = todo.slice(0, LIMIT);
  console.log(`Syncing ${todo.length} ${kind} from ${BASE}/api.php\n`);

  // 2. every page
  const out = new Map(before), failed = [], thin = [];
  for (const e of todo) {
    const slug = slugOf(e.name);
    try {
      const html = await pageHtml(CACHE, titleOf(e), slug);
      if (flag('debug')) writeFileSync(new URL(slug + '.tokens.txt', CACHE), dump(html));
      const { warnings, ...r } = parseEntry(html, { name: e.name });
      const old = before.get(slug) || {};
      const iconUrl = r.icon || e.icon || old.iconUrl || '';
      const rec = {
        slug, name: e.name, group: e.group || old.group || r.fields.Type || 'Other', sub: e.sub || old.sub || '',
        rarity: r.rarity || old.rarity || 0, iconUrl, icon: (await icon(iconUrl)) || old.icon || '',
        wiki: e.page || old.wiki || `${BASE}/wiki/${encodeURIComponent(e.name.replace(/ /g, '_'))}`,
        fields: Object.keys(r.fields).length ? r.fields : old.fields || {}, desc: r.desc || old.desc || '', flavor: r.flavor.length ? r.flavor : old.flavor || [],
        blocks: r.blocks.length ? r.blocks : old.blocks || []
      };
      out.set(slug, rec);
      if (!rec.blocks.length && !Object.keys(rec.fields).length) thin.push(e.name);
      console.log(`  ok   ${e.name.slice(0, 34).padEnd(34)} ${rec.rarity ? rec.rarity + '★' : '  '}  facts ${String(Object.keys(rec.fields).length).padStart(2)}  blocks ${String(rec.blocks.length).padStart(2)}${rec.icon ? '  icon' : ''}${warnings.length ? '   ! ' + warnings.join('; ') : ''}`);
    } catch (err) { failed.push(e.name); console.log(`  FAIL ${e.name.padEnd(34)} ${err.message}`) }
  }

  // 3. write, in list order
  const order = [...new Set([...list.map(e => slugOf(e.name)), ...out.keys()])];
  const entries = order.map(s => out.get(s)).filter(Boolean);
  const groups = [...new Set([...K.groups.filter(g => g !== 'Kit'), ...entries.map(e => e.group)])].filter(g => entries.some(e => e.group === g));
  writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), source: `${BASE}/wiki/${K.page} (CC BY-SA)`, kind, groups, count: entries.length, entries }, null, 1)
    .replace(/\[\n\s*((?:\"(?:[^\"\\\n]|\\.)*\"|-?[\d.]+)(?:,\n\s*(?:\"(?:[^\"\\\n]|\\.)*\"|-?[\d.]+))*)\n\s*\]/g, (_, b) => '[' + b.replace(/,\n\s*/g, ', ') + ']') + '\n');
  console.log(`\nWrote public/data/${kind}.json (${entries.length} entries).`);
  if (thin.length) console.log(`${thin.length} came back empty: ${thin.slice(0, 12).join(', ')}${thin.length > 12 ? ' …' : ''}. Run with --debug "<Name>" and look at scripts/.cache/${kind}/<slug>.tokens.txt.`);
  if (failed.length) { console.log(`Failed pages: ${failed.slice(0, 20).join(', ')}${failed.length > 20 ? ` … (${failed.length})` : ''} (kept from the previous file)`); process.exitCode = 1 }
}
