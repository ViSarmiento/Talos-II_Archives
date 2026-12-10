// ---- page chrome: nav, footer, shared background (helpers live in core.js) ----
const HOME=document.body.dataset.page==='home';
const PAGE=document.body.dataset.page;
const NAV=[['/','Home','home','/img/icons/home.png'],['/account','Account','account','/img/icons/account.svg'],['/news','News','news','/img/icons/news.svg'],{sec:'Database'},['/operators','Operators','operators','/img/icons/operators.svg'],['/enemies','Enemies','enemies','/img/icons/enemies.svg'],['/weapons','Weapons','weapons','/img/icons/weapons.svg'],['/gear','Gears','gear','/img/icons/gear.svg'],['/items','Items','items','/img/icons/items.svg'],{sec:'Tools'},['/team','Team Builder','team','/img/icons/team.svg']];
const pinned=load('et.rail',false);
document.body.insertAdjacentHTML('afterbegin',`<aside class="rail${pinned?' pin':''}" id="rail" aria-label="Site"><a class="rl-logo" href="/" aria-label="Talos-II Archives"><span class="lg" style="--m:url(/img/logo.png)" aria-hidden="true"></span><span class="tx">TALOS<i>-</i>II<br>ARCHIVES</span></a><nav><i class="ind" aria-hidden="true"></i>${NAV.map(n=>n.sec?`<div class="sec" aria-hidden="true"><span class="tx">${n.sec}</span></div>`:(([h,t,p,ic])=>`<a href="${h}" class="${PAGE===p?'on':''}"${PAGE===p?' aria-current="page"':''} title="${t}"><span class="ic" style="--m:url(${ic})" aria-hidden="true"></span><span class="tx">${t}</span></a>`)(n)).join('')}</nav><button class="rl-pin" type="button" id="rlp" aria-label="Keep sidebar open" aria-pressed="${pinned}"><span aria-hidden="true">${pinned?'‹':'›'}</span><span class="tx">Collapse</span></button></aside>`);
(()=>{const r=document.getElementById('rail');try{if(sessionStorage.getItem('et.railin'))r.style.animation='none';else sessionStorage.setItem('et.railin','1')}catch{}})(); // slide-in intro only on the first page of a visit, not on every tab change
(()=>{ // the highlight glides to whichever tab you point at, and back to the current page
  const rail=$('#rail'),nav=$('nav',rail),ind=$('.ind',nav),cur=$('a.on',nav);
  const place=a=>{if(!a){ind.style.opacity=0;return}ind.style.opacity=1;ind.style.height=a.offsetHeight+'px';ind.style.transform=`translateY(${a.offsetTop}px)`};
  place(cur);requestAnimationFrame(()=>requestAnimationFrame(()=>ind.classList.add('go')));
  nav.querySelectorAll('a').forEach(a=>{a.addEventListener('pointerenter',()=>place(a));a.addEventListener('focus',()=>place(a))});
  nav.addEventListener('pointerleave',()=>place(cur));nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))place(cur)});
  const pin=$('#rlp');pin.onclick=()=>{const on=rail.classList.toggle('pin');pin.setAttribute('aria-pressed',on);pin.firstChild.textContent=on?'‹':'›';save('et.rail',on)};
})();
window.FL && window.FL.wait(Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 2500))]));   // fonts are part of the page the loader waits for
// fixed footer: sits at the bottom of the window and never scrolls
document.body.insertAdjacentHTML('beforeend','<footer>Talos-II Archives is an unofficial fan project, not affiliated with Hypergryph or Gryphline. Player data via Enka.Network. Operator art and data: Hypergryph/Gryphline, shown via the Endfield Talos Wiki (CC BY-SA).</footer>');

// ---- background: gray field, black-space circle with still stars, the Dijiang passing through ----
(()=>{
  const lines='<canvas class="lines topo" id="topo" style="opacity:1"></canvas>';   // flowing topographic contours, drawn below
  document.body.insertAdjacentHTML('afterbegin',`<div class="scene" aria-hidden="true">${lines}<div class="orb"><canvas id="space"></canvas><div class="dwrap"><img class="dij" alt="" src="${esc(DIJIANG_IMG)}" onerror="this.remove()"></div><i class="rim"></i></div><i class="vig"></i></div>`);
  const dij=$('.dij');if(dij){const ok=()=>dij.classList.add('on');if(dij.complete&&dij.naturalWidth)ok();else{dij.addEventListener('load',ok,{once:true});dij.addEventListener('error',()=>dij.remove(),{once:true});window.FL&&window.FL.wait(new Promise(r=>{dij.addEventListener('load',r,{once:true});dij.addEventListener('error',r,{once:true});setTimeout(r,5000)}))}}
  const orb=$('.orb'),c=$('#space'),x=c.getContext('2d');let w=0,h=0;
  // Still stars: no twinkle, no shooting stars. A fixed seed keeps the same sky on every load and every resize.
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646};
  const S=Array.from({length:150},()=>({x:rnd(),y:rnd(),r:.5+rnd()*.7,a:.18+rnd()*.5,hue:rnd()<.15?'255,214,170':rnd()<.3?'175,200,255':'255,255,255'}));
  const draw=()=>{
    x.clearRect(0,0,w,h);
    const g=x.createRadialGradient(w*.62,h*.4,0,w*.62,h*.4,w*.75);g.addColorStop(0,'#0b0f1a');g.addColorStop(.6,'#04060a');g.addColorStop(1,'#000');x.fillStyle=g;x.fillRect(0,0,w,h);
    for(const s of S){x.globalAlpha=s.a;x.fillStyle='rgb('+s.hue+')';x.fillRect(s.x*w,s.y*h,s.r,s.r)}
    x.globalAlpha=1};
  const rs=()=>{const r=orb.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);w=r.width;h=r.height;c.width=w*d;c.height=h*d;x.setTransform(d,0,0,d,0,0);draw()};
  rs();addEventListener('resize',rs);
  topo($('#topo'));
  // the art and the ship only shift a few pixels with the pointer
  let raf=0;addEventListener('pointermove',e=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;orb.style.setProperty('--px',(e.clientX/innerWidth*2-1).toFixed(2));orb.style.setProperty('--py',(e.clientY/innerHeight*2-1).toFixed(2))})});
})();

// ---- topographic background: contour lines of a slowly drifting height field, on the gray ----
// 3D gradient noise (x, y, time) sampled on a coarse grid, traced with marching squares. Every 5th contour is an index line (thicker).
// ~20 fps, paused while the tab is hidden; reduced-motion users get one still frame. The canvas keeps the old .lines class (opacity in style.css).
function topo(cv){
  if(!cv)return;const x=cv.getContext('2d');
  const P=new Uint8Array(512);{let sd=1337;const r=()=>(sd=(sd*16807)%2147483647)/2147483647;const p=[...Array(256).keys()];for(let i=255;i>0;i--){const j=Math.floor(r()*(i+1));[p[i],p[j]]=[p[j],p[i]]}for(let i=0;i<512;i++)P[i]=p[i&255]}
  const fade=t=>t*t*t*(t*(t*6-15)+10),lerp=(a,b,t)=>a+t*(b-a);
  const grad=(h,x,y,z)=>{h&=15;const u=h<8?x:y,v=h<4?y:h===12||h===14?x:z;return((h&1)?-u:u)+((h&2)?-v:v)};
  const noise=(X,Y,Z)=>{const xi=Math.floor(X)&255,yi=Math.floor(Y)&255,zi=Math.floor(Z)&255;X-=Math.floor(X);Y-=Math.floor(Y);Z-=Math.floor(Z);
    const u=fade(X),v=fade(Y),w=fade(Z),A=P[xi]+yi,AA=P[A]+zi,AB=P[A+1]+zi,B=P[xi+1]+yi,BA=P[B]+zi,BB=P[B+1]+zi;
    return lerp(lerp(lerp(grad(P[AA],X,Y,Z),grad(P[BA],X-1,Y,Z),u),lerp(grad(P[AB],X,Y-1,Z),grad(P[BB],X-1,Y-1,Z),u),v),
                lerp(lerp(grad(P[AA+1],X,Y,Z-1),grad(P[BA+1],X-1,Y,Z-1),u),lerp(grad(P[AB+1],X,Y-1,Z-1),grad(P[BB+1],X-1,Y-1,Z-1),u),v),w)};
  const CELL=14,LEVELS=14,SCALE=.0024;   // grid step (px), contour count, terrain size
  let w=0,h=0,gw=0,gh=0,F=null,dpr=1,t0=performance.now(),last=0,raf=0;
  const size=()=>{dpr=Math.min(devicePixelRatio||1,1.5);w=innerWidth;h=innerHeight;cv.width=w*dpr;cv.height=h*dpr;x.setTransform(dpr,0,0,dpr,0,0);gw=Math.ceil(w/CELL)+1;gh=Math.ceil(h/CELL)+1;F=new Float32Array(gw*gh)};
  const draw=t=>{
    const z=t*.000045,dx=t*.000006;   // slow morph + slow drift
    for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const X=i*CELL*SCALE+dx,Y=j*CELL*SCALE;
      F[j*gw+i]=noise(X,Y,z)+.5*noise(X*2.1+5.2,Y*2.1+1.3,z*1.6)+.12*noise(X*5+9,Y*5,z*2)}
    x.clearRect(0,0,w,h);x.lineJoin='round';x.lineCap='round';
    // contour styles: faint gray-black lines, a black index line every 5th, and the highest ridges in gold over a black underline
    const isGold=L=>L===8||L===9||L>=11;   // two upper-middle bands and the summits
    const style=L=>isGold(L)?null:L%5===2?['#000',1.5,.32]:['#000',.8,.12];
    const trace=lv=>{x.beginPath();
      for(let j=0;j<gh-1;j++)for(let i=0;i<gw-1;i++){
        const a=F[j*gw+i],b=F[j*gw+i+1],c=F[(j+1)*gw+i+1],d=F[(j+1)*gw+i];
        const k=(a>lv?8:0)|(b>lv?4:0)|(c>lv?2:0)|(d>lv?1:0);if(k===0||k===15)continue;
        const X0=i*CELL,Y0=j*CELL,e=(p,q)=>(lv-p)/(q-p);
        const T=[X0+CELL*e(a,b),Y0],R=[X0+CELL,Y0+CELL*e(b,c)],B=[X0+CELL*e(d,c),Y0+CELL],Lf=[X0,Y0+CELL*e(a,d)];
        const seg=(p,q)=>{x.moveTo(p[0],p[1]);x.lineTo(q[0],q[1])};
        switch(k){case 1:case 14:seg(Lf,B);break;case 2:case 13:seg(B,R);break;case 3:case 12:seg(Lf,R);break;case 4:case 11:seg(T,R);break;
          case 5:seg(Lf,T);seg(B,R);break;case 6:case 9:seg(T,B);break;case 7:case 8:seg(Lf,T);break;case 10:seg(T,R);seg(Lf,B);break}
      }};
    for(let L=0;L<LEVELS;L++){const lv=-.9+L*(1.8/(LEVELS-1)),st=style(L);trace(lv);
      if(st){x.strokeStyle=st[0];x.lineWidth=st[1];x.globalAlpha=st[2];x.stroke()}
      else{x.strokeStyle='#000';x.lineWidth=3;x.globalAlpha=.28;x.stroke();x.strokeStyle='#ffd21f';x.lineWidth=1.3;x.globalAlpha=.6;x.stroke()}}
    // survey markers on the summits: a gold ring, a black crosshair and an elevation tag
    const pk=[];for(let j=2;j<gh-2;j++)for(let i=2;i<gw-2;i++){const v=F[j*gw+i];if(v<.3)continue;let top=true;
      for(let b=-1;b<=1&&top;b++)for(let a=-1;a<=1;a++)if((a||b)&&F[(j+b)*gw+i+a]>=v){top=false;break}if(top)pk.push([v,i*CELL,j*CELL])}
    pk.sort((a,b)=>b[0]-a[0]);x.font='10px "IBM Plex Mono", monospace';
    for(const [v,px,py] of pk.slice(0,5)){
      x.globalAlpha=.75;x.strokeStyle='#000';x.lineWidth=1;x.beginPath();x.moveTo(px-11,py);x.lineTo(px+11,py);x.moveTo(px,py-11);x.lineTo(px,py+11);x.stroke();
      x.globalAlpha=.9;x.strokeStyle='#ffd21f';x.lineWidth=1.4;x.beginPath();x.arc(px,py,5,0,Math.PI*2);x.stroke();
      x.globalAlpha=.7;x.fillStyle='#000';x.fillRect(px+9,py-17,40,12);x.globalAlpha=.95;x.fillStyle='#ffd21f';x.fillText('\u25B2'+String(Math.round((v+1)*600)).padStart(4,'0'),px+11,py-8)}
    x.globalAlpha=1};
  const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const loop=now=>{raf=requestAnimationFrame(loop);if(now-last<50)return;last=now;draw(now-t0)};
  size();draw(0);addEventListener('resize',()=>{size();draw(performance.now()-t0)});
  if(still)return;
  raf=requestAnimationFrame(loop);
  document.addEventListener('visibilitychange',()=>{cancelAnimationFrame(raf);if(!document.hidden){last=0;raf=requestAnimationFrame(loop)}});
}

// ---- decryption text effect: characters cycle through random glyphs, then lock in left to right (with some jitter) ----
const GLYPHS = 'ABCDEFGHKLNPRSTUVXYZ0123456789#$%@<>=+*?'; // medium-width glyphs only: wide ones (W, M, &) would overflow their slot
const GLYPHS_NARROW = '1I|!:;/\\-[](){}';
function decrypt(el, { delay = 0, duration = 1800, accent = '' } = {}) {
  const text = el.dataset.text || el.textContent.trim();
  el.dataset.text = text; el.setAttribute('aria-label', text);
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) { el.style.visibility = 'visible'; return }
  const chars = [];
  el.textContent = '';
  text.split('\n').forEach((line, li) => {
    if (li) el.appendChild(document.createElement('br'));
    for (const ch of line) {
      const s = document.createElement('span');
      s.className = 'dc' + (accent.includes(ch) ? ' ac' : ''); s.setAttribute('aria-hidden', 'true'); s.textContent = ch;
      el.appendChild(s); chars.push({ s, ch });
    }
  });
  chars.forEach(c => { c.w = c.s.getBoundingClientRect().width }); // lock each glyph's final width so the layout does not jump
  const fs = parseFloat(getComputedStyle(el).fontSize) || 16;
  const rnd = c => { const p = c.w < fs * 0.5 ? GLYPHS_NARROW : GLYPHS; return p[Math.floor(Math.random() * p.length)] };
  chars.forEach(c => { if (c.ch !== ' ') { c.s.style.display = 'inline-block'; c.s.style.width = c.w + 'px'; c.s.textContent = rnd(c); c.s.classList.add('u') } });
  el.style.visibility = 'visible';
  const lock = chars.map((_, i) => (i / Math.max(chars.length - 1, 1)) * duration); // strictly left to right, one letter after another
  let t0 = null, last = 0;
  (function tick(now) {
    if (t0 === null) t0 = now + delay;   // clock starts on the first painted frame, so a busy page cannot swallow the animation
    const t = now - t0, refresh = now - last > 70; // slower glyph refresh than a 60fps flicker, so the scramble is readable
    if (refresh) last = now;
    let left = 0;
    chars.forEach((c, i) => {
      if (c.fin || c.ch === ' ') return;
      if (t >= lock[i]) { c.s.textContent = c.ch; c.s.classList.remove('u'); c.fin = true }
      else { left++; if (refresh) c.s.textContent = rnd(c) }
    });
    if (left) requestAnimationFrame(tick);
  })(performance.now());
}
(() => {
  const els = [...document.querySelectorAll('[data-decrypt]')]; // page titles only, the nav tabs stay static
  els.forEach(e => { e.style.visibility = 'hidden' });
  const go = () => els.forEach((e, i) => decrypt(e, e.dataset.decrypt ? { delay: 200, duration: e.tagName === 'H1' ? 1500 : 900, accent: e.dataset.accent || '' } : { delay: 80 + i * 100, duration: 800 }));
  const go2 = () => setTimeout(go, 260);   // the loader is mid-fade here; start the decrypt as it clears
  const run = () => (window.__flDone || !window.FL) ? go() : addEventListener('fl:done', go2, { once: true }); // wait for the loading screen so the title decrypt is seen
  Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 1200))]).then(run, run);
})();
