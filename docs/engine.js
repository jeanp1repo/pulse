// Pulse engine: consulta la API de datos de YouTube desde el navegador y emite eventos a app.js.
// Todo vive en este dispositivo (localStorage): la clave nunca sale de aquí salvo hacia googleapis.com.
(() => {
  const LS = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem('pulse:' + k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem('pulse:' + k, JSON.stringify(v)),
  };
  const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 5000000, 10000000];
  // Cuota diaria: 10.000 unidades. Cada ciclo gasta ~2 (canal + videos) más 1 por video con comentarios nuevos.
  const POLL_SECONDS = 45, VIDEOS_TRACKED = 12;

  let config = LS.get('config', { apiKey: '', channel: '' });
  const freshState = () => ({ platform: 'youtube', posts: {}, seenComments: [], followers: null, bestViews: 0, bestPostId: null });
  let state = LS.get('state', freshState());
  if (state.platform !== 'youtube') state = freshState();
  const saveState = () => LS.set('state', state);

  // ---------- Bus de eventos ----------
  const handlers = {};
  const fire = (type, payload) => (handlers[type] || []).forEach(fn => fn(payload));
  let recentEvents = LS.get('events', []);
  let snapshot = null;
  let status = { mode: 'idle', message: 'Sin conectar', lastPoll: null };
  function emit(ev) {
    ev.id = ev.id || `${ev.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    ev.at = ev.at || new Date().toISOString();
    recentEvents.unshift(ev);
    recentEvents.length = Math.min(recentEvents.length, 80);
    if (status.mode !== 'demo') LS.set('events', recentEvents);
    fire('alert', ev);
  }
  function setStatus(mode, message) { status = { ...status, mode, message }; fire('status', status); }

  // ---------- API de YouTube ----------
  const BASE = 'https://www.googleapis.com/youtube/v3';
  async function yt(pathname, params = {}) {
    const url = new URL(`${BASE}${pathname}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('key', config.apiKey);
    const r = await fetch(url);
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body.error) {
      const e = new Error(body.error?.message || `HTTP ${r.status}`);
      e.reason = body.error?.errors?.[0]?.reason || '';
      throw e;
    }
    return body;
  }

  // Acepta @handle, https://youtube.com/@handle, https://youtube.com/channel/UC… o el ID directo
  function parseChannel(input) {
    const s = (input || '').trim();
    const id = s.match(/(UC[\w-]{22})/);
    if (id) return { id: id[1] };
    const handle = s.match(/@([\w.\-·]+)/) || s.match(/^([\w.\-·]+)$/);
    return handle ? { handle: handle[1] } : null;
  }

  let channelInfo = null;
  async function resolveChannel() {
    const c = parseChannel(config.channel);
    if (!c) { const e = new Error('Escribe tu canal como @nombre o pega la URL del canal.'); e.reason = 'badChannel'; throw e; }
    const r = await yt('/channels', { part: 'snippet,contentDetails', ...(c.id ? { id: c.id } : { forHandle: '@' + c.handle }) });
    const ch = r.items?.[0];
    if (!ch) { const e = new Error(`No se encontró el canal "${config.channel}". Revisa el @nombre.`); e.reason = 'badChannel'; throw e; }
    channelInfo = {
      id: ch.id,
      uploads: ch.contentDetails.relatedPlaylists.uploads,
      title: ch.snippet.title,
      handle: ch.snippet.customUrl || ch.snippet.title,
      thumb: ch.snippet.thumbnails?.default?.url || '',
    };
  }

  const seconds = (iso = '') => { const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };

  let cycle = 0, videoIds = [];
  async function pollReal() {
    cycle++;
    if (!channelInfo) await resolveChannel();
    const ch = (await yt('/channels', { part: 'statistics', id: channelInfo.id })).items?.[0]?.statistics || {};
    if (cycle === 1 || cycle % 10 === 0 || !videoIds.length) {
      const pl = await yt('/playlistItems', { part: 'contentDetails', playlistId: channelInfo.uploads, maxResults: VIDEOS_TRACKED });
      videoIds = (pl.items || []).map(i => i.contentDetails.videoId);
    }
    const vids = videoIds.length ? (await yt('/videos', { part: 'snippet,statistics,contentDetails', id: videoIds.join(',') })).items || [] : [];

    for (const v of vids) {
      const prev = state.posts[v.id];
      const dur = seconds(v.contentDetails?.duration);
      const short = dur && dur <= 180;
      const cur = {
        id: v.id,
        caption: (v.snippet.title || '').slice(0, 140),
        type: short ? 'SHORT' : 'VIDEO',
        permalink: short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
        thumb: v.snippet.thumbnails?.medium?.url || v.snippet.thumbnails?.default?.url || '',
        timestamp: v.snippet.publishedAt,
        likes: v.statistics.likeCount != null ? Number(v.statistics.likeCount) : null,
        comments: v.statistics.commentCount != null ? Number(v.statistics.commentCount) : null,
        views: Number(v.statistics.viewCount || 0),
        milestonesHit: prev?.milestonesHit || [],
      };
      detectChanges(prev, cur);
      if (prev && cur.comments != null && prev.comments != null && cur.comments > prev.comments) {
        try {
          const c = await yt('/commentThreads', { part: 'snippet', videoId: v.id, order: 'time', maxResults: 20, textFormat: 'plainText' });
          for (const t of (c.items || []).reverse()) {
            if (state.seenComments.includes(t.id)) continue;
            state.seenComments.push(t.id);
            const s = t.snippet.topLevelComment.snippet;
            emit({ kind: 'comment', postId: v.id, user: (s.authorDisplayName || '').replace(/^@/, ''), text: s.textDisplay, thumb: cur.thumb, permalink: cur.permalink, at: s.publishedAt });
          }
          state.seenComments = state.seenComments.slice(-2000);
        } catch {
          emit({ kind: 'comment', postId: v.id, user: null, text: `+${cur.comments - prev.comments} comentario(s) nuevo(s).`, thumb: cur.thumb, permalink: cur.permalink });
        }
      } else if (!prev && cur.comments) {
        // primera vez: los comentarios existentes se marcan como vistos sin avisar
        try {
          const c = await yt('/commentThreads', { part: 'id', videoId: v.id, order: 'time', maxResults: 20 });
          for (const t of c.items || []) state.seenComments.push(t.id);
        } catch { /* comentarios desactivados */ }
      }
      state.posts[v.id] = cur;
    }

    const subs = ch.hiddenSubscriberCount ? null : Number(ch.subscriberCount || 0);
    if (subs != null && state.followers != null && subs !== state.followers) emit({ kind: 'followers', delta: subs - state.followers, total: subs });
    state.followers = subs;
    saveState();
    buildSnapshot({
      username: channelInfo.handle.replace(/^@/, ''), name: channelInfo.title, picture: channelInfo.thumb,
      followers: subs, channelViews: Number(ch.viewCount || 0), videoCount: Number(ch.videoCount || 0),
    }, vids.map(v => state.posts[v.id]));
  }

  function detectChanges(prev, cur) {
    if (prev && cur.likes != null && prev.likes != null && cur.likes > prev.likes) {
      emit({ kind: 'like', postId: cur.id, delta: cur.likes - prev.likes, total: cur.likes, thumb: cur.thumb, caption: cur.caption, permalink: cur.permalink });
    }
    for (const ms of MILESTONES) {
      if (cur.views >= ms && !cur.milestonesHit.includes(ms)) {
        cur.milestonesHit.push(ms);
        if (prev) emit({ kind: 'milestone', postId: cur.id, milestone: ms, total: cur.views, thumb: cur.thumb, caption: cur.caption, permalink: cur.permalink });
      }
    }
    if (cur.views > (state.bestViews || 0)) {
      // solo es récord si otro video toma el primer lugar, no cuando el líder sigue creciendo
      if (prev && state.bestViews > 0 && state.bestPostId && state.bestPostId !== cur.id) {
        emit({ kind: 'record', postId: cur.id, total: cur.views, previous: state.bestViews, thumb: cur.thumb, caption: cur.caption, permalink: cur.permalink });
      }
      state.bestViews = cur.views;
      state.bestPostId = cur.id;
    }
  }

  function buildSnapshot(profile, posts) {
    const sum = (k) => posts.reduce((a, p) => a + (p[k] || 0), 0);
    const withViews = posts.filter(p => p.views > 0);
    const eng = withViews.length ? withViews.reduce((a, p) => a + ((p.likes || 0) + (p.comments || 0)) / p.views, 0) / withViews.length * 100 : 0;
    snapshot = {
      platform: 'youtube', profile,
      totals: { likes: sum('likes'), comments: sum('comments'), views: sum('views'), engagement: Number(eng.toFixed(2)), channelViews: profile.channelViews, videoCount: profile.videoCount },
      posts, milestones: MILESTONES, bestViews: state.bestViews,
    };
    status.lastPoll = new Date().toISOString();
    fire('snapshot', snapshot);
    fire('status', status);
  }

  // ---------- Modo demo ----------
  const demo = (() => {
    const names = ['luci.mtz', 'andresOK', 'TienditaPe', 'karlavlog', 'joseRmz', 'marifer', 'nicodesign', 'valeQS'];
    const texts = ['¿Cuándo sale la parte 2? 🔥', 'Llegué por el algoritmo y me quedo', 'Explicas mejor que mi profe', 'Minuto 3:12 lo mejor', 'Qué buena edición', '¿Qué cámara usas?', 'Primer comentario jaja', 'Necesito más videos así'];
    const titles = ['Cómo vendí 1.000 productos en un mes', 'Así empacamos tus pedidos #shorts', '3 errores al vender por internet', 'Detrás de cámaras del estudio', 'Tutorial rápido en 60 segundos #shorts', 'Reaccionando a reseñas reales'];
    const thumb = (i) => `https://picsum.photos/seed/tube${i}/480/270`;
    const profile = { username: 'TuCanal', name: 'Modo demo', picture: '', followers: 12840, channelViews: 1840000, videoCount: 236 };
    const posts = titles.map((t, i) => ({ id: `demo${i}`, caption: t, type: t.includes('#shorts') ? 'SHORT' : 'VIDEO', permalink: '#', thumb: thumb(i), timestamp: new Date(Date.now() - i * 86400000 * 3).toISOString(), likes: 300 + i * 90, comments: 20 + i * 4, views: [8800, 46000, 23000, 97000, 4700, 18000][i], milestonesHit: [] }));
    posts.forEach(p => { p.milestonesHit = MILESTONES.filter(m => p.views >= m); });
    let best = Math.max(...posts.map(p => p.views));
    let bestId = posts.find(p => p.views === best).id;
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    return {
      tick(first) {
        if (!first) {
          const p = Math.random() < 0.55 ? posts[0] : pick(posts);
          const r = Math.random();
          if (r < 0.5) { const d = 1 + Math.floor(Math.random() * 6); p.likes += d; emit({ kind: 'like', postId: p.id, delta: d, total: p.likes, thumb: p.thumb, caption: p.caption, permalink: p.permalink }); }
          else if (r < 0.75) { p.comments++; emit({ kind: 'comment', postId: p.id, user: pick(names), text: pick(texts), thumb: p.thumb, permalink: p.permalink }); }
          else if (r < 0.9) { const d = Math.floor(Math.random() * 3) + 1; profile.followers += d; emit({ kind: 'followers', delta: d, total: profile.followers }); }
          const before = p.views, add = 20 + Math.floor(Math.random() * 180);
          p.views += add; profile.channelViews += add;
          for (const ms of MILESTONES) if (before < ms && p.views >= ms) { p.milestonesHit.push(ms); emit({ kind: 'milestone', postId: p.id, milestone: ms, total: p.views, thumb: p.thumb, caption: p.caption, permalink: p.permalink }); }
          if (p.views > best && bestId !== p.id) emit({ kind: 'record', postId: p.id, total: p.views, previous: best, thumb: p.thumb, caption: p.caption, permalink: p.permalink });
          if (p.views > best) { best = p.views; bestId = p.id; }
        }
        state.bestViews = best;
        buildSnapshot(profile, posts);
      },
    };
  })();

  // ---------- Bucle ----------
  let timer = null, running = false;
  async function loop() {
    clearTimeout(timer);
    if (running) return;
    if (!config.apiKey || !config.channel) {
      if (status.mode !== 'demo') setStatus('demo', 'Modo demo: datos simulados. Conecta tu canal para ver los reales.');
      demo.tick(!snapshot);
      timer = setTimeout(loop, 3500 + Math.random() * 3000);
      return;
    }
    running = true;
    try {
      if (status.mode !== 'live') setStatus('connecting', 'Conectando con YouTube…');
      await pollReal();
      if (status.mode !== 'live') setStatus('live', `En vivo · ${channelInfo.title}`);
    } catch (e) {
      const reason = !navigator.onLine ? 'offline'
        : /API key not valid|API_KEY_INVALID/i.test(e.message) ? 'keyInvalid'
        : /has not been used|is disabled/i.test(e.message) ? 'accessNotConfigured'
        : /referer|referrer/i.test(e.message) ? 'referrer' : e.reason;
      const msg = {
        offline: 'Sin internet. Reintentando…',
        keyInvalid: 'La clave de API no es válida. Revísala en Conectar.',
        quotaExceeded: 'Se acabó la cuota diaria de la API de YouTube. Vuelve a funcionar mañana.',
        accessNotConfigured: 'Activa "YouTube Data API v3" en tu proyecto de Google Cloud.',
        referrer: 'Tu clave no permite este sitio. En Google Cloud, agrega esta dirección a los sitios web permitidos de la clave.',
        badChannel: e.message,
      }[reason] || `YouTube respondió: ${e.message}`;
      setStatus('error', msg);
      if (e.reason === 'badChannel') channelInfo = null;
    }
    running = false;
    timer = setTimeout(loop, POLL_SECONDS * 1000);
  }
  // Al volver a la app (el móvil la congela en segundo plano) se consulta enseguida
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && config.apiKey && Date.now() - Date.parse(status.lastPoll || 0) > 15000) loop();
  });

  function resetAll() {
    state = freshState(); saveState();
    snapshot = null; recentEvents = []; LS.set('events', []); cycle = 0; videoIds = []; channelInfo = null;
    status = { mode: 'idle', message: '', lastPoll: null };
  }

  window.Pulse = {
    on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    start() {
      fire('status', status);
      fire('history', recentEvents.slice(0, 30));
      loop();
    },
    config: () => ({ channel: config.channel, hasKey: Boolean(config.apiKey) }),
    connect(apiKey, channel) { config = { apiKey, channel }; LS.set('config', config); resetAll(); fire('history', []); loop(); },
    disconnect() { config = { apiKey: '', channel: '' }; LS.set('config', config); resetAll(); fire('history', []); loop(); },
  };
})();
