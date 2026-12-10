// node scripts/sync-enemies.mjs [options] [Enemy Name ...]      (npm run enemies)
//
// Reads the Enemies list and every enemy page on endfield.wiki.gg through the MediaWiki API (api.php?action=parse),
// turns each page into one record, downloads every enemy sprite, and writes:
//   public/data/enemies.json        all enemies (the /enemies page reads only this file)
//   public/img/wiki/<file>          the sprites, referenced from the JSON as /img/wiki/<file>
// Run it whenever the wiki changes; commit the result. The site never calls the wiki for enemy data at request time.
//
//   (no names)     every enemy on the wiki's Enemies page (new ones are added, the order follows the wiki)
//   Ram "Ruan Yi"  only those; every other enemy already in enemies.json is kept as it is
//   --refresh      ignore the saved wiki HTML in scripts/.cache/enemies and fetch again
//   --no-icons     skip sprite downloads (the page then loads sprites from the wiki)
//   --offline      never touch the network: read pages from scripts/.cache/enemies only
//   --debug        also write scripts/.cache/enemies/<slug>.tokens.txt, the line-by-line view the parser reads
//   --delay=<ms>   pause between wiki requests (default 500)
//
// A field the wiki leaves empty keeps its previous value from enemies.json, so hand-written entries are not wiped.
// Needs Node 20+. No packages.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { parseEnemy, parseEnemyList, slugOf, greekName, TIERS } from './lib/parse-enemy.mjs';
import { BASE } from './lib/parse-operator.mjs';
import { parseHTML, tokens } from './lib/wiki-dom.mjs';

const root = new URL('../', import.meta.url);
const OUT_JSON = new URL('public/data/enemies.json', root), ICON_DIR = new URL('public/img/wiki/', root), CACHE = new URL('scripts/.cache/enemies/', root);
const args = process.argv.slice(2), flag = n => args.includes('--' + n), opt = (n, d) => (args.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1] ?? d;
const OFFLINE = flag('offline'), names = args.filter(a => !a.startsWith('--'));
const DELAY = +opt('delay', 500), UA = process.env.WIKI_UA || 'Talos-II-Archives-sync/1.0 (unofficial Endfield fan site; enemy data sync)';
// Enemies to fetch even when the wiki's Enemies list leaves them out, and the faction to file them under
// (the wiki gives Wild Tuskbeast no Type, so it would land in Unclassified).
const EXTRA = { 'Wild Tuskbeast': { faction: 'Wildlife', tier: 'Common' } };
const FACTION_FIX = Object.fromEntries(Object.entries(EXTRA).filter(([, v]) => v.faction).map(([k, v]) => [k, v.faction]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(CACHE, { recursive: true }); mkdirSync(ICON_DIR, { recursive: true });

// ---- wiki access (same as sync-operators.mjs) ----
async function http(url, tries = 4) {
  for (let t = 1; ; t++) {
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': '*/*' } }) } catch (e) { if (t >= tries) throw e; await sleep(1000 * t); continue }
    if (r.ok) return r;
    if ((r.status === 429 || r.status >= 500) && t < tries) { await sleep((+r.headers.get('retry-after') || 2 * t) * 1000); continue }
    throw new Error(`HTTP ${r.status} for ${url}${r.status === 403 ? ' (the wiki may be blocking this client: set WIKI_UA to a descriptive User-Agent)' : ''}`);
  }
}
async function pageHtml(title, cacheName) {
  const file = new URL(cacheName + '.html', CACHE);
  if (!flag('refresh') && existsSync(file)) return readFileSync(file, 'utf8');
  if (OFFLINE) throw new Error('no saved page in scripts/.cache/enemies (--offline)');
  const u = `${BASE}/api.php?action=parse&page=${encodeURIComponent(title.replace(/ /g, '_'))}&prop=text&format=json&formatversion=2&redirects=1&maxlag=5`;
  const j = await (await http(u)).json();
  if (j.error) throw new Error(`${j.error.code}: ${j.error.info}`);
  const html = j.parse?.text; if (!html) throw new Error('empty parse result');
  writeFileSync(file, html); await sleep(DELAY);
  return html;
}
const titleOf = e => decodeURIComponent((e.page || e.wiki || '').split('/wiki/')[1] || e.name.replace(/ /g, '_')).replace(/_/g, ' ');
const dump = html => tokens(parseHTML(html)).map(t => t.k === 'h' ? `\n## h${t.level} #${t.id}  ${t.text}` : t.k === 'i' ? `  [img ${t.imgs.map(i => i.alt || i.src).join(' | ')}]${t.tbl ? ' (table)' : ''}`
  : `  ${t.t.slice(0, 160)}${t.imgs.length ? '   [img ' + t.imgs.map(i => i.alt || i.src).join(' | ') + ']' : ''}${t.links.length ? '   [links ' + t.links.map(l => l.title || l.href).join(' | ') + ']' : ''}${t.tbl ? ' (table)' : ''}`).join('\n');

// ---- sprites: download once to public/img/wiki ----
const localName = u => decodeURIComponent(u.split('/').pop()).replace(/[^A-Za-z0-9._-]+/g, '_');
async function sprite(u) {
  if (!u || flag('no-icons')) return '';
  const f = localName(u), file = new URL(f, ICON_DIR);
  if (existsSync(file)) return '/img/wiki/' + f;
  if (OFFLINE) return '';
  try {
    const r = await http(u, 3), type = r.headers.get('content-type') || '';
    if (!/^image\//.test(type)) throw new Error('not an image: ' + type);
    writeFileSync(file, Buffer.from(await r.arrayBuffer())); await sleep(120);
    return '/img/wiki/' + f;
  } catch (e) { console.log(`       sprite failed: ${u} (${e.message})`); return '' }
}

// ---- main ----
const prev = existsSync(OUT_JSON) ? (() => { try { return JSON.parse(readFileSync(OUT_JSON, 'utf8')) } catch { return null } })() : null;
const before = new Map((prev?.enemies || []).map(e => [e.name, e]));
let factions = { ...(prev?.factions || {}) };

// 1. the list: from the wiki's Enemies page, falling back to the names already in enemies.json
let list = [...before.values()].map(e => ({ name: e.name, faction: e.faction, tier: e.tier, sprite: e.sprite, page: e.wiki }));
if (!names.length) {
  try {
    const html = await pageHtml('Enemies', '_enemies-list');
    if (flag('debug')) writeFileSync(new URL('_enemies-list.tokens.txt', CACHE), dump(html));
    const got = parseEnemyList(html);
    console.log(`Enemies page: ${got.enemies.length} enemies in ${Object.keys(got.factions).length} factions`);
    if (got.enemies.length >= 20) {
      // a list name that only differs in spelling from a known enemy (Falsewings Alpha / Falsewings α) is that enemy: keep its name and page
      const bySlug = new Map(); for (const e of before.values()) { const k = slugOf(e.name), o = bySlug.get(k); if (!o || (!o.stats && e.stats)) bySlug.set(k, e) }
      got.enemies = got.enemies.map(e => { const o = bySlug.get(slugOf(e.name)); return o && o.name !== e.name ? { ...e, name: o.name, page: o.wiki || e.page } : e });
      const known = new Set(got.enemies.map(e => e.name));
      list = [...got.enemies, ...list.filter(e => !known.has(e.name))];   // anything the list page dropped is kept, after the rest
      for (const [k, v] of Object.entries(got.factions)) if (v || !factions[k]) factions[k] = v || factions[k] || '';
    } else console.log('  too few found on the list page; using the names already in enemies.json (run with --debug and check _enemies-list.tokens.txt)');
  } catch (e) { console.log(`Enemies page failed (${e.message}); using the names already in enemies.json`) }
}
for (const [n, v] of Object.entries(EXTRA)) if (!list.some(e => slugOf(e.name) === slugOf(n))) list.push({ name: n, faction: v.faction, tier: v.tier, page: `${BASE}/wiki/${encodeURIComponent(n.replace(/ /g, '_'))}` });
list = list.map(e => ({ ...e, name: greekName(e.name) }));   // Falsewings Alpha -> Falsewings α (the page link stays as it is)
{ const seen = new Set(); list = list.filter(e => { const k = slugOf(e.name); if (seen.has(k)) return false; seen.add(k); return true }) }   // never two records for one enemy
const todo = names.length ? names.map(n => list.find(e => slugOf(e.name) === slugOf(n)) || { name: greekName(n), ...(EXTRA[n] || {}) }) : list;
console.log(`\nSyncing ${todo.length} enem${todo.length === 1 ? 'y' : 'ies'} from ${BASE}/api.php\n`);

// 2. each enemy page
const out = new Map([...before].map(([k, v]) => [k, v])), failed = [], thin = [];
const keep = (a, b) => (a === null || a === undefined || a === '' || (Array.isArray(a) && !a.length)) ? b : a;
for (const e of todo) {
  const slug = slugOf(e.name), title = titleOf(e);
  try {
    const html = await pageHtml(title, slug);
    if (flag('debug')) writeFileSync(new URL(slug + '.tokens.txt', CACHE), dump(html));
    const { warnings, ...r } = parseEnemy(html, { name: e.name });
    const old = before.get(e.name) || [...before.values()].find(o => slugOf(o.name) === slug) || {};
    const spriteUrl = r.sprite || (e.sprite ? `${BASE}/images/${encodeURIComponent(e.sprite)}` : '');
    const rec = {
      slug, name: e.name,
      tier: keep(r.tier, keep(e.tier, old.tier)) || 'Common',
      faction: FACTION_FIX[e.name] || keep(r.faction, keep(e.faction, old.faction)) || 'Unclassified',
      sprite: decodeURIComponent(spriteUrl.split('/').pop() || '') || old.sprite || '',
      img: keep(await sprite(spriteUrl), old.img || ''),
      wiki: e.page || old.wiki || `${BASE}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      id: keep(r.id, old.id), desc: keep(r.desc, old.desc),
      attackPattern: keep(r.attackPattern, old.attackPattern), position: keep(r.position, old.position),
      stats: keep(r.stats, old.stats), stagger: keep(r.stagger, old.stagger), range: keep(r.range, old.range), weight: keep(r.weight, old.weight),
      res: keep(r.res, old.res), where: keep(r.where, old.where || []), drops: keep(r.drops, old.drops || []), notes: keep(r.notes, old.notes || [])
    };
    for (const k of Object.keys(rec)) if (rec[k] === undefined || rec[k] === null || rec[k] === '') delete rec[k];
    out.set(e.name, rec);
    if (!rec.stats) thin.push(e.name);
    console.log(`  ok   ${e.name.slice(0, 30).padEnd(30)} ${(rec.tier || '').padEnd(8)} ${rec.stats ? 'stats' : '-----'} ${rec.res ? 'res' : '---'} ${rec.img ? 'sprite' : ''}${warnings.length ? '   ! ' + warnings.join('; ') : ''}`);
  } catch (err) { failed.push(e.name); console.log(`  FAIL ${e.name.padEnd(30)} ${err.message}`) }
}

// 3. write: wiki order, factions in first-seen order
const order = names.length ? [...before.keys(), ...todo.map(e => e.name).filter(n => !before.has(n))] : list.map(e => e.name);
const enemies = [], seenSlug = new Set();
for (const n of order) {
  const e = out.get(n); if (!e) continue;
  const i = enemies.findIndex(x => x.slug === e.slug);
  if (i < 0) { seenSlug.add(e.slug); enemies.push(e) } else if (!enemies[i].stats && e.stats) enemies[i] = e;   // one record per enemy: keep the one with stats
}
for (const e of enemies) if (!(e.faction in factions)) factions[e.faction] = '';
const used = [...new Set(enemies.map(e => e.faction))];
factions = Object.fromEntries(used.map(f => [f, factions[f] || '']));
const json = JSON.stringify({ updated: new Date().toISOString().slice(0, 10), source: `${BASE}/wiki/Enemies (CC BY-SA)`, tiers: TIERS, factions, count: enemies.length, enemies }, null, 1)
  .replace(/\[\n\s*((?:\"(?:[^\"\\\n]|\\.)*\"|-?[\d.]+|null)(?:,\n\s*(?:\"(?:[^\"\\\n]|\\.)*\"|-?[\d.]+|null))*)\n\s*\]/g, (_, b) => '[' + b.replace(/,\n\s*/g, ', ') + ']');
writeFileSync(OUT_JSON, json + '\n');
console.log(`\nWrote public/data/enemies.json (${enemies.length} enemies, ${enemies.filter(e => e.stats).length} with stats).`);
if (thin.length) console.log(`\n${thin.length} enem${thin.length === 1 ? 'y has' : 'ies have'} no stats yet: ${thin.slice(0, 15).join(', ')}${thin.length > 15 ? ' …' : ''}\nIf the wiki page does have them, run with --debug <Name> and look at scripts/.cache/enemies/<slug>.tokens.txt.`);
if (failed.length) { console.log(`\nFailed pages: ${failed.join(', ')} (kept from the previous file)`); process.exitCode = 1 }
