// ---- news: shared loader + the landing-page dispatch carousel (data: /data/news.json) ----
const NEWS_TAGS = { NOTICE: '#ffd21f', EVENT: '#ff8a2e', NEWS: '#6fc3e8', UPDATE: '#ffd21f', OPERATOR: '#ff8a2e', PLATFORM: '#8fd16a', COMBAT: '#ff6a3d', CODES: '#c58bff', TEASER: '#d8d3c4' };
const newsColor = t => NEWS_TAGS[t] || '#d8d3c4';
const newsDate = iso => String(iso || '').replace(/-/g, '.');
// Live from the official Endfield site through /api/news (art, dates, titles and article text are GRYPHLINE's); if that is unreachable the
// last snapshot in /data/news.json is used. window.NEWS_META keeps the feed's "updated" date and note for the page.
let _newsP;
const _newsGet = u => fetch(u).then(r => { if (!r.ok) throw 0; return r.json() }).then(d => { if (!(d.items || []).length) throw 0; return d });
const _hasText = it => (it.body || []).some(t => t && !/^The full text is on the official/i.test(t));
// Two sources: the saved file /data/news.json (filled by `npm run news`, always available) and the live /api/news (needs the Vercel function).
// Each notice uses whichever of the two actually has its text; the live feed decides which notices exist and their order when it works.
const newsLoad = () => _newsP || (_newsP = Promise.all([_newsGet('/data/news.json').catch(() => null), _newsGet('/api/news').catch(() => null)]).then(([snap, live]) => {
  const base = live || snap; if (!base) return [];
  const bykey = new Map(((snap && snap.items) || []).map(i => [i.id, i]));
  window.NEWS_META = base;
  return base.items.map(it => { const o = bykey.get(it.id); return !_hasText(it) && o && _hasText(o) ? { ...it, body: o.body } : it });
}).catch(() => [])
  .then(items => fetch('/data/news-text.json').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(t => items.map(it => t[it.id] ? { ...it, body: t[it.id] } : it))));

// "Other news" (codes, community updates, press coverage): curated, with full text, in /data/other-news.json
let _othP;
const newsOther = () => _othP || (_othP = fetch('/data/other-news.json').then(r => { if (!r.ok) throw 0; return r.json() }).then(d => d.items || []).catch(() => []));

// card art: the official image of each notice (item.img, hosted on Hypergryph's CDN, requested without a referrer). The drawn glyph only
// shows if the image cannot load.
function newsArt(it) {
  return `<div class="nwa nwp" style="--c:${newsColor(it.tag)}"><span class="nwg">${esc(it.glyph || it.tag)}</span>${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable="false" onerror="this.remove()">` : ''}</div>`;
}
// body paragraphs: a line starting with "# " is a sub-heading, everything else is a paragraph (the full text, never a summary)
const NEWS_NOTEXT = /^The full text is on the official/i;   // placeholder the API/snapshot uses when an article's text could not be read
const newsReal = it => (it.body || []).filter(t => t && !NEWS_NOTEXT.test(t));
const newsBody = it => { const b = newsReal(it); return b.length ? b.map(t => /^# /.test(t) ? `<h4>${esc(t.slice(2))}</h4>` : `<p>${esc(t)}</p>`).join('') : `<p class="nf-na">The text of this notice could not be loaded here. Open it on the official Arknights: Endfield site${it.source && it.source.url ? ` <a href="${esc(it.source.url)}" target="_blank" rel="noopener noreferrer">(read the full notice →)</a>` : ''}.</p>` };
const newsLead = it => { const p = newsReal(it).filter(t => !/^# /.test(t)); return p.find(t => t.length > 40 && !/^Dear /i.test(t)) || p[0] || 'Open the dossier for details.' };

function newsCarousel(root, all) {
  const items = all.filter(i => i.feature).slice(0, 6), n = items.length;
  if (!n) return;
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches, DUR = 7000;
  let cur = 0, timer = 0, held = false, drag = null, moved = false;
  const p2 = x => String(x).padStart(2, '0');

  root.innerHTML = `<div class="nw-in">
    <div class="nw-hd"><i class="nw-haz" aria-hidden="true"></i><span class="nw-k">DISPATCH ARCHIVE <em>// TALOS-II</em></span><span class="nw-live"><i></i>LIVE FEED</span><span class="nw-code" aria-hidden="true"></span><span class="nw-ctr" aria-hidden="true"><b data-r="ct">01</b> / ${p2(n)}</span></div>
    <div class="nw-bd">
      <div class="nw-tx" data-r="tx"></div>
      <div class="nw-st" role="group" aria-roledescription="carousel" aria-label="Latest news. Use the arrow keys to browse.">${items.map((it, i) => `
        <a class="nw-c" href="/news#${esc(it.id)}" data-i="${i}" style="--k:${newsColor(it.tag)}" aria-label="${esc(it.title)}">
          ${newsArt(it)}<span class="nw-sh"></span><span class="nw-cg">${esc(it.tag)}</span><b class="nw-ct">${esc(it.title)}</b>
        </a>`).join('')}</div>
    </div>
    <div class="nw-ft"><span class="nw-acc">ACCESS: ENDMINISTRATOR</span>
      <div class="nw-tk" role="tablist" aria-label="News dossiers">${items.map((it, i) => `<button type="button" role="tab" data-t="${i}" aria-label="${esc(it.title)}"><i></i></button>`).join('')}</div>
      <div class="nw-ar"><button type="button" data-s="-1" aria-label="Previous news">‹</button><button type="button" data-s="1" aria-label="Next news">›</button><a class="nw-all" href="/news">ALL NEWS →</a></div>
    </div></div>`;
  root.hidden = false;

  const cards = [...root.querySelectorAll('.nw-c')], ticks = [...root.querySelectorAll('[data-t]')], tx = root.querySelector('[data-r=tx]'), ct = root.querySelector('[data-r=ct]');
  const off = i => { let d = (i - cur) % n; if (d > n / 2) d -= n; if (d < -n / 2) d += n; return d };

  function place(first) {
    cards.forEach((c, i) => {
      const d = off(i), prev = c._d;
      if (prev !== undefined && Math.abs(d - prev) > 2) { c.style.transition = 'none'; c.offsetWidth; requestAnimationFrame(() => (c.style.transition = '')) }  // wrapping card: jump instead of sweeping across the stack
      c._d = d; c.dataset.d = d; c.style.setProperty('--d', d); c.style.setProperty('--ad', Math.abs(d));
      c.tabIndex = d === 0 ? 0 : -1; c.setAttribute('aria-current', d === 0 ? 'true' : 'false');
    });
    ticks.forEach((t, i) => { t.classList.toggle('on', i === cur); t.setAttribute('aria-selected', i === cur) });
    ct.textContent = p2(cur + 1);
    const it = items[cur], pane = document.createElement('div');
    pane.className = 'nw-sw in'; pane.style.setProperty('--k', newsColor(it.tag));
    pane.innerHTML = `<div class="nw-meta"><span class="nw-tag">${esc(it.tag)}</span><span>${esc(newsDate(it.date))}</span></div>
      <h3>${esc(it.title)}</h3><p>${esc(newsLead(it))}</p><a class="nw-go" href="/news#${esc(it.id)}"><span>OPEN DOSSIER</span><i aria-hidden="true">→</i></a>`;
    tx.querySelectorAll('.nw-sw:not(.out)').forEach(o => { o.classList.remove('in'); o.classList.add('out'); o.inert = true; setTimeout(() => o.remove(), reduce ? 0 : 520) });
    tx.appendChild(pane);
    restart();
  }
  const go = i => { cur = (i % n + n) % n; place() };
  function restart() {
    clearTimeout(timer); root.classList.remove('run'); void root.offsetWidth;
    if (reduce || held || n < 2) return;
    root.style.setProperty('--dur', DUR + 'ms'); root.classList.add('run');
    timer = setTimeout(() => go(cur + 1), DUR);
  }
  const hold = v => { held = v; v ? (clearTimeout(timer), root.classList.remove('run')) : restart() };

  // click a side card to bring it forward; click the front card to open the news page
  cards.forEach((c, i) => c.addEventListener('click', e => { if (moved) { e.preventDefault(); return } if (i !== cur) { e.preventDefault(); go(i) } }));
  root.querySelectorAll('[data-s]').forEach(b => b.onclick = () => go(cur + +b.dataset.s));
  ticks.forEach(t => t.onclick = () => go(+t.dataset.t));
  root.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { go(cur - 1); e.preventDefault() } else if (e.key === 'ArrowRight') { go(cur + 1); e.preventDefault() } });

  // drag / swipe on the card stack
  const st = root.querySelector('.nw-st');
  st.addEventListener('pointerdown', e => { if (e.button > 0) return; drag = { x: e.clientX, id: e.pointerId }; moved = false });
  st.addEventListener('pointermove', e => { if (drag && Math.abs(e.clientX - drag.x) > 12) moved = true });
  const end = e => { if (!drag) return; const dx = e.clientX - drag.x; drag = null; if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1)); setTimeout(() => (moved = false), 30) };
  st.addEventListener('pointerleave', e => { if (drag && !e.buttons) drag = null });
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', () => { drag = null; moved = false });
  st.addEventListener('dragstart', e => e.preventDefault());

  root.addEventListener('pointerenter', () => hold(true)); root.addEventListener('pointerleave', () => hold(false));
  root.addEventListener('focusin', () => hold(true)); root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) hold(false) });
  document.addEventListener('visibilitychange', () => hold(document.hidden));
  place(true);
}
