// wiki enemy pages (HTML from api.php?action=parse) -> records. Pure: no network, no files.
// Like parse-operator.mjs, pages are read by their visible labels ("Class", "Stagger HP", "Physical" ...) and heading text,
// not by CSS classes, so a restyle of the wiki does not break it. Anything not found is left empty and listed in `warnings`.
import { parseHTML, tokens, findAll, clean, textOf } from './wiki-dom.mjs';
import { BASE, fullSize } from './parse-operator.mjs';

export const TIERS = ['Common', 'Advanced', 'Elite', 'Alpha', 'Boss'];
export const ELEMENTS = ['Physical', 'Heat', 'Electric', 'Cryo', 'Nature', 'Æther'];
const EL_ALIAS = { ether: 'Æther', aether: 'Æther', 'æther': 'Æther', physical: 'Physical', heat: 'Heat', electric: 'Electric', cryo: 'Cryo', nature: 'Nature' };
const elOf = s => { const m = clean(s).toLowerCase().match(/\b(physical|heat|electric|cryo|nature|aether|æther|ether)\b/); return m ? EL_ALIAS[m[1]] : null };
// a cell's label: its text, or the alt / title of an icon when the cell has no text (element headers are often icons only)
const labelOf = c => cellText(c) || findAll(c, x => x.tag === 'img' || x.tag === 'a').map(x => x.attrs.alt || x.attrs.title || '').map(x => x.replace(/\.(png|svg|webp|gif)$/i, '').replace(/_/g, ' ')).find(Boolean) || '';
const NONE = /^(?:tba|tbd|none|n\/a|-|—|–|unknown|\?+)$/i;
const BLK = new Set(['div', 'p', 'li', 'ul', 'ol', 'tr', 'td', 'th', 'dd', 'dt', 'table', 'h2', 'h3', 'h4']);
const cellText = n => clean((function t(x) {
  if (x.text !== undefined) return x.text;
  if (x.tag === 'br') return ' ';
  if (x.attrs && /mw-editsection|reference/.test(x.attrs.class || '')) return '';
  const inner = (x.children || []).map(t).join('');
  return BLK.has(x.tag) ? ` ${inner} ` : inner;
})(n));
const cellsOf = r => (r.children || []).filter(c => c.tag === 'td' || c.tag === 'th');
const rowsOf = t => findAll(t, r => r.tag === 'tr').map(cellsOf);
const nk = s => clean(s).toLowerCase().replace(/[^a-z0-9æ]/g, '');   // label key: case, spaces and punctuation ignored ("Finisher ATK  Mult." = "finisheratkmult")
const num = s => { const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? +m[0] : null };
const pageUrl = name => `${BASE}/wiki/${encodeURIComponent(name.replace(/ /g, '_')).replace(/%2C/g, ',')}`;
// "Falsewings Alpha" -> "Falsewings α": a Greek-letter variant suffix is always shown as the letter
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', theta: 'θ', sigma: 'σ', omega: 'ω' };
export const greekName = n => String(n).replace(/\s+(alpha|beta|gamma|delta|epsilon|zeta|theta|sigma|omega)$/i, (_, w) => ' ' + GREEK[w.toLowerCase()]);
export const slugOf = n => String(n).toLowerCase().replace(/æ/g, 'ae').replace(/[αβγδεζθσω]/g, c => Object.keys(GREEK).find(k => GREEK[k] === c)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isSprite = i => /_sprite\.(png|webp|gif)/i.test(decodeURIComponent(i.src || '')) || /\bsprite\b/i.test(i.alt || '');
const spriteFile = src => decodeURIComponent(fullSize(src).split('/').pop() || '');

// ---------- the Enemies list page ----------
// Walks the page in order: an h2 is a faction ("Landbreakers"), a tier word as a heading or a line on its own sets the tier,
// and every sprite image (normally wrapped in a link to the enemy's page) is one enemy. The faction intro line under each
// h2 becomes the faction's description.
export function parseEnemyList(html) {
  const root = parseHTML(html), toks = tokens(root), out = [], factions = {}, seen = new Set();
  // sprite src -> the page link around it (or the nearest page link in the same card), so the name is the page title, not the file name
  const wrap = new Map();
  for (const img of findAll(root, x => x.tag === 'img')) {
    let a = img.parent; while (a && a.tag !== 'a') a = a.parent;
    const ok = l => l && /^\/wiki\//.test(l.attrs.href || '') && !/^\/wiki\/(File|Category|Special):/i.test(l.attrs.href);
    if (!ok(a)) { let p = img.parent; for (let up = 0; p && up < 3 && !ok(a); up++, p = p.parent) a = findAll(p, x => x.tag === 'a').find(ok) }
    if (ok(a)) wrap.set(img.attrs.src || '', { title: a.attrs.title || '', href: a.attrs.href, text: clean(textOf(a)) });
  }
  let fac = '', tier = '', wantDesc = false;
  const tierOf = s => TIERS.find(t => new RegExp(`^${t}(?:\\s+enem(?:y|ies))?:?$`, 'i').test(clean(s))) || null;
  for (const t of toks) {
    if (t.k === 'h') {
      const tr = tierOf(t.text);
      if (tr) { tier = tr; continue }
      if (t.level === 2) {
        if (/^(see also|references|navigation|gallery|trivia|notes)$/i.test(t.text)) { fac = ''; continue }
        fac = clean(t.text.replace(/\(.*?\)/g, '')); tier = ''; wantDesc = true; factions[fac] ??= ''; continue;
      }
      continue;
    }
    if (!fac) continue;
    if (t.k === 't' && !t.imgs.some(isSprite)) {
      const tr = tierOf(t.t); if (tr) { tier = tr; continue }
      if (wantDesc && !t.tbl && t.t.length > 12) { factions[fac] = t.t; wantDesc = false }
      continue;
    }
    const sprites = (t.imgs || []).filter(isSprite);
    sprites.forEach((img, k) => {
      const link = wrap.get(img.src) || (t.links || []).filter(l => /^\/wiki\//.test(l.href) && !/^\/wiki\/(File|Category|Special):/i.test(l.href))[k];
      const title = clean(link?.title || decodeURIComponent((link?.href || '').replace(/^\/wiki\//, '').replace(/#.*$/, '')).replace(/_/g, ' '));
      // "Si/Enemy" (an enemy version on a subpage) shows as "Si"
      const name = greekName(clean((title || link?.text || spriteFile(img.src).replace(/_sprite\.\w+$/i, '').replace(/_/g, ' ')).replace(/\/(Enemy|Boss)$/i, '')));
      if (!name || seen.has(slugOf(name))) return;
      seen.add(slugOf(name));
      out.push({ name, faction: fac, tier, sprite: spriteFile(img.src), page: link ? BASE + link.href.replace(/#.*$/, '') : pageUrl(name) });
    });
  }
  return { enemies: out, factions };
}

// ---------- one enemy page ----------
export function parseEnemy(html, { name } = {}) {
  const root = parseHTML(html), toks = tokens(root), warnings = [];
  const lines = toks.filter(t => t.k === 't');
  const tables = findAll(root, n => n.tag === 'table');

  // label -> value: "Label Value" on one line, "Label" then the value on the next line, or a label cell followed by its value cell
  const cols = new Map();   // header cell -> the cell under it, for tables laid out as a row of labels over a row of values
  for (const tb of tables) { const rows = rowsOf(tb); rows.forEach((r, i) => {
    const nx = rows[i + 1]; if (!nx || nx.length !== r.length || r.length < 2) return;
    // a header row is all <th>, or (in a plain <td> table) all text labels over a row with numbers in it; an infobox row (<th> + <td>) is not
    const allTh = r.every(c => c.tag === 'th'), noTh = !r.some(c => c.tag === 'th') && !nx.some(c => c.tag === 'th');
    const head = allTh || (noTh && r.every(c => labelOf(c) && num(labelOf(c)) === null) && nx.some(c => num(cellText(c)) !== null));
    if (!head || nx.every(c => c.tag === 'th')) return;
    r.forEach((c, k) => { const key = nk(labelOf(c)); if (key && key.length < 40 && !cols.has(key)) cols.set(key, cellText(nx[k])) });
  }) }
  const pairs = new Map();
  for (const tb of tables) for (const row of rowsOf(tb)) for (let i = 0; i + 1 < row.length; i++) {
    const k = nk(cellText(row[i])); if (k && k.length < 40 && !pairs.has(k)) pairs.set(k, cellText(row[i + 1]));
  }
  for (const dt of findAll(root, n => n.tag === 'dt')) {
    const dd = dt.parent.children[dt.parent.children.indexOf(dt) + 1];
    if (dd && dd.tag === 'dd') { const k = nk(cellText(dt)); if (!pairs.has(k)) pairs.set(k, cellText(dd)) }
  }
  // every value the page gives for a label: column tables, label/value cells, then plain lines
  const values = lab => {
    const l = nk(lab), out = [];
    if (cols.get(l)) out.push(cols.get(l));
    if (pairs.get(l)) out.push(pairs.get(l));
    return out;
  };
  const field = (...labels) => {
    for (const lab of labels) {
      const l = lab.toLowerCase(), v = values(lab);
      if (v.length) return v[0];
      for (let i = 0; i < lines.length; i++) {
        const t = lines[i].t, tl = t.toLowerCase();
        if (tl === l || nk(t) === nk(lab)) return lines[i + 1] ? lines[i + 1].t : '';
        if (tl.startsWith(l + ' ') || tl.startsWith(l + ':')) return t.slice(lab.length).replace(/^[\s:.]+/, '');
      }
    }
    return '';
  };

  const rec = { name, tier: '', faction: '', attackPattern: '', position: '', id: '', desc: '', sprite: '', stats: null, stagger: null, range: null, weight: null, res: null, where: [], drops: [], notes: [] };
  const cls = field('Class', 'Enemy class', 'Tier'); rec.tier = TIERS.find(t => new RegExp(`\\b${t}\\b`, 'i').test(cls)) || '';
  const typ = field('Type', 'Faction', 'Enemy type'); rec.faction = /^(not listed|none|-|—)?$/i.test(typ) ? '' : clean(typ);
  rec.attackPattern = field('Attack pattern');
  rec.position = ([...values('Location'), field('Location')].find(v => /^(ground|air|aerial|flying)/i.test(v || '')) || '').replace(/\s*\(.*\)$/, '');
  rec.id = (field('Internal name', 'Internal ID', 'ID').match(/eny_\w+/) || html.match(/\beny_\d{3,4}_\w+/) || [''])[0];

  // sprite: the first *_sprite image on the page
  const spr = findAll(root, n => n.tag === 'img').map(i => ({ alt: i.attrs.alt || '', src: i.attrs.src || '' })).find(isSprite);
  if (spr) rec.sprite = fullSize(spr.src);

  // description: the text under a "Description" heading, else the first quoted line of the infobox
  const hIdx = toks.findIndex(t => t.k === 'h' && /description|profile|archive/i.test(t.text));
  if (hIdx >= 0) { const d = toks.slice(hIdx + 1).find(t => t.k === 't' && t.t.length > 15); if (d) rec.desc = d.t }
  if (!rec.desc) { const q = lines.find(l => /^["“].{15,}["”]$/.test(l.t)); if (q) rec.desc = q.t }
  if (!rec.desc) { const d = field('Description'); if (d.length > 15) rec.desc = d }
  rec.desc = rec.desc.replace(/^["“]|["”]$/g, '');

  // attributes: the table with HP / ATK / DEF rows; the header row (or the first row) gives the levels
  for (const tb of tables) {
    const rows = rowsOf(tb), get = k => rows.find(r => r.length > 1 && cellText(r[0]).replace(/:$/, '').toUpperCase() === k);
    const hp = get('HP'), atk = get('ATK'); if (!hp || !atk) continue;
    const head = rows.find(r => r !== hp && r !== atk && r.slice(1).filter(c => num(cellText(c)) !== null).length >= 2) || [];
    const vals = r => r ? r.slice(1).map(c => num(cellText(c))).filter(v => v !== null) : [];
    let levels = head.slice(1).map(c => num(cellText(c))).filter(v => v !== null);
    const H = vals(hp), A = vals(atk), D = vals(get('DEF'));
    if (levels.length !== H.length) levels = H.length === 6 ? [1, 20, 40, 60, 80, 90] : H.map((_, i) => i + 1);
    rec.stats = { levels, HP: H, ATK: A, DEF: D.length === H.length ? D : H.map(() => D[0] ?? null) };
    break;
  }
  if (!rec.stats) warnings.push('no attributes table');

  const n = (...l) => num(field(...l));
  const st = { hp: n('Stagger HP'), recovery: n('Stagger Recovery', 'Stagger recovery time'), finisherAtk: n('Finisher ATK Mult', 'Finisher ATK Multiplier', 'Finisher ATK Mult.', 'Finisher ATK Multi', 'Finisher Multiplier', 'Finisher ATK'), finisherSp: n('Finisher SP Gain', 'Finisher SP') };
  if (Object.values(st).some(v => v !== null)) rec.stagger = st; else warnings.push('no stagger data');
  rec.range = n('Attack Range'); rec.weight = n('Weight');

  // resistances: a row of element names with the values in the next row, or label/value pairs
  const res = {};
  for (const tb of tables) {
    const rows = rowsOf(tb);
    rows.forEach((r, i) => {
      const els = r.map(c => elOf(labelOf(c)));
      if (els.filter(Boolean).length >= 4 && rows[i + 1]) {
        const v = rows[i + 1].map(c => num(cellText(c)));
        const off = rows[i + 1].length - r.length;      // a leading label cell in either row
        els.forEach((e, k) => { if (e && v[k + off] != null) res[e] = v[k + off] });
      }
      if (r.length >= 2) { const e = elOf(labelOf(r[0])), v = num(cellText(r[1])); if (e && v !== null && /x|×|%|^\d/.test(cellText(r[1])) && !(e in res)) res[e] = v }
    });
    if (Object.keys(res).length >= 4) break;
  }
  if (Object.keys(res).length < 4) for (const l of lines) { const m = l.t.match(/^(Physical|Heat|Electric|Cryo|Nature|Æther|Aether|Ether)\s*:?\s*([\d.]+)\s*[x×]?$/i); if (m && !(elOf(m[1]) in res)) res[elOf(m[1])] = +m[2] }
  for (const k in res) { let v = res[k]; if (v > 5) v = v / 100; if (!(v >= 0 && v <= 5)) delete res[k]; else res[k] = Math.round(v * 1000) / 1000 }   // "80%" -> 0.8
  if (Object.keys(res).length) rec.res = Object.fromEntries(ELEMENTS.filter(e => e in res).map(e => [e, res[e]])); else warnings.push('no resistances');

  // distribution: the section under a "Distribution" / "Location(s)" heading, split into locations and drops
  const sec = re => { const a = toks.findIndex(t => t.k === 'h' && re.test(t.text)); if (a < 0) return []; const lvl = toks[a].level; const b = toks.findIndex((t, i) => i > a && t.k === 'h' && t.level <= lvl); return toks.slice(a + 1, b < 0 ? toks.length : b) };
  const dist = sec(/distribution|locations?|where to find/i);
  // a table with "Location(s)" / "Drops" column headers: read the cells under each header
  const items = c => { const ls = findAll(c, x => x.tag === 'a' && !/^\/wiki\/(File|Category):/i.test(x.attrs.href || '')).map(cellText).filter(Boolean); return (ls.length ? ls : cellText(c).split(/\s*[,;•·]\s*/)).map(clean).filter(x => x && !NONE.test(x) && x.length < 60) };
  let colDone = false;
  for (const tb of tables) {
    const rows = rowsOf(tb), h = rows.findIndex(r => r.length > 0 && r.every(c => c.tag === 'th') && r.some(c => /^(location\(s\)|locations?|drops?)$/i.test(cellText(c)))); if (h < 0) continue;   // a header row of <th> only (an infobox row is <th> + <td>)
    const head = rows[h].map(c => cellText(c).toLowerCase()), wi = head.findIndex(x => /^location/.test(x)), di = head.findIndex(x => /^drop/.test(x));
    if (rows.slice(h + 1).every(r => r.length < head.length)) continue;   // a label/value table, handled below
    for (const r of rows.slice(h + 1)) {
      if (wi >= 0 && r[wi]) items(r[wi]).forEach(x => rec.where.includes(x) || rec.where.push(x));
      if (di >= 0 && r[di]) items(r[di]).forEach(x => rec.drops.includes(x) || rec.drops.push(x));
    }
    colDone = true; break;
  }
  if (colDone) { /* read from the column table */ }
  else if (dist.length) {
    let mode = 'where';
    for (const t of dist) {
      if (t.k !== 't') continue;
      const tl = t.t.toLowerCase();
      if (/^(location\(s\)|locations?|area|region)\s*:?$/.test(tl)) { mode = 'where'; continue }
      if (/^drops?\s*:?$/.test(tl)) { mode = 'drops'; continue }
      const m = t.t.match(/^(Location\(s\)|Locations?|Drops?)\s*:?\s+(.+)$/i);
      const [m2, txt] = m ? [/^drop/i.test(m[1]) ? 'drops' : 'where', m[2]] : [mode, t.t];
      const items = (t.links || []).filter(l => l.text && !/^\/wiki\/(File|Category):/i.test(l.href)).map(l => l.text);
      (items.length ? items : txt.split(/\s*[,;•·]\s*/)).map(clean).filter(x => x && !NONE.test(x) && x.length < 60).forEach(x => { const arr = rec[m2 === 'drops' ? 'drops' : 'where']; if (!arr.includes(x)) arr.push(x) });
    }
  } else {
    const w = field('Distribution', 'Location(s)'); if (w && !NONE.test(w)) rec.where = w.split(/\s*[,;]\s*/).filter(Boolean);
  }
  if (!colDone && !dist.length) { const d = field('Drops'); if (!rec.drops.length && d && !NONE.test(d)) rec.drops = d.split(/\s*[,;]\s*/).filter(x => x && !NONE.test(x)) }

  // abilities: each paragraph / list item under an "Abilities" or "Overview" heading (the wiki's own text, CC BY-SA)
  const ab = sec(/^abilities|^skills|^overview|^mechanics/i);
  rec.notes = ab.filter(t => t.k === 't' && !t.tbl && t.t.length > 20).map(t => t.t).slice(0, 8);

  if (!rec.tier) warnings.push('no class / tier');
  return { ...rec, warnings };
}
