// node scripts/catalogtest.mjs  -- tests the weapons / gear / items reader against scripts/fixtures (no network).
// The fixtures are an assumed shape of the wiki pages; after a real sync, copy the cached pages over them and adjust.
import assert from 'node:assert'; import { readFileSync } from 'node:fs';
import { parseIndex, parseEntry, slugOf } from './lib/parse-entry.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name) };
const fx = f => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');

const W = parseIndex(fx('weapons-index.html'), 'weapons');
t('weapon list: groups from the navbox row headers, names from links, icons full size', () => {
  assert.deepEqual(W.map(e => [e.name, e.group]), [['Forgeborn Scathe', 'Sword'], ['Tarr 11', 'Sword'], ["Pathfinder's Beacon", 'Arts Unit']]);
  assert.equal(W[0].icon, 'https://endfield.wiki.gg/images/Forgeborn_Scathe_icon.png');
});
const I = parseIndex(fx('items-index.html'), 'items');
t('item list: category, then subgroup headings or lines', () => {
  assert.deepEqual(I.map(e => [e.name, e.group, e.sub]), [['Originium Ore', 'Natural Resources', 'Ore'], ['Cabbage (A)', 'Natural Resources', 'Plant'], ['Fillet', 'Gatherables', 'Enemy Drop']]);
});
t('item list: a category link ("Item/Gatherables") is a group and a subpage, never an entry', () => {
  assert(!I.some(e => e.name.includes('/'))); assert.deepEqual(I.subpages.map(x => x.group), ['Natural Resources', 'Gatherables']);
  assert.equal(I.subpages[1].page, 'https://endfield.wiki.gg/wiki/Item/Gatherables');
});
const G = parseIndex(fx('items-gatherables.html'), 'items', { group: 'Gatherables' });
t('category page: bulleted icon + linked name, subgroups from headings, tier table extras', () => {
  assert.deepEqual(G.map(e => [e.name, e.group, e.sub]), [['Fillet', 'Gatherables', 'Animal Parts'], ['Slug Meat', 'Gatherables', 'Animal Parts'], ['Glowbug', 'Gatherables', 'Bugs'], ['Ink Droplet', 'Gatherables', 'Tier 1']]);
  assert.equal(G[0].icon, 'https://endfield.wiki.gg/images/Fillet.png');
});
const w = parseEntry(fx('weapon-forgeborn-scathe.html'), { name: 'Forgeborn Scathe' });
t('weapon page: facts, rarity, icon; languages dropped', () => {
  assert.equal(w.fields.Type, 'Sword'); assert.equal(w.fields.Source, 'Acquisition Center: Arsenal Exchange'); assert.equal(w.fields['Internal name'], 'wpn_sword_0006');
  assert.equal(w.rarity, 6); assert.equal(w.icon, 'https://endfield.wiki.gg/images/Forgeborn_Scathe_icon.png'); assert(!('Japanese' in w.fields));
});
t('weapon page: description and flavour, not repeated as text blocks', () => {
  assert(/^A weapon equipped/.test(w.desc)); assert.deepEqual(w.flavor, ['Forged in the fires of a fallen star.']);
  assert(!w.blocks.some(b => b.type === 'text' && b.text.some(x => x === w.desc || /in Arknights: Endfield/.test(x))));
});
t('weapon page: tables with their headings, in order; navbox skipped', () => {
  const tb = w.blocks.filter(b => b.type === 'table');
  assert.deepEqual(tb.map(b => b.title), ['Stats · Attributes', 'Stats · Tuning', 'Skills']);
  assert.deepEqual(tb[0].head, ['', 'Level 1', 'Level 20', 'Level 40', 'Level 60', 'Level 80', 'Level 90']); assert.deepEqual(tb[0].rows[0], ['Base ATK', '52', '149', '252', '355', '458', '510']);
  assert.equal(tb[1].head, null); assert.equal(tb[2].rows.length, 3); assert(!w.blocks.some(b => /Navigation/.test(b.title)));
});
const g = parseEntry(fx('gear-hot-work-exoskeleton.html'), { name: 'Hot Work Exoskeleton' });
t('gear page: quality gives the rarity; artifice headers read from icons', () => {
  assert.equal(g.rarity, 5); assert.equal(g.fields.Level, '70'); assert(!/in Arknights: Endfield/.test(g.desc)); assert.equal(g.icon, 'https://endfield.wiki.gg/images/Hot_Work_Exoskeleton.png');
  const a = g.blocks.find(b => b.type === 'table'); assert.deepEqual(a.head, ['', 'Artifice 0', 'Artifice 1', 'Artifice 2', 'Artifice 3']); assert.equal(a.title, 'Stats · Attributes');
});
t('gear page: one-column tables become a set effect text and a set item list', () => {
  const set = g.blocks.find(b => b.title === 'Set Name'); assert.equal(set.type, 'text'); assert.deepEqual(set.text, ['Hot Work', "3-piece: Wearer's Arts Intensity +30."]);
  const items = g.blocks.find(b => b.title === 'Hot Work Set Items'); assert.equal(items.type, 'list'); assert.deepEqual(items.items, ['Hot Work Exo-Rig', 'Hot Work Gauntlets', 'Hot Work Pyrometer']);
});
t('slugs', () => assert.equal(slugOf("Pathfinder's Beacon"), 'pathfinder-s-beacon'));
console.log(`\n${n} catalog reader tests passed`);
