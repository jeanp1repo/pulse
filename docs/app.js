/* Insta Pulse — interfaz táctica (pantalla naranja + sincronía + alerta) */
const $ = (s, r = document) => r.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nf = new Intl.NumberFormat('es-PE');
const compact = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 });
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
if (window.gsap) gsap.ticker.lagSmoothing(0);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const hhmmss = (d) => new Date(d).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/* ---------- Desplazamiento suave ---------- */
if (!reduce && window.Lenis) {
  const lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
  $('#feed').setAttribute('data-lenis-prevent', '');
  const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
}

/* ---------- Odómetro gigante ---------- */
function setOdo(el, value) {
  const text = value == null ? '—' : nf.format(Math.round(value));
  if (el.dataset.text === text) return;
  const chars = [...text];
  const shape = chars.map(c => (/\d/.test(c) ? 'd' : c)).join('');
  if (el.dataset.shape !== shape) {
    el.innerHTML = '';
    for (const c of chars) {
      if (/\d/.test(c)) {
        const col = document.createElement('span'); col.className = 'col';
        const strip = document.createElement('span');
        strip.innerHTML = Array.from({ length: 10 }, (_, i) => `<b>${i}</b>`).join('');
        col.appendChild(strip); el.appendChild(col);
      } else { const s = document.createElement('span'); s.textContent = c; el.appendChild(s); }
    }
    el.dataset.shape = shape;
  }
  chars.forEach((c, i) => {
    if (!/\d/.test(c)) return;
    const strip = el.children[i].firstChild;
    strip.style.transitionDelay = `${(chars.length - i) * 30}ms`;
    strip.style.transform = `translateY(calc(${Number(c)} * -.82em))`;
  });
  el.dataset.text = text;
  el.setAttribute('aria-label', text);
}
/* Números que cuentan */
function countTo(el, v, { decimals = 0, suffix = '' } = {}) {
  const show = (x) => (el.textContent = (decimals ? x.toFixed(decimals).replace('.', ',') : nf.format(Math.round(x))) + suffix);
  if (v == null) { el.textContent = '—'; return; }
  const from = Number(el.dataset.v ?? v); el.dataset.v = v;
  if (reduce || from === v) return show(v);
  const o = { x: from }; gsap.to(o, { x: v, duration: .9, ease: 'power3.out', onUpdate: () => show(o.x) });
}

/* ---------- Historial ---------- */
let histKey = null, hist = [], mode = 'idle';
function pushHistory(s) {
  const key = `hist:${s.profile.username}`;
  // En modo demo los datos se reinician con el servidor: no se reutiliza historial viejo
  if (key !== histKey) { histKey = key; hist = mode === 'demo' ? [] : store.get(key, []); }
  const best = Math.max(s.bestViews || 0, ...s.posts.map(p => p.views || 0));
  hist.push({ t: Date.now(), followers: s.profile.followers, likes: s.totals.likes, comments: s.totals.comments, views: s.totals.views, engagement: s.totals.engagement, channelViews: s.totals.channelViews, videoCount: s.totals.videoCount, bestViews: best });
  if (hist.length > 240) hist = hist.slice(-240);
  if (mode !== 'demo') store.set(key, hist);
}

/* ---------- Gráfica principal ---------- */
(() => {
  const cv = $('#chart'); const ctx = cv.getContext('2d');
  let w = 0, h = 0, lo = null, hi = null, reveal = reduce ? 1 : 0, last = 0;
  const size = () => { const d = Math.min(devicePixelRatio, 2); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  addEventListener('resize', size); size();
  function draw(now) {
    const dt = Math.min(200, now - (last || now)); last = now;
    reveal = Math.min(1, reveal + dt / 1100);
    ctx.clearRect(0, 0, w, h);
    const pts = hist.slice(-90).map(p => p.followers);
    if (pts.length === 1) pts.unshift(pts[0]);
    const O = css('--orange'), dim = css('--line'), mut = css('--muted');
    // retícula
    ctx.strokeStyle = dim; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 38) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5); ctx.stroke(); }
    if (pts.length >= 2) {
      let mn = Math.min(...pts), mx = Math.max(...pts); if (mx - mn < 10) { mn -= 5; mx += 5; }
      const pad = (mx - mn) * .2;
      lo = lo == null ? mn - pad : lo + (mn - pad - lo) * .1; hi = hi == null ? mx + pad : hi + (mx + pad - hi) * .1;
      const right = w - 70, top = 14, bottom = h - 16;
      const X = (i) => i / (pts.length - 1) * right, Y = (v) => bottom - (v - lo) / (hi - lo || 1) * (bottom - top);
      ctx.font = '11px "JetBrains Mono", monospace'; ctx.fillStyle = mut; ctx.textBaseline = 'middle';
      for (let i = 0; i <= 3; i++) ctx.fillText(nf.format(Math.round(hi - (hi - lo) * i / 3)), right + 10, top + (bottom - top) * i / 3);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, right * reveal + 2, h); ctx.clip();
      ctx.beginPath(); pts.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.strokeStyle = O; ctx.lineWidth = 2; ctx.shadowColor = O; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
      ctx.lineTo(right, bottom); ctx.lineTo(0, bottom); ctx.closePath();
      ctx.fillStyle = 'rgba(255,138,30,.08)'; ctx.fill();
      ctx.restore();
      // mira sobre el último punto
      if (reveal >= 1) {
        const lx = X(pts.length - 1), ly = Y(pts[pts.length - 1]);
        ctx.strokeStyle = O; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(lx, top); ctx.lineTo(lx, bottom); ctx.moveTo(0, ly); ctx.lineTo(right, ly); ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]);
        const s = 7 + Math.sin(now / 160) * 2;
        ctx.strokeRect(lx - s, ly - s, s * 2, s * 2);
        ctx.fillStyle = O; ctx.fillRect(lx - 2, ly - 2, 4, 4);
      }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
})();

function drawSparks() {
  document.querySelectorAll('.spark').forEach(cv => {
    const key = cv.dataset.key;
    const pts = hist.slice(-40).map(p => p[key] ?? 0);
    if (pts.length === 1) pts.unshift(pts[0]);
    const d = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * d; cv.height = h * d;
    const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0);
    if (pts.length < 2) return;
    const c = getComputedStyle(cv).getPropertyValue('--c').trim() || css('--orange');
    let mn = Math.min(...pts), mx = Math.max(...pts); if (mx === mn) { mn -= 1; mx += 1; }
    ctx.beginPath(); pts.forEach((v, i) => { const x = i / (pts.length - 1) * w, y = h - 6 - (v - mn) / (mx - mn) * (h - 14); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.stroke();
  });
}
addEventListener('resize', drawSparks);

/* ---------- Logros ---------- */
const ACH = [
  { key: 'bestViews', name: 'Mejor video', unit: 'vistas', ladder: [500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000], get: s => Math.max(s.bestViews || 0, ...s.posts.map(p => p.views || 0)) },
  { key: 'likes', name: 'Me gusta recientes', unit: 'me gusta', ladder: [100, 500, 1000, 2500, 5000, 10000, 50000, 100000], get: s => s.totals.likes },
  { key: 'comments', name: 'Comentarios recientes', unit: 'comentarios', ladder: [25, 50, 100, 250, 500, 1000, 5000], get: s => s.totals.comments },
  { key: 'channelViews', name: 'Vistas del canal', unit: 'vistas', ladder: [10000, 50000, 100000, 500000, 1000000, 5000000, 10000000, 50000000, 100000000], get: s => s.totals.channelViews },
  { key: 'videoCount', name: 'Videos publicados', unit: 'videos', ladder: [10, 25, 50, 100, 250, 500, 1000], get: s => s.totals.videoCount },
  { key: 'engagement', name: 'Interacción media', unit: '%', ladder: [1, 2, 4, 6, 8, 10], get: s => s.totals.engagement, pct: true },
];
const FOLLOWERS = { key: 'followers', name: 'Suscriptores', unit: 'suscriptores', ladder: [100, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000], get: s => s.profile.followers };
function levelOf(v, ladder) {
  const level = ladder.filter(t => (v || 0) >= t).length;
  const prev = ladder[level - 1] || 0, next = ladder[level] ?? null;
  const pct = next == null ? 100 : Math.max(0, Math.min(100, ((v || 0) - prev) / (next - prev) * 100));
  return { level, prev, next, pct };
}
const fmt = (a, v) => a.pct ? `${(v || 0).toFixed(2).replace('.', ',')}%` : nf.format(Math.round(v || 0));

const achEl = $('#ach');
const achRows = new Map();
const waves = new Map(); // key -> { cv, pct }
function renderAchievements(s) {
  for (const a of ACH) {
    const v = a.get(s), L = levelOf(v, a.ladder);
    let row = achRows.get(a.key);
    if (!row) {
      row = document.createElement('li'); row.className = 'ach';
      row.innerHTML = `<p class="ach-name">${a.name}</p><div class="ach-rate"></div><p class="ach-val"></p>
        <canvas class="ach-wave" aria-hidden="true"></canvas>
        <div class="ach-ticks" aria-hidden="true">${a.ladder.map(() => '<i><b></b></i>').join('')}</div>
        <div class="ach-foot"><span class="lv"></span><span class="nx"></span></div>`;
      achEl.appendChild(row); achRows.set(a.key, row);
      waves.set(a.key, { cv: row.querySelector('.ach-wave'), pct: 0, key: a.key });
    }
    row.querySelector('.ach-val').textContent = fmt(a, v);
    const rate = row.querySelector('.ach-rate');
    const prevPct = Number(rate.dataset.p ?? 0); rate.dataset.p = L.pct;
    const showRate = (x) => (rate.innerHTML = `${x.toFixed(1).replace('.', ',')}<small>%</small>`);
    if (reduce) showRate(L.pct); else { const o = { x: prevPct }; gsap.to(o, { x: L.pct, duration: 1.1, ease: 'power3.out', onUpdate: () => showRate(o.x) }); }
    [...row.querySelectorAll('.ach-ticks b')].forEach((b, i) => {
      b.style.transitionDelay = `${i * 60}ms`;
      requestAnimationFrame(() => (b.style.width = `${i < L.level ? 100 : i === L.level ? L.pct : 0}%`));
    });
    row.querySelector('.lv').innerHTML = `Nivel <b>${L.level}/${a.ladder.length}</b>`;
    row.querySelector('.nx').innerHTML = L.next == null ? '<b>Sincronía total</b>' : `Faltan <b>${fmt(a, L.next - v)}</b> para ${fmt(a, L.next)}`;
    row.setAttribute('aria-label', `${a.name}: ${fmt(a, v)}. ${Math.floor(L.pct)}% hacia ${L.next == null ? 'el máximo' : fmt(a, L.next)}. Nivel ${L.level}.`);
    waves.get(a.key).pct = L.pct;
  }
}
/* Monitores de onda: historial real + oscilación viva cuya intensidad sube con el porcentaje */
(() => {
  function frame(now) {
    for (const wv of waves.values()) {
      const cv = wv.cv, w = cv.clientWidth, h = cv.clientHeight;
      if (!w) continue;
      const d = Math.min(devicePixelRatio, 2);
      if (cv.width !== Math.round(w * d)) { cv.width = w * d; cv.height = h * d; }
      const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
      const pts = hist.slice(-60).map(p => p[wv.key] ?? 0);
      if (pts.length >= 2) {
        let mn = Math.min(...pts), mx = Math.max(...pts); if (mx === mn) { mn -= 1; mx += 1; }
        ctx.beginPath(); pts.forEach((v, i) => { const x = i / (pts.length - 1) * w, y = h - 8 - (v - mn) / (mx - mn) * (h - 16); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.strokeStyle = css('--purple'); ctx.lineWidth = 1.2; ctx.stroke();
      }
      const amp = 4 + wv.pct / 100 * (h / 2 - 8);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const t = now / 600, k = x / w;
        const y = h / 2 + Math.sin(k * 18 + t * 3) * amp * .6 + Math.sin(k * 41 - t * 5) * amp * .25 + Math.sin(k * 7 + t) * amp * .15;
        x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = css('--green'); ctx.lineWidth = 1.5; ctx.shadowColor = css('--green'); ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0;
    }
    if (!reduce) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

function checkUnlocks(s) {
  const id = `ach:${s.profile.username}`;
  const saved = store.get(id, null), current = {};
  for (const a of [...ACH, FOLLOWERS]) {
    const L = levelOf(a.get(s), a.ladder);
    current[a.key] = L.level;
    if (saved && saved[a.key] != null && L.level > saved[a.key]) {
      const th = a.ladder[L.level - 1];
      handleAlert({ kind: 'achievement', name: a.name, unit: a.unit, threshold: th, label: fmt(a, th), level: L.level, of: a.ladder.length, pct: a.pct, at: new Date().toISOString() });
      const row = achRows.get(a.key); if (row) { row.classList.remove('levelup'); void row.offsetWidth; row.classList.add('levelup'); }
    }
  }
  store.set(id, current);
}

/* ---------- Héroe ---------- */
let startFollowers = null;
function renderHero(s) {
  const f = s.profile.followers;
  setOdo($('#odo-followers'), f);
  if (startFollowers == null) startFollowers = f;
  const d = f == null ? 0 : f - startFollowers, el = $('#followers-delta');
  el.textContent = f == null ? 'Tu canal oculta el número de suscriptores' : d ? `${d > 0 ? '▲ +' : '▼ '}${nf.format(d)} en esta sesión` : 'Señal estable';
  el.className = 'hero-delta' + (d > 0 ? ' up' : d < 0 ? ' down' : '');
  const L = levelOf(f, FOLLOWERS.ladder);
  const hexes = $('#hexes');
  if (hexes.children.length !== FOLLOWERS.ladder.length) hexes.innerHTML = FOLLOWERS.ladder.map(t => `<span class="hex" title="${nf.format(t)}"><i></i></span>`).join('');
  [...hexes.children].forEach((hx, i) => {
    hx.classList.toggle('on', i < L.level);
    hx.classList.toggle('cur', i === L.level);
    hx.firstChild.style.height = i === L.level ? `calc((100% - 4px) * ${L.pct / 100})` : '';
  });
  $('#hero-level').textContent = `${L.level}/${FOLLOWERS.ladder.length}`;
  $('#hero-goal').textContent = L.next == null ? 'Máx.' : nf.format(L.next);
  $('#hero-left').textContent = L.next == null ? '0' : nf.format(L.next - f);
  $('#hero-pct').textContent = `${L.pct.toFixed(1).replace('.', ',')}%`;
}

/* ---------- Sonido ---------- */
let alertsOn = store.get('alertsOn', false) === true || localStorage.getItem('alertsOn') === '1';
let audio;
function beep(seq, type = 'square', vol = .05) {
  if (!alertsOn) return;
  try {
    audio = audio || new AudioContext();
    const t0 = audio.currentTime;
    seq.forEach(([f, start, dur]) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t0 + start); g.gain.setValueAtTime(0, t0 + start + dur);
      o.connect(g).connect(audio.destination); o.start(t0 + start); o.stop(t0 + start + dur + .02);
    });
  } catch {}
}
const SOUNDS = {
  like: () => beep([[1760, 0, .05]]),
  comment: () => beep([[1320, 0, .05], [1760, .08, .05]]),
  followers: () => beep([[880, 0, .06], [1320, .09, .06]]),
  // sirena de dos tonos para metas y logros
  alert: () => beep([[880, 0, .22], [660, .25, .22], [880, .5, .22], [660, .75, .22]], 'sawtooth', .04),
};
function notify(title, body, icon) {
  if (!alertsOn || !('Notification' in window) || Notification.permission !== 'granted' || document.hasFocus()) return;
  const opts = { body, icon: icon || undefined, silent: true };
  // Android solo muestra notificaciones a través del service worker
  if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(r => r.showNotification(title, opts)).catch(() => {});
  else try { new Notification(title, opts); } catch {}
}
const btnAlerts = $('#btn-alerts');
const paintAlerts = () => { btnAlerts.setAttribute('aria-pressed', alertsOn); btnAlerts.textContent = alertsOn ? 'Avisos activados' : 'Activar avisos'; };
paintAlerts();
btnAlerts.addEventListener('click', async () => {
  alertsOn = !alertsOn;
  if (alertsOn && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  store.set('alertsOn', alertsOn); paintAlerts();
  if (alertsOn) SOUNDS.comment();
});

/* ---------- Textos ---------- */
const short = (s, n = 60) => (s || 'Publicación sin texto').replace(/\s+/g, ' ').slice(0, n) + ((s || '').length > n ? '…' : '');
function describe(e) {
  switch (e.kind) {
    case 'like': return { title: `+${nf.format(e.delta)} me gusta`, text: `${short(e.caption)} · ${nf.format(e.total)} en total` };
    case 'comment': return { title: e.user ? `Comentario de @${e.user}` : 'Comentario entrante', text: e.text };
    case 'milestone': return { title: `${nf.format(e.milestone)} vistas superadas`, text: `${short(e.caption)} · ${nf.format(e.total)} vistas` };
    case 'record': return { title: 'Nuevo récord de vistas', text: `${short(e.caption)} superó tu mejor marca de ${nf.format(e.previous)}` };
    case 'followers': return { title: `${e.delta > 0 ? '+' : ''}${nf.format(e.delta)} suscriptor${Math.abs(e.delta) > 1 ? 'es' : ''}`, text: `Total: ${nf.format(e.total)}` };
    case 'achievement': return { title: `Nivel ${e.level}: ${e.name}`, text: `Llegaste a ${e.label}${e.pct ? ' de interacción' : ' ' + e.unit}` };
    default: return { title: 'Evento', text: '' };
  }
}
const fkind = (k) => (k === 'record' || k === 'achievement' ? 'milestone' : k);

/* ---------- Cinta de eventos ---------- */
const tickerItems = [];
function pushTicker(e) {
  tickerItems.unshift(e); tickerItems.length = Math.min(tickerItems.length, 10);
  const tr = $('#ticker');
  tr.innerHTML = tickerItems.map(x => `<span data-kind="${x.kind}">${describe(x).title.replace(/</g, '&lt;')} ▸</span>`).join('');
  tr.style.animationDuration = `${Math.max(24, tickerItems.length * 6)}s`;
}

/* ---------- Registro ---------- */
const feed = $('#feed');
let filter = 'all';
function addFeed(e, animate = true) {
  const d = describe(e);
  const li = document.createElement('li');
  li.className = 'ev'; li.dataset.kind = e.kind; li.dataset.f = fkind(e.kind);
  li.innerHTML = `<time datetime="${e.at}">${hhmmss(e.at)}</time><div><p class="ev-title"></p><p class="ev-text"></p></div>`;
  li.querySelector('.ev-title').textContent = d.title;
  li.querySelector('.ev-text').textContent = d.text;
  if (filter !== 'all' && li.dataset.f !== filter) li.classList.add('hidden');
  feed.prepend(li);
  while (feed.children.length > 150) feed.lastChild.remove();
  $('#feed-empty').hidden = true;
  if (animate && !reduce) {
    gsap.from(li, { height: 0, paddingTop: 0, paddingBottom: 0, duration: .35, ease: 'power3.out', clearProps: 'height,paddingTop,paddingBottom' });
    gsap.fromTo(li, { opacity: 0 }, { opacity: 1, duration: .4, ease: 'steps(4)' });
  }
}
$('.tabs').addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  [...feed.children].forEach(li => li.classList.toggle('hidden', filter !== 'all' && li.dataset.f !== filter));
});

/* ---------- Toasts con interferencia ---------- */
const toasts = $('#toasts');
function toast(e) {
  const d = describe(e);
  const el = document.createElement('div');
  el.className = 'toast'; el.dataset.kind = e.kind;
  el.innerHTML = `${e.thumb ? '<img alt="">' : '<span class="k" aria-hidden="true"></span>'}<div><strong></strong><span></span></div>`;
  if (e.thumb) el.querySelector('img').src = e.thumb;
  el.querySelector('strong').textContent = d.title;
  el.querySelector('div > span').textContent = d.text;
  toasts.appendChild(el);
  while (toasts.children.length > 4) toasts.firstChild.remove();
  const out = () => reduce ? el.remove() : gsap.to(el, { scaleY: .02, opacity: 0, duration: .22, ease: 'power2.in', onComplete: () => el.remove() });
  if (!reduce) {
    gsap.timeline()
      .fromTo(el, { scaleY: .02, opacity: 1, x: 0 }, { scaleY: 1, duration: .18, ease: 'power2.out' })
      .to(el, { x: -6, duration: .04 }).to(el, { x: 5, duration: .04 }).to(el, { x: -2, duration: .04 }).to(el, { x: 0, duration: .04 });
  }
  let t = setTimeout(out, 5200);
  el.addEventListener('mouseenter', () => clearTimeout(t));
  el.addEventListener('mouseleave', () => (t = setTimeout(out, 2000)));
  el.addEventListener('click', out);
}

/* ---------- C · Alerta a pantalla completa ---------- */
let alerting = false;
function alertScreen(e) {
  if (alerting) { toast(e); return; }
  alerting = true;
  const root = $('#alert'), num = $('#alert-num');
  let k, target, sub, meta;
  if (e.kind === 'achievement') { k = `Logro desbloqueado · nivel ${e.level} de ${e.of}`; target = e.threshold; sub = e.pct ? 'Interacción' : e.unit; meta = e.name; }
  else if (e.kind === 'record') { k = 'Nuevo récord de vistas'; target = e.total; sub = 'Vistas'; meta = `Antes ${nf.format(e.previous)} · ${short(e.caption, 50)}`; }
  else { k = 'Patrón detectado · meta de vistas'; target = e.milestone; sub = 'Vistas'; meta = short(e.caption, 60); }
  $('#alert-k').textContent = k; $('#alert-sub').textContent = sub; $('#alert-meta').textContent = meta;
  const show = (v) => (num.textContent = e.pct ? `${Math.round(v)}%` : nf.format(Math.round(v)));
  if (reduce) { show(target); root.style.visibility = 'visible'; setTimeout(() => { root.style.visibility = 'hidden'; alerting = false; }, 2600); return; }
  const c = { v: 0 };
  const bands = root.querySelectorAll('.alert-band');
  gsap.timeline({ onComplete: () => { gsap.set(root, { visibility: 'hidden' }); alerting = false; } })
    .set(root, { visibility: 'visible', opacity: 1 })
    .set('#alert-bar', { width: '0%' })
    // destellos de entrada
    .fromTo(root, { backgroundColor: 'rgba(224,38,28,.9)' }, { backgroundColor: 'rgba(0,0,0,.9)', duration: .5, ease: 'steps(5)' })
    .fromTo(bands[0], { xPercent: -100 }, { xPercent: 0, duration: .35, ease: 'power4.out' }, 0)
    .fromTo(bands[1], { xPercent: 100 }, { xPercent: 0, duration: .35, ease: 'power4.out' }, 0)
    .to(bands, { opacity: .25, duration: .25, repeat: 7, yoyo: true, ease: 'steps(1)' }, .35)
    .fromTo('.alert-body', { scaleY: .02, opacity: 1 }, { scaleY: 1, duration: .22, ease: 'power3.out' }, .2)
    .to('.alert-body', { x: -10, duration: .04, repeat: 5, yoyo: true }, '>')
    .set('.alert-body', { x: 0 })
    .to(c, { v: target, duration: 1.2, ease: 'expo.out', onUpdate: () => show(c.v) }, .3)
    .to('#alert-bar', { width: '100%', duration: 1.2, ease: 'expo.out' }, .3)
    .to(root, { opacity: 0, duration: .3, ease: 'steps(3)' }, '+=1.8');
}

/* ---------- Publicaciones ---------- */
const postsEl = $('#posts');
const rows = new Map();
function renderPosts(posts, milestones) {
  const order = posts.map(p => p.id);
  for (const p of posts) {
    let row = rows.get(p.id);
    if (!row) {
      row = document.createElement('li'); row.className = 'post';
      row.innerHTML = `<img class="post-thumb" alt="" loading="lazy"><div style="min-width:0">
        <p class="post-cap"><span class="badge"></span><a target="_blank" rel="noopener"></a></p>
        <div class="post-meta"><span><b data-k="likes"></b> me gusta</span><span><b data-k="comments"></b> coment.</span><span><b data-k="views"></b> vistas</span></div>
        <div class="post-goal"><div class="track"><div class="fill"></div></div><span></span></div></div>`;
      rows.set(p.id, row);
    }
    const img = row.querySelector('img');
    if (p.thumb && img.getAttribute('src') !== p.thumb) img.src = p.thumb;
    const a = row.querySelector('a'); a.textContent = short(p.caption, 90); a.href = p.permalink || '#';
    row.querySelector('.badge').textContent = { SHORT: 'SHORT', VIDEO: 'VIDEO' }[p.type] || p.type;
    for (const b of row.querySelectorAll('b[data-k]')) { const v = p[b.dataset.k]; b.textContent = v == null ? '—' : nf.format(v); }
    const L = levelOf(p.views, milestones);
    row.querySelector('.fill').style.width = `${Math.max(1.5, L.pct)}%`;
    row.querySelector('.post-goal span').textContent = p.views == null ? 'sin datos' : L.next ? `${compact.format(p.views)}/${compact.format(L.next)}` : 'MÁX';
  }
  order.forEach((id, i) => { const r = rows.get(id); if (postsEl.children[i] !== r) postsEl.insertBefore(r, postsEl.children[i] || null); });
  for (const [id, r] of rows) if (!order.includes(id)) { r.remove(); rows.delete(id); }
}
function flashPost(id, kind) {
  const r = rows.get(id); if (!r) return;
  r.style.setProperty('--flash', css({ like: '--orange', comment: '--purple', followers: '--white' }[kind] || '--green'));
  r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash');
}

/* ---------- Instantánea ---------- */
let firstSnap = true;
function applySnapshot(s) {
  const p = s.profile;
  $('#username').textContent = '@' + (p.username || '');
  const av = $('#avatar'); if (p.picture) av.src = p.picture; else av.removeAttribute('src');
  pushHistory(s);
  renderHero(s);
  countTo($('#k-likes'), s.totals.likes);
  countTo($('#k-comments'), s.totals.comments);
  countTo($('#k-views'), s.totals.views || null);
  countTo($('#k-eng'), s.totals.engagement, { decimals: 2, suffix: '%' });
  $('#kpi-note').textContent = `Suma de tus últimos ${s.posts.length} videos. Interacción media = (me gusta + comentarios) ÷ vistas, por video.${s.profile.followers == null ? ' Tu canal oculta el número de suscriptores.' : ''}`;
  drawSparks();
  renderAchievements(s);
  renderPosts(s.posts, s.milestones);
  checkUnlocks(s);
  if (firstSnap) { firstSnap = false; intro(); }
}

/* Arranque: los paneles se encienden como monitores */
function intro() {
  if (reduce) return;
  gsap.timeline()
    .from('.frame, .sync, .ticker', { scaleY: .02, opacity: 0, duration: .28, stagger: .05, ease: 'power3.out', clearProps: 'transform,opacity' })
    .from('.ach', { opacity: 0, duration: .3, stagger: .05, ease: 'steps(3)' }, '-=.2');
}

/* ---------- Eventos ---------- */
function handleAlert(e) {
  const d = describe(e);
  addFeed(e);
  pushTicker(e);
  if (e.postId) flashPost(e.postId, e.kind);
  if (e.kind === 'milestone' || e.kind === 'record' || e.kind === 'achievement') { alertScreen(e); SOUNDS.alert(); }
  else { toast(e); (SOUNDS[e.kind] || SOUNDS.like)(); }
  notify(d.title, d.text, e.thumb);
}
Pulse.on('status', (s) => {
  mode = s.mode;
  const el = $('#status'); el.dataset.mode = s.mode; el.querySelector('span').textContent = s.message;
  $('#btn-connect').textContent = s.mode === 'demo' ? 'Conectar YouTube' : 'Cambiar canal';
  if (s.mode === 'live') { connecting = false; $('#apikey').value = ''; }
  if (s.mode === 'error' && connecting) { connecting = false; openConnect(); $('#form-error').textContent = s.message; }
});
let connecting = false;
Pulse.on('snapshot', applySnapshot);
Pulse.on('history', (list) => {
  feed.innerHTML = '';
  list.slice().reverse().forEach(e => { addFeed(e, false); });
  list.slice(0, 10).reverse().forEach(e => pushTicker(e));
  $('#feed-empty').hidden = list.length > 0;
});
Pulse.on('alert', handleAlert);
Pulse.start();

/* ---------- Diálogo ---------- */
const dlg = $('#connect');
const resetView = () => { rows.clear(); postsEl.innerHTML = ''; achRows.clear(); waves.clear(); achEl.innerHTML = ''; startFollowers = null; firstSnap = true; histKey = null; };
const openConnect = () => { if (dlg.open) dlg.close(); dlg.showModal(); $('#form-error').textContent = ''; { const c = Pulse.config(); if (c.channel && !$('#channel').value) $('#channel').value = c.channel; } if (!reduce) gsap.fromTo(dlg, { scaleY: .02 }, { scaleY: 1, duration: .25, ease: 'power3.out' }); };
$('#btn-connect').addEventListener('click', openConnect);
// Toda la tarjeta del video se puede tocar; en modo demo no hay enlace y abre Conectar
postsEl.addEventListener('click', (ev) => {
  const row = ev.target.closest('.post'); if (!row) return;
  const a = row.querySelector('a');
  if (a.getAttribute('href') === '#') { ev.preventDefault(); openConnect(); }
  else if (!ev.target.closest('a')) window.open(a.href, '_blank', 'noopener');
});
$('#btn-cancel').addEventListener('click', () => dlg.close());
$('#connect-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const apiKey = $('#apikey').value.trim(), channel = $('#channel').value.trim();
  const err = $('#form-error');
  if (!apiKey) { err.textContent = 'Pega tu clave de API.'; $('#apikey').focus(); return; }
  if (!channel) { err.textContent = 'Escribe el @nombre o la URL de tu canal.'; $('#channel').focus(); return; }
  err.textContent = '';
  $('#btn-save').textContent = 'Conectando…';
  $('#btn-save').textContent = 'Conectar';
  resetView(); dlg.close();
  connecting = true;
  Pulse.connect(apiKey, channel);
});
$('#btn-disconnect').addEventListener('click', async () => {
  resetView(); dlg.close();
  Pulse.disconnect();
});
