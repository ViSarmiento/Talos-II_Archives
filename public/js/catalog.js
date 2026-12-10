// ---- Weapons / Gear / Items: one database page per kind (data: /data/<kind>.json, filled by `npm run weapons|gear|items`) ----
// catalogPage({ kind, file, noun }) builds the filters, the grouped card grid and the file dialog. Cards and dialog reuse the enemy
// page's styles (enemies.css); catalog.css adds the rest. Any wiki table that goes by level, rank or artifice gets the same slider
// as the operator skills and enemy levels, updated in place.
const RAR_COL = { 6: '#ff8a2e', 5: '#ffd21f', 4: '#c58bff', 3: '#6fc3e8', 2: '#8fd16a', 1: '#8d909a', 0: '#5c5f68' };
const cNum = v => Number(v).toLocaleString('en-US');
const cName = n => esc(n).replace(/[α-ω]/g, '<span class="gk">$&</span>');   // α / δ stay small in capitalised names
const cInitials = n => String(n).replace(/[^A-Za-z0-9Æ ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
// weapons show rarity as the operator page's star icons (stars() in core.js: the wiki's Star.svg, else the stand-in glyph);
// gear and items show no stars, only the rarity colour (card edge, filters by colour name)
const RAR_NAME = { 6: 'Orange', 5: 'Gold', 4: 'Purple', 3: 'Blue', 2: 'Green', 1: 'Gray' };

function catalogPage({ kind, file, noun }) {
  let DATA = null, all = [];
  const starred = kind === 'weapons';
  const f = { g: '', r: 0 };
  const big = kind === 'items';   // hundreds of items: smaller cards
  const icon = e => e.icon || e.iconUrl || '';
  const errJs = `if(this.dataset.w&&this.src!==this.dataset.w){this.src=this.dataset.w;this.removeAttribute('data-w')}else this.remove()`;
  const pic = (e, eager) => `<div class="en-pic ct-pic"><span class="en-ini" aria-hidden="true">${esc(cInitials(e.name))}</span>${icon(e) ? `<img src="${esc(icon(e))}"${e.icon && e.iconUrl ? ` data-w="${esc(e.iconUrl)}"` : ''} alt="" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" draggable="false" onload="this.parentNode.classList.add('ok')" onerror="${errJs}">` : ''}</div>`;
  const card = (e, i) => `<button type="button" class="en-c ct-c" data-e="${esc(e.slug)}" style="--en-t:${RAR_COL[e.rarity] || RAR_COL[0]}" aria-label="${esc(e.name)}${e.rarity ? starred ? `, ${e.rarity} star` : `, ${RAR_NAME[e.rarity] || ''} rarity` : ''}">
      ${pic(e, i < 24)}${starred && e.rarity ? `<span class="ct-rs" style="color:${RAR_COL[e.rarity]}">${stars(e.rarity)}</span>` : ''}<span class="en-nm">${cName(e.name)}</span></button>`;

  function draw() {
    const q = key($('#s').value);
    const list = all.filter(e => (!f.g || e.group === f.g) && (!f.r || e.rarity === f.r) && (key(e.name).includes(q) || (e.sub && key(e.sub).includes(q))));
    const rars = [...new Set(all.map(e => e.rarity).filter(Boolean))].sort((a, b) => b - a);
    const chip = (attr, val, label, on, c) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${esc(val)}"${c ? ` style="--c:${c}"` : ''}>${label}</button>`;
    $('#fl').innerHTML = `<div class="chips">${DATA.groups.map(g => chip('fg', g, esc(g), f.g === g)).join('')}</div>${rars.length ? `<span class="sep"></span>
      <div class="chips">${rars.map(r => chip('fr', r, starred ? `${r}<span class="st">${stars(1)}</span>` : esc(RAR_NAME[r] || 'Rarity ' + r), f.r === r, RAR_COL[r])).join('')}</div>` : ''}`;
    let i = 0;
    const grid = arr => `<div class="en-grid${big ? ' ct-small' : ''}">${arr.map(e => card(e, i++)).join('')}</div>`;
    const html = DATA.groups.map(g => {
      const inG = list.filter(e => e.group === g); if (!inG.length) return '';
      const subs = [...new Set(inG.map(e => e.sub || ''))];
      const body = subs.length > 1 || subs[0] ? subs.map(sb => { const a = inG.filter(e => (e.sub || '') === sb); return `${sb ? `<div class="ct-sub">${esc(sb)} <span>${a.length}</span></div>` : ''}${grid(a)}` }).join('') : grid(inG);
      return `<section class="en-grp"><div class="en-sec" role="heading" aria-level="3"><i class="en-haz" aria-hidden="true"></i>${esc(g.toUpperCase())}<span>${inG.length}</span></div>${body}</section>`;
    }).join('');
    $('#list').innerHTML = html || (all.length ? `<p class="dim">No ${noun} match those filters.</p>` : `<p class="dim">No ${noun} synced yet. Run <code>npm run ${kind}</code> to pull them from the wiki.</p>`);
    $('#cnt').textContent = all.length ? `${list.length} of ${all.length} ${noun} shown.` : '';
  }

  // ---- tables: a level / rank / artifice table gets a slider ----
  const lvNum = s => { const m = String(s).match(/^(?:level|lv\.?|rank|artifice|tier|stage|phase|elite|potential)?\s*(\d+)$/i); return m ? +m[1] : null };
  function tableMode(b) {
    if (!b.head) return null;
    const cols = b.head.map((h, i) => i && lvNum(h) !== null ? i : -1).filter(i => i > 0);
    if (cols.length >= 3) return { by: 'col', idx: cols, labels: cols.map(i => b.head[i]) };
    if (/^(rank|level|lv\.?|tier|stage|potential)$/i.test(b.head[0] || '')) {
      const rows = b.rows.map((r, i) => lvNum(r[0]) !== null ? i : -1).filter(i => i >= 0);
      if (rows.length >= 3) return { by: 'row', idx: rows, labels: rows.map(i => `${b.head[0]} ${b.rows[i][0]}`) };
    }
    return null;
  }
  const short = s => String(s).replace(/^(level|lv\.?)\s*/i, 'LV ').toUpperCase();
  function nowHtml(b, m, k) {
    if (m.by === 'col') return b.rows.map(r => `<div><span>${esc(r[0] || '')}</span><b>${esc(r[m.idx[k]] ?? '–')}</b></div>`).join('');
    const r = b.rows[m.idx[k]];
    return b.head.slice(1).map((h, i) => `<div${String(r[i + 1] || '').length > 24 ? ' class="wide"' : ''}><span>${esc(h || '')}</span><b>${esc(r[i + 1] ?? '–')}</b></div>`).join('');
  }
  function tableHtml(b, bi) {
    const m = tableMode(b), k = m ? m.idx.length - 1 : -1;
    const cur = (i, j) => m && ((m.by === 'col' && j === m.idx[k]) || (m.by === 'row' && i === m.idx[k]));
    const head = b.head ? `<thead><tr>${b.head.map((h, j) => { const c = m && m.by === 'col' ? m.idx.indexOf(j) : -1;
      return `<th scope="col"${c >= 0 ? ` data-c="${c}"` : ''}${cur(-1, j) ? ' class="cur"' : ''}>${c >= 0 ? `<button type="button" class="tm-lj" data-bj="${bi}" data-k="${c}">${esc(short(h))}</button>` : esc(h)}</th>` }).join('')}</tr></thead>` : '';
    const body = `<tbody>${b.rows.map((r, i) => { const rk = m && m.by === 'row' ? m.idx.indexOf(i) : -1;
      return `<tr${rk >= 0 ? ` data-r="${rk}"` : ''}>${r.map((c, j) => { const tag = j === 0 && (b.head || r.length > 1) ? 'th' : 'td', cc = m && m.by === 'col' ? m.idx.indexOf(j) : -1;
        return `<${tag}${cc >= 0 ? ` data-c="${cc}"` : ''}${cur(i, j) ? ' class="cur"' : ''}${tag === 'th' ? ' scope="row"' : ''}>${rk >= 0 && j === 0 ? `<button type="button" class="tm-lj" data-bj="${bi}" data-k="${rk}">${esc(c)}</button>` : esc(c)}</${tag}>` }).join('')}</tr>` }).join('')}</tbody>`;
    const ctl = m ? `<div class="tm-lvl" style="--p:100%"><span class="cap">${esc((m.by === 'col' ? (lvNum(b.head[m.idx[0]]) !== null && /artifice/i.test(b.head[m.idx[0]]) ? 'ARTIFICE' : 'LEVEL') : b.head[0]).toUpperCase())}</span><output>${esc(short(m.labels[k]))}</output>
      <input type="range" class="tm-rng" min="0" max="${m.idx.length - 1}" step="1" value="${k}" data-br="${bi}" aria-label="${esc(b.title || 'Level')}"><span class="mn">${esc(short(m.labels[0]))}</span><span class="mx">${esc(short(m.labels[k]))}</span></div>
      <div class="en-now ct-now">${nowHtml(b, m, k)}</div>` : '';
    return `<div class="ct-blk" data-b="${bi}">${ctl}<div class="tm-gw"><table class="tm-gt ct-gt${m ? '' : ' flat'}">${head}${body}</table></div></div>`;
  }
  let curEntry = null;
  function setStep(bi, k, fromSlider) {
    const b = curEntry.blocks[bi], m = tableMode(b); if (!m) return;
    k = Math.max(0, Math.min(m.idx.length - 1, Math.round(+k)));
    const box = dlg.querySelector(`[data-b="${bi}"]`), w = box.querySelector('.tm-lvl'), r = box.querySelector('[data-br]');
    w.style.setProperty('--p', (m.idx.length > 1 ? k / (m.idx.length - 1) * 100 : 100) + '%');
    w.querySelector('output').textContent = short(m.labels[k]);
    if (!fromSlider) r.value = k;
    box.querySelector('.ct-now').innerHTML = nowHtml(b, m, k);
    box.querySelectorAll(m.by === 'col' ? '[data-c]' : 'tr[data-r] > *').forEach(c => c.classList.toggle('cur', m.by === 'col' ? +c.dataset.c === k : +c.parentNode.dataset.r === k));
  }

  // ---- file dialog ----
  const dlg = $('#dlg');
  const HIDE = /^(internal name|name|image|icon|rarity|quality)$/i;
  function open(slug, push = true) {
    const idx = all.findIndex(e => e.slug === slug), e = all[idx]; if (!e) return;
    curEntry = e;
    const facts = Object.entries(e.fields || {}).filter(([k]) => !HIDE.test(k));
    const q = e.fields?.Quality, col = RAR_COL[e.rarity] || RAR_COL[0];
    dlg.style.setProperty('--en-t', col);
    dlg.innerHTML = `<div class="en-fr"><div class="en-in">
      <div class="en-hd"><i class="en-haz" aria-hidden="true"></i><span class="en-k">${esc(noun.toUpperCase().replace(/S$/, ''))} FILE <em>// ${esc((e.group || '').toUpperCase())}${e.sub ? ' · ' + esc(e.sub.toUpperCase()) : ''}</em></span><span class="en-code" aria-hidden="true"></span>${starred && e.rarity ? `<span class="en-tg ct-tg">${stars(e.rarity)}</span>` : ''}<button type="button" class="en-x" data-x aria-label="Close">✕</button></div>
      <div class="en-body">
        <div class="en-side">${pic(e, true)}${e.fields?.['Internal name'] ? `<p class="en-id">${esc(e.fields['Internal name'])}</p>` : ''}</div>
        <div class="en-main">
          <h3 id="dlg-t">${cName(e.name)}</h3>
          ${q || (!starred && e.rarity) ? `<p class="en-tags"><span style="color:${col};border-color:${col}">${esc((q || RAR_NAME[e.rarity] || '').toUpperCase())}</span></p>` : ''}
          ${e.desc ? `<p class="en-q">${esc(e.desc)}</p>` : ''}${(e.flavor || []).map(t => `<p class="ct-fl">${esc(t)}</p>`).join('')}
          ${facts.length ? `<dl class="en-kv ct-kv">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
          ${(e.blocks || []).map((b, bi) => `${b.title ? `<div class="en-lbl">${esc(b.title.toUpperCase())}</div>` : ''}${b.type === 'table' ? tableHtml(b, bi) : b.type === 'list' ? `<ul class="en-nt ct-ul">${b.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<div class="ct-tx">${b.text.map(x => `<p>${esc(x)}</p>`).join('')}</div>`}`).join('')}
          ${!facts.length && !(e.blocks || []).length ? `<p class="en-na">This entry has not been synced yet. Run <code>npm run ${kind}</code>, or open its page on the wiki.</p>` : ''}
          <p class="en-src">SOURCE // <a href="${esc(e.wiki)}" target="_blank" rel="noopener noreferrer">Endfield Talos Wiki</a></p>
        </div>
      </div>
      <div class="en-ft"><button type="button" data-n="-1">‹ PREV</button><span>${String(idx + 1).padStart(2, '0')} / ${all.length}</span><button type="button" data-n="1">NEXT ›</button></div>
    </div></div>`;
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.en-body').scrollTop = 0;
    if (push && location.hash !== '#' + slug) history.replaceState(null, '', '#' + slug);
  }
  dlg.addEventListener('close', () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search) });
  dlg.addEventListener('click', ev => {
    if (ev.target === dlg || ev.target.closest('[data-x]')) return dlg.close();
    const j = ev.target.closest('[data-bj]'); if (j) return setStep(+j.dataset.bj, j.dataset.k);
    const n = ev.target.closest('[data-n]'); if (!n) return;
    const i = all.findIndex(x => '#' + x.slug === location.hash); open(all[(i + +n.dataset.n + all.length) % all.length].slug);
  });
  dlg.addEventListener('input', ev => { const r = ev.target.closest('[data-br]'); if (r) setStep(+r.dataset.br, r.value, true) });
  dlg.addEventListener('keydown', ev => { if (ev.target.matches('input')) return; if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') dlg.querySelector(`[data-n="${ev.key === 'ArrowLeft' ? -1 : 1}"]`)?.click() });

  document.addEventListener('click', ev => {
    const c = ev.target.closest('.ct-c'); if (c) return open(c.dataset.e);
    const g = ev.target.closest('[data-fg]'), r = ev.target.closest('[data-fr]');
    if (g) f.g = f.g === g.dataset.fg ? '' : g.dataset.fg; else if (r) f.r = f.r === +r.dataset.fr ? 0 : +r.dataset.fr; else return;
    draw();
  });
  $('#s').oninput = draw;

  const ready = fetch(file).then(r => { if (!r.ok) throw 0; return r.json() }).then(d => {
    DATA = d; all = d.entries || [];
    if (!DATA.groups || !DATA.groups.length) DATA.groups = [...new Set(all.map(e => e.group))];
    draw();
    $('#src').innerHTML = `Data from the <a href="${esc(String(d.source || '').replace(/ \(CC BY-SA\)$/, ''))}" target="_blank" rel="noopener noreferrer">Endfield Talos Wiki</a> (CC BY-SA)${d.updated ? `, synced ${esc(String(d.updated).replace(/-/g, '.'))}` : ''}.`;
    const h = decodeURIComponent(location.hash.slice(1)); if (h) open(h, false);
    return Promise.all([...document.querySelectorAll('.en-pic img')].slice(0, 12).map(i => i.complete ? 0 : new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }) })));
  }).catch(() => { $('#list').innerHTML = `<p class="dim">The ${noun} list could not be loaded. Try again in a moment.</p>` });
  window.FL && window.FL.wait(ready);
  addEventListener('hashchange', () => { const h = decodeURIComponent(location.hash.slice(1)); if (h && all.length) open(h, false) });
}
