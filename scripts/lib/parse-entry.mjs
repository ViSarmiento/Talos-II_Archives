// Weapons, gear and items from endfield.wiki.gg (HTML from api.php?action=parse) -> records. Pure: no network, no files.
// One reader for all three. Pages are read by visible labels and headings, not CSS classes:
//   parseIndex(html, kind)  the list page (Weapons / Gear / Items) -> [{ name, group, sub, icon, page }]
//   parseEntry(html, opts)  one page -> { fields, rarity, desc, flavor, icon, blocks: [table | list | text, in page order] }
import { parseHTML, tokens, findAll, clean, textOf, hasClass } from './wiki-dom.mjs';
import { BASE, fullSize } from './parse-operator.mjs';

// the top-level groups each list page is organised by (a line with one of these names starts a group)
export const KINDS = {
  weapons: { page: 'Weapons', groups: ['Sword', 'Great Sword', 'Polearm', 'Handcannon', 'Arts Unit'] },
  gear: { page: 'Gear', groups: ['Armor', 'Gloves', 'Kits', 'Kit'] },
  items: { page: 'Items', groups: ['Progression Materials', 'Natural Resources', 'Gatherables', 'Rare Materials', 'AIC Products', 'Usable Items', 'Functional Items', 'Personal Device', 'Operator Gifts', 'Display Items', 'Package Items', 'Mission Items', 'Crates'] }
};
const QUALITY = { white: 1, gray: 1, grey: 1, green: 2, blue: 3, purple: 4, gold: 5, yellow: 5, orange: 6, red: 6 };
const SKIP_HEAD = /^(navigation|in other languages|other languages|references|gallery|see also|contents|change ?log|history)$/i;
const BLK = new Set(['div', 'p', 'li', 'ul', 'ol', 'tr', 'td', 'th', 'dd', 'dt', 'table', 'h2', 'h3', 'h4']);
const cellText = n => clean((function t(x) {
  if (x.text !== undefined) return x.text;
  if (x.tag === 'br') return ' ';
  if (x.attrs && /mw-editsection|reference/.test(x.attrs.class || '')) return '';
  const inner = (x.children || []).map(t).join('');
  return BLK.has(x.tag) ? ` ${inner} ` : inner;
})(n));
const cellsOf = r => (r.children || []).filter(c => c.tag === 'td' || c.tag === 'th');
const rowsOf = t => findAll(t, r => r.tag === 'tr' && closest(r, 'table') === t).map(cellsOf);
const closest = (n, tag) => { let p = n.parent; while (p && p.tag !== tag) p = p.parent; return p };
const iconName = c => findAll(c, x => x.tag === 'img').map(i => i.attrs.alt || i.attrs.title || '').map(x => x.replace(/\.(png|svg|webp|gif)$/i, '').replace(/_/g, ' ')).find(Boolean) || '';
const labelOf = c => cellText(c) || iconName(c);
const nk = s => clean(s).toLowerCase().replace(/[^a-z0-9æ]/g, '');
const isWikiLink = h => /^\/wiki\//.test(h || '') && !/^\/wiki\/(File|Category|Special|Template|User|Help):/i.test(h);
const nav = n => { for (let p = n; p; p = p.parent) if (p.attrs && (hasClass(p, 'navbox') || hasClass(p, 'navigation-not-searchable') || /navbox/i.test(p.attrs.class || ''))) return true; return false };
export const slugOf = n => String(n).toLowerCase().replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- list page ----------
// Walks the page in order. A line (or heading) equal to one of the kind's group names starts that group; any other short
// text line or heading inside a group is a subgroup ("Ore", "Plant"). Every image linked to a wiki article is one entry,
// named by the link's title. Entries before the first group (summary tables, crafting tables) are ignored.
export function parseIndex(html, kind, { group: forced = '' } = {}) {
  const K = KINDS[kind], root = parseHTML(html), groups = new Map(K.groups.map(g => [nk(g), g]));
  // a link to a category page ("Item/Gatherables", "Gatherables") is a group, never an entry: its base name is a group name
  const groupOf = title => groups.get(nk(String(title).split('/').pop().replace(/\s*\(.*?\)\s*$/, '')));
  const wrap = new Map();   // img src -> the article link around it
  for (const img of findAll(root, x => x.tag === 'img')) {
    let a = img.parent; while (a && a.tag !== 'a') a = a.parent;
    if (a && isWikiLink(a.attrs.href)) wrap.set(img.attrs.src || '', { title: a.attrs.title || '', href: a.attrs.href });
  }
  const out = [], seen = new Set(), subpages = new Map(); let group = forced, sub = '';
  const titleOf = l => clean(l.title || decodeURIComponent(l.href.replace(/^\/wiki\//, '').replace(/#.*$/, '')).replace(/_/g, ' '));
  const add = (l, src) => {
    const name = titleOf(l), g = groupOf(name);
    if (g) { if (!forced) { subpages.set(g, BASE + l.href.replace(/#.*$/, '')); group = g === 'Kit' ? 'Kits' : g; sub = '' } return }
    if (!name || name.includes('/') || seen.has(nk(name))) return;
    seen.add(nk(name));
    out.push({ name, group, sub, icon: src ? fullSize(src) : '', page: BASE + l.href.replace(/#.*$/, '') });
  };
  for (const t of tokens(root)) {
    const text = t.k === 'h' ? t.text : t.k === 't' ? t.t : '';
    const g = groupOf(text);
    if (g) { if (!forced) { group = g === 'Kit' ? 'Kits' : g; sub = '' } else sub = ''; const l = (t.links || []).find(x => isWikiLink(x.href) && groupOf(titleOf(x))); if (l && !forced) subpages.set(g, BASE + l.href.replace(/#.*$/, '')); continue }
    if (t.k === 'h' && SKIP_HEAD.test(t.text)) { if (!forced) group = ''; continue }
    if (!group) continue;
    const linkedImgs = (t.imgs || []).map(i => ({ i, l: wrap.get(i.src) })).filter(x => x.l);
    const artLinks = (t.links || []).filter(l => isWikiLink(l.href));
    if (linkedImgs.length) { for (const { i, l } of linkedImgs) add(l, i.src); continue }
    // an icon that is not itself a link, next to a linked name ("[icon] Fillet" in a bulleted list): the links are the entries
    if ((t.imgs || []).length && artLinks.length) { artLinks.forEach((l, k) => add(l, (t.imgs[k] || t.imgs[0]).src)); continue }
    // a short label with no entry links is a subgroup heading ("Ore", "Animal Parts", "Tier 1")
    if (text && text.length <= 32 && !artLinks.length && !/^\d/.test(text)) sub = clean(text.replace(/:$/, ''));
  }
  return forced ? out : Object.assign(out, { subpages: [...subpages].map(([group, page]) => ({ group, page })) });
}

// ---------- one page ----------
export function parseEntry(html, { name = '' } = {}) {
  const root = parseHTML(html), warnings = [];
  // 1. label/value facts: infobox rows (<th> + <td>), portable-infobox items, <dt>/<dd>
  const fields = {};
  const put = (k, v) => { k = clean(k).replace(/:$/, ''); v = clean(v); if (k && v && k.length < 40 && !(k in fields)) fields[k] = v };
  for (const n of findAll(root, x => hasClass(x, 'pi-item') || hasClass(x, 'pi-data'))) {
    const l = findAll(n, x => hasClass(x, 'pi-data-label'))[0], v = findAll(n, x => hasClass(x, 'pi-data-value'))[0];
    if (l && v) put(cellText(l), cellText(v));
  }
  const infoTables = new Set();
  for (const tb of findAll(root, x => x.tag === 'table')) {
    if (nav(tb)) continue;
    const rows = rowsOf(tb); if (!rows.length) continue;
    const kv = rows.filter(r => r.length === 2 && r[0].tag === 'th' && r[1].tag === 'td');
    if (hasClass(tb, 'infobox') || /infobox/i.test(tb.attrs.class || '') || (kv.length >= 2 && kv.length >= rows.length - 2)) {
      infoTables.add(tb); kv.forEach(r => put(labelOf(r[0]), cellText(r[1])));
    }
  }
  for (const dt of findAll(root, x => x.tag === 'dt')) { const dd = dt.parent.children[dt.parent.children.indexOf(dt) + 1]; if (dd && dd.tag === 'dd') put(cellText(dt), cellText(dd)) }
  // a "Label Value" line for the facts every kind has, when the infobox is plain text
  const lines = tokens(root).filter(t => t.k === 't');
  for (const lab of ['Type', 'Rarity', 'Quality', 'Source', 'Region', 'Level', 'Artifice', 'Internal name', 'Set', 'Category'])
    if (!(lab in fields)) { const i = lines.findIndex(l => nk(l.t) === nk(lab)); if (i >= 0 && lines[i + 1] && lines[i + 1].t.length < 80) put(lab, lines[i + 1].t) }
  // drop the language list and other noise
  for (const k of Object.keys(fields)) if (/^(simplified|traditional) chinese|^(spanish|japanese|korean|russian|english|french|german)$|^in other languages$/i.test(k)) delete fields[k];

  // 2. rarity: "6★" / "Rarity 4" / Quality colour
  const r = fields.Rarity || fields.Stars || '';
  let rarity = +(String(r).match(/\d/) || [0])[0] || (String(r).match(/★/g) || []).length || 0;
  if (!rarity && fields.Quality) rarity = QUALITY[nk(fields.Quality)] || 0;
  if (!rarity) { const m = html.match(/\b([1-6])[- ]?(?:★|star)/i); if (m) rarity = +m[1] }

  // 3. the main image: the one named after the page, else the first infobox image
  const imgs = findAll(root, x => x.tag === 'img' && !nav(x)).map(i => ({ src: i.attrs.src || '', alt: i.attrs.alt || '' }));
  const want = nk(name);
  const pick = imgs.find(i => nk(decodeURIComponent(fullSize(i.src).split('/').pop()).replace(/(_icon)?\.\w+$/i, '')) === want)
    || imgs.find(i => nk(decodeURIComponent(i.src)).includes(want) && !/rarity|star|rank/i.test(i.src))
    || imgs.find(i => [...infoTables].some(() => true) && !/star|rarity|rank|icon_?small/i.test(i.src));
  const icon = pick ? fullSize(pick.src) : '';

  // 4. blocks in page order: tables (with their heading), lists and paragraphs; the infobox, navboxes and the language list are skipped
  const blocks = []; let head = '', sub = '', skip = false;
  const title = () => sub && head ? `${head} · ${sub}` : sub || head;
  const visit = n => {
    if (n.text !== undefined || !n.tag) return;
    if (nav(n) || hasClass(n, 'portable-infobox') || hasClass(n, 'mw-editsection') || hasClass(n, 'toc') || n.attrs.id === 'toc' || hasClass(n, 'reference') || hasClass(n, 'references')) return;
    if (/^h[2-4]$/.test(n.tag)) {
      const t = clean(textOf(n)).replace(/\[edit\]$/i, '');
      if (n.tag === 'h2') { head = t; sub = ''; skip = SKIP_HEAD.test(t) } else if (!skip) sub = t;
      return;
    }
    if (skip) return;
    if (n.tag === 'table') {
      if (infoTables.has(n) || /simplified chinese/i.test(cellText(n))) return;
      const rows = rowsOf(n).filter(r => r.length); if (rows.length < 2) { if (rows.length === 1 && rows[0].length === 1) blocks.push({ type: 'text', title: title(), text: [cellText(rows[0][0])] }); return }
      const headRow = rows[0].every(c => c.tag === 'th') ? rows[0] : null;
      const body = (headRow ? rows.slice(1) : rows).map(rw => rw.map(c => cellText(c) || iconName(c)));
      // a one-column table with a header ("Set Name", "Hot Work Set Items") reads better as a list
      if (headRow && headRow.length === 1 && body.every(b => b.length === 1)) {
        const links = findAll(n, x => x.tag === 'a' && isWikiLink(x.attrs.href)).map(a => clean(a.attrs.title || textOf(a))).filter(Boolean);
        blocks.push({ type: links.length >= body.length && links.length > 2 ? 'list' : 'text', title: labelOf(headRow[0]) || title(), ...(links.length >= body.length && links.length > 2 ? { items: [...new Set(links)] } : { text: body.map(b => b[0]).filter(Boolean) }) });
        return;
      }
      blocks.push({ type: 'table', title: title(), head: headRow ? headRow.map(labelOf) : null, rows: body });
      return;
    }
    if ((n.tag === 'ul' || n.tag === 'ol') && !closest(n, 'table')) {
      const items = (n.children || []).filter(c => c.tag === 'li').map(cellText).filter(Boolean);
      if (items.length) { const last = blocks[blocks.length - 1]; if (last && last.type === 'list' && last.title === title()) last.items.push(...items); else blocks.push({ type: 'list', title: title(), items }) }
      return;
    }
    if (n.tag === 'p' && !closest(n, 'table')) {
      const t = cellText(n); if (!t || t.length < 3) return;
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'text' && last.title === title()) last.text.push(t); else blocks.push({ type: 'text', title: title(), text: [t] });
      return;
    }
    for (const c of n.children || []) visit(c);
  };
  visit(root);

  // 5. description: the "Item description" text, else the first paragraph under a Description heading, else the lead paragraph
  let desc = '', flavor = [];
  const di = lines.findIndex(l => /^item description:?$/i.test(l.t));
  if (di >= 0) { desc = lines[di + 1]?.t || ''; flavor = lines.slice(di + 2, di + 4).map(l => l.t).filter(t => t.length > 15 && !/^[A-Z][a-z]+:$/.test(t)) }
  const dblock = blocks.find(b => b.type === 'text' && /description/i.test(b.title));
  if (!desc && dblock) { desc = dblock.text[0]; flavor = dblock.text.slice(1, 3) }
  const isLead = t => /\bin Arknights: Endfield\b/i.test(t);   // "X is a 6★ Sword in Arknights: Endfield." says nothing the facts do not
  if (!desc) { const lead = blocks.find(b => b.type === 'text' && !b.title); if (lead) desc = lead.text.find(t => t.length > 25 && !isLead(t)) || '' }
  // the lead sentence ("X is a 6★ Sword in Arknights: Endfield.") says nothing the facts do not; drop it from the blocks
  // untitled text: drop the lead sentence and anything already shown as the description or flavour
  const shown = new Set([desc, ...flavor].filter(Boolean));
  for (const b of blocks) if (b.type === 'text' && !b.title) b.text = b.text.filter(t => !isLead(t) && !shown.has(t) && !/^item description:?$/i.test(t));
  const out = blocks.filter(b => b !== dblock && !(b.type === 'text' && !b.text.length));

  if (!Object.keys(fields).length) warnings.push('no infobox facts');
  if (!out.some(b => b.type === 'table')) warnings.push('no tables');
  return { fields, rarity, desc, flavor, icon, blocks: out, warnings };
}
