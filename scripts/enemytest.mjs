// node scripts/enemytest.mjs  -- tests the enemy parser against scripts/fixtures/enemy-ruan-yi.html and enemies-list.html (no network).
// Both fixtures are an assumed shape of the wiki pages; after a real `npm run enemies`, copy the cached pages over them and adjust.
import assert from 'node:assert'; import { readFileSync } from 'node:fs';
import { parseEnemy, parseEnemyList, slugOf, greekName } from './lib/parse-enemy.mjs';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name) };
const fx = f => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
const e = parseEnemy(fx('enemy-ruan-yi.html'), { name: 'Ruan Yi' });

t('infobox: class, type, position, internal name, sprite', () => {
  assert.equal(e.tier, 'Boss'); assert.equal(e.faction, 'Cangzei Pirates'); assert.equal(e.position, 'Ground'); assert.equal(e.id, 'eny_0081_ruanyi');
  assert.equal(e.sprite, 'https://endfield.wiki.gg/images/Ruan_Yi_sprite.png');
});
t('description', () => assert.equal(e.desc, 'Ruan Yi had kept his anger in check for years.'));
t('attributes by level', () => {
  assert.deepEqual(e.stats.levels, [1, 20, 40, 60, 80, 90]);
  assert.deepEqual(e.stats.HP, [3323, 23845, 150884, 594009, 1428856, 2201192]); assert.equal(e.stats.ATK[5], 4130); assert.equal(e.stats.DEF[0], 100);
});
t('stagger and combat', () => {
  assert.deepEqual(e.stagger, { hp: 300, recovery: 15, finisherAtk: 1.75, finisherSp: 100 }); assert.equal(e.range, 12); assert.equal(e.weight, 2);
});
t('resistances (Ether read as Æther)', () => assert.deepEqual(e.res, { Physical: 1, Heat: 1, Electric: 0.8, Cryo: 1, Nature: 0.8, 'Æther': 1 }));
t('distribution and drops', () => { assert.deepEqual(e.where, ['Qingbo Stockade']); assert.deepEqual(e.drops, []) });
t('abilities', () => { assert.equal(e.notes.length, 2); assert(/Xiranite/.test(e.notes[0])) });
t('no warnings on a complete page', () => assert.deepEqual(e.warnings, []));

const L = parseEnemyList(fx('enemies-list.html'));
t('list: factions, tiers from headings and bold lines, names from links', () => {
  assert.deepEqual(L.enemies.map(x => [x.name, x.faction, x.tier]), [['Bonekrusher Raider', 'Landbreakers', 'Common'], ['Nefarith, "Bonekrusher"', 'Landbreakers', 'Boss'], ['Ram α', 'Aggeloi', 'Common'], ['Falsewings α', 'Aggeloi', 'Common'], ['Si', 'Aggeloi', 'Boss']]);
  assert.equal(L.factions.Landbreakers, 'Landbreakers are raider clans that roam the wildlands of Talos-II.');
  assert.equal(L.enemies[2].sprite, 'Ram_α_sprite.png'); assert(!('See also' in L.factions));
});
t('Greek-letter suffixes', () => {
  assert.equal(greekName('Falsewings Alpha'), 'Falsewings α'); assert.equal(greekName('Tidewalker Delta'), 'Tidewalker δ'); assert.equal(greekName('Acid Originium Slug alpha'), 'Acid Originium Slug α');
  assert.equal(greekName('Alpha Strike Unit'), 'Alpha Strike Unit'); assert.equal(slugOf('Tidewalker δ'), slugOf('Tidewalker Delta'));
});
t('slugs', () => { assert.equal(slugOf('Ram α'), 'ram-alpha'); assert.equal(slugOf('Nefarith, "Conqueror"'), 'nefarith-conqueror'); assert.equal(slugOf('Æthillu'), 'aethillu') });
t('list: a sprite link with no title is named from its page, not its file ("Falsewings α", not "Falsewings Alpha")', () => {
  assert.equal(L.enemies[3].page, 'https://endfield.wiki.gg/wiki/Falsewings_%CE%B1'); assert.equal(L.enemies[4].page, 'https://endfield.wiki.gg/wiki/Si/Enemy');
});

const r = parseEnemy(fx('enemy-ram.html'), { name: 'Ram' });
t('layout 2: description in a header-over-value table', () => assert(/^The "Krios"/.test(r.desc)));
t('layout 2: stagger, range and weight as labels over values', () => {
  assert.deepEqual(r.stagger, { hp: 60, recovery: 5, finisherAtk: 1, finisherSp: 20 }); assert.equal(r.range, 2.1); assert.equal(r.weight, 0.5);
});
t('label keys ignore spacing and punctuation ("Finisher ATK  Mult.")', () => {
  const x = parseEnemy('<table><tr><th>Finisher ATK  Mult.</th><th>Stagger HP</th></tr><tr><td>1.5x</td><td>320</td></tr></table><table><tr><th>Physical</th><th>Heat</th><th>Electric</th><th>Cryo</th></tr><tr><td>80%</td><td>100%</td><td>120%</td><td>1x</td></tr></table>', { name: 'X' });
  assert.equal(x.stagger.finisherAtk, 1.5); assert.equal(x.stagger.hp, 320); assert.deepEqual(x.res, { Physical: 0.8, Heat: 1, Electric: 1.2, Cryo: 1 });
});
t('layout 2: resistance headers as icons only', () => assert.deepEqual(r.res, { Physical: 0.8, Heat: 0.8, Electric: 1, Cryo: 1, Nature: 1, 'Æther': 1 }));
t('layout 2: infobox, stats, locations', () => {
  assert.equal(r.tier, 'Common'); assert.equal(r.faction, 'Aggeloi'); assert.equal(r.position, 'Ground'); assert.equal(r.id, 'eny_0021_agmelee');
  assert.deepEqual(r.stats.HP, [138, 994, 6287, 24750, 59536, 91716]); assert.deepEqual(r.where, ['Aburrey Quarry', 'Origin Lodespring']); assert.deepEqual(r.drops, []);
});
console.log(`\n${n} enemy parser tests passed`);
