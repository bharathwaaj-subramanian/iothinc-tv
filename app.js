import { firebaseConfig, HOSTS, SITE_NAME } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, limit, where, serverTimestamp, Timestamp, deleteField } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = ms => ms ? new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const LBL = { live: 'Live now', upcoming: 'Upcoming', replay: 'Replay' };
const REACT = ['♥', '🔥', '👏', '😂'];
const status = t => { $('#status').textContent = t || ''; };
const okLink = u => typeof u === 'string' && /^https:\/\//.test(u);
function ytId(u) {
  try {
    const x = new URL(u);
    let id = null;
    if (x.hostname.endsWith('youtu.be')) id = x.pathname.slice(1);
    else if (x.hostname.endsWith('youtube.com')) {
      id = x.searchParams.get('v');
      const m = x.pathname.match(/\/(live|embed|shorts)\/([\w-]+)/);
      if (!id && m) id = m[2];
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch (e) { return null; }
}
const okVideo = p => typeof p === 'string' && /^videos\/[\w.-]+\.(m3u8|mp4)$/.test(p);
let hls = null;
function playVideo(scr, src) {
  if (hls) { hls.destroy(); hls = null; }
  const v = document.createElement('video');
  v.controls = true; v.playsInline = true; v.preload = 'metadata';
  scr.replaceChildren(v);
  if (src.endsWith('.m3u8') && !v.canPlayType('application/vnd.apple.mpegurl') && window.Hls && window.Hls.isSupported()) {
    hls = new window.Hls(); hls.loadSource(src); hls.attachMedia(v);
  } else v.src = src;
}
const rows = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const ms = t => t && t.toMillis ? t.toMillis() : (t || 0);
function ago(t) {
  if (!t) return 'just now';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 30) return Math.floor(s / 86400) + 'd ago';
  return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

$('#sitename').textContent = SITE_NAME;
document.title = SITE_NAME;

// ---------- state ----------
let me = null, myName = '', admin = false;
let shows = [], eps = [], cur = null, showSel = null, tab = 'chat';
let msgs = [], qs = [], polls = [], fans = {};
let epOffs = [], mainOffs = [], seenSent = {}, lastReact = 0;

const mine = f => (me && fans[me] && fans[me][f]) || {};
const count = (f, k) => Object.values(fans).filter(x => x && x[f] && x[f][k] !== undefined && x[f][k] !== false).length;

function fail(e) {
  console.error(e);
  status(e && e.code === 'permission-denied' ? 'You don’t have permission to do that.' : 'Something didn’t save. Try again.');
}
async function setFan(f, k, v) {
  if (!me) return;
  try { await setDoc(doc(db, 'fans', me), { [f]: { [k]: v === false ? deleteField() : v } }, { merge: true }); }
  catch (e) { fail(e); }
}
function ensureSeen() {
  if (cur && me && !mine('seen')[cur.id] && !seenSent[cur.id]) { seenSent[cur.id] = 1; setFan('seen', cur.id, true); }
}
function floatEmoji(e) {
  if (!REACT.includes(e)) return;
  const s = document.createElement('span');
  s.className = 'float'; s.textContent = e; s.style.left = (10 + Math.random() * 80) + '%';
  $('#screen').appendChild(s); setTimeout(() => s.remove(), 2500);
}

// ---------- sign in ----------
$('#signin').onclick = async () => {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, p); }
  catch (e) { $('#gatemsg').textContent = 'Sign-in didn’t finish. Allow pop-ups for this site and try again.'; }
};
$('#signout').onclick = () => signOut(auth);

onAuthStateChanged(auth, u => {
  stopAll();
  const email = (u && u.email || '').toLowerCase();
  const host = HOSTS.map(h => h.toLowerCase()).includes(email);
  const member = !!(u && u.emailVerified);
  $('#signout').hidden = !u;
  $('#who').hidden = !u;
  $('#who').textContent = u ? (u.displayName || email) : '';
  if (!member) {
    $('#gate').hidden = false; $('#app').hidden = true;
    $('#gatemsg').textContent = u ? 'That account’s email isn’t verified. Sign out and try another Google account.' : '';
    me = null; return;
  }
  me = u.uid; myName = u.displayName || email.split('@')[0]; admin = host;
  $('#gate').hidden = true; $('#app').hidden = false; $('#host').hidden = !admin;
  startMain();
});

function stopAll() { [...mainOffs, ...epOffs].forEach(f => f()); mainOffs = []; epOffs = []; cur = null; }

function startMain() {
  status('Loading…');
  const err = e => { fail(e); };
  mainOffs.push(onSnapshot(collection(db, 'shows'), s => {
    status('');
    shows = rows(s).sort((a, b) => (a.at || 0) - (b.at || 0));
    if (showSel && !shows.some(x => x.id === showSel)) showSel = null;
    renderShows(); renderEps(); renderHost(); renderStage();
  }, err));
  mainOffs.push(onSnapshot(collection(db, 'episodes'), s => {
    eps = rows(s);
    if (cur) cur = eps.find(x => x.id === cur.id) || null;
    pick(); renderHost();
  }, err));
  mainOffs.push(onSnapshot(collection(db, 'fans'), s => {
    const f = {}; s.docs.forEach(d => { f[d.id] = d.data(); }); fans = f;
    renderMeta(); renderShows(); if (tab !== 'chat') renderSide();
    ensureSeen();
  }, err));
}

// ---------- choosing an episode ----------
function pick() {
  const h = location.hash.replace(/^#ep-/, '');
  const e = (h && eps.find(x => x.id === h)) || (cur && eps.find(x => x.id === cur.id))
    || eps.find(x => x.status === 'live')
    || [...eps].filter(x => x.status === 'replay').sort((a, b) => (b.starts || 0) - (a.starts || 0))[0]
    || [...eps].sort((a, b) => (a.starts || 0) - (b.starts || 0))[0] || null;
  select(e, false);
}
function select(e, push) {
  const changed = (e && e.id) !== (cur && cur.id);
  cur = e;
  if (e && !showSel) showSel = e.show;
  if (push && e) history.replaceState(null, '', '#ep-' + e.id);
  if (changed) { subscribeEp(); ensureSeen(); }
  renderStage(); renderEps(); renderShows(); renderSide();
}
function subscribeEp() {
  epOffs.forEach(f => f()); epOffs = []; msgs = []; qs = []; polls = [];
  if (!cur) return;
  const id = cur.id, base = ['episodes', id];
  const live = fn => s => { if (cur && cur.id === id) fn(s); };
  epOffs.push(onSnapshot(query(collection(db, ...base, 'chat'), orderBy('at', 'desc'), limit(150)),
    live(s => { msgs = rows(s); if (tab === 'chat') renderSide(); }), fail));
  epOffs.push(onSnapshot(query(collection(db, ...base, 'qa'), orderBy('at'), limit(300)),
    live(s => { qs = rows(s); if (tab === 'qa') renderSide(); }), fail));
  epOffs.push(onSnapshot(query(collection(db, ...base, 'polls'), orderBy('at'), limit(50)),
    live(s => { polls = rows(s); if (tab === 'poll') renderSide(); }), fail));
  epOffs.push(onSnapshot(query(collection(db, ...base, 'reactions'), where('at', '>', Timestamp.now())),
    live(s => s.docChanges().forEach(c => {
      const d = c.doc.data();
      if (c.type === 'added' && d.uid !== me && !c.doc.metadata.hasPendingWrites) floatEmoji(d.e);
    })), () => {}));
}

// ---------- rendering ----------
function renderShows() {
  const el = $('#shows');
  if (!shows.length) { el.innerHTML = `<p class="muted">${admin ? 'No shows yet. Add your first one in Host controls below.' : 'No shows yet. Check back soon.'}</p>`; return; }
  el.innerHTML = shows.map(s => {
    const n = eps.filter(e => e.show === s.id).length;
    const live = eps.some(e => e.show === s.id && e.status === 'live');
    const f = count('follow', s.id), fol = !!mine('follow')[s.id];
    return `<button class="showc" data-s="${esc(s.id)}" aria-pressed="${s.id === showSel}">${live ? '<span class="pill live">● Live</span>' : ''}<h3>${esc(s.title)}</h3><span class="muted">${esc(s.tag || '')}</span><span class="muted">${n} episode${n === 1 ? '' : 's'} · ${f} follower${f === 1 ? '' : 's'}${fol ? ' · Following' : ''}</span></button>`;
  }).join('');
}

function renderEps() {
  const s = shows.find(x => x.id === showSel);
  $('#epsh').textContent = s ? 'Episodes · ' + s.title : 'Episodes';
  const list = eps.filter(e => !showSel || e.show === showSel).sort((a, b) => (a.n || 0) - (b.n || 0));
  $('#eps').innerHTML = list.length ? list.map(e => `<button class="ep" data-e="${esc(e.id)}" aria-current="${!!cur && e.id === cur.id}"><span class="n">${esc(e.n || '')}</span><span><b>${esc(e.title)}</b><small>${esc(when(e.starts))}</small></span><span class="pill ${e.status === 'live' ? 'live' : ''}">${esc(LBL[e.status] || '')}</span></button>`).join('')
    : '<p class="muted">No episodes in this show yet.</p>';
}

function renderStage() {
  const scr = $('#screen');
  if (!cur) {
    scr.dataset.v = '';
    scr.innerHTML = `<div class="poster"><p class="show">${esc(SITE_NAME)}</p><h2>${shows.length ? 'Nothing on air yet' : 'The channel is warming up'}</h2><p class="when">${admin ? 'Add a show and an episode in Host controls to get started.' : 'New shows will appear here.'}</p></div>`;
    renderMeta(); return;
  }
  const s = shows.find(x => x.id === cur.show);
  const id = ytId(cur.link);
  const own = okVideo(cur.video) && cur.status !== 'upcoming' ? cur.video : null;
  const key = own ? 'own:' + own : id && cur.status !== 'upcoming' ? id : 'poster:' + cur.id + cur.status + cur.title;
  if (scr.dataset.v !== key) {
    scr.dataset.v = key;
    if (!own && hls) { hls.destroy(); hls = null; }
    if (own) {
      playVideo(scr, own);
    } else if (id && cur.status !== 'upcoming') {
      scr.innerHTML = `<iframe src="https://www.youtube.com/embed/${id}?rel=0" title="${esc(cur.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    } else {
      const btn = okLink(cur.link) ? `<a class="watch" href="${esc(cur.link)}" target="_blank" rel="noopener">Open on YouTube ↗</a>` : '';
      scr.innerHTML = `<div class="poster"><p class="show">${esc(s ? s.title : '')}</p><h2>${esc(cur.title)}</h2><p class="when">${cur.status === 'upcoming' ? 'Starts ' + esc(when(cur.starts)) : 'Video coming soon'}</p>${btn}</div>`;
    }
  }
  renderMeta();
}

function renderMeta() {
  const meta = $('#meta');
  if (!cur) { meta.innerHTML = ''; return; }
  const s = shows.find(x => x.id === cur.show);
  const liked = !!mine('like')[cur.id], fol = !!mine('follow')[cur.show];
  const lc = count('like', cur.id), fc = count('follow', cur.show), vc = count('seen', cur.id);
  meta.innerHTML = `<div><span class="pill ${cur.status === 'live' ? 'live' : ''}">${esc(LBL[cur.status] || '')}</span></div>
    <h1>${esc(s ? s.title + ' · ' : '')}Ep ${esc(cur.n || '')}: ${esc(cur.title)}</h1>
    <div class="acts"><button data-like aria-pressed="${liked}">♥ ${lc} like${lc === 1 ? '' : 's'}</button><button data-follow aria-pressed="${fol}">${fol ? '✓ Following' : '+ Follow show'} · ${fc}</button><span class="pill">${vc} view${vc === 1 ? '' : 's'}</span></div>
    ${cur.about ? `<p>${esc(cur.about)}</p>` : ''}`;
}

function renderSide() {
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
  const feed = $('#feed');
  $('#compose').hidden = !cur || tab === 'poll';
  $('#react').hidden = !cur || tab !== 'chat';
  $('#newpoll').hidden = !(cur && tab === 'poll' && admin);
  $('#say').placeholder = tab === 'qa' ? 'Ask the host a question…' : 'Add a comment…';
  if (!cur) { feed.innerHTML = '<p class="empty">Pick an episode to join the conversation.</p>'; return; }
  const epPath = 'episodes/' + cur.id;

  if (tab === 'chat') {
    feed.innerHTML = msgs.length ? msgs.map(m => `<div class="cmt"><div class="cmt-h"><b>${esc(m.uid === me ? 'You' : m.name)}</b><span class="muted">${esc(ago(ms(m.at)))}</span>${admin ? `<button class="x" data-del="${epPath}/chat/${esc(m.id)}" aria-label="Delete comment">✕</button>` : ''}</div><p>${esc(m.text)}</p></div>`).join('')
      : '<p class="empty">No comments yet. Be the first!</p>';
  } else if (tab === 'qa') {
    const ups = q => count('up', q.id);
    const list = [...qs].sort((a, b) => (a.done - b.done) || (ups(b) - ups(a)) || (ms(a.at) - ms(b.at)));
    feed.innerHTML = list.length ? list.map(q => `<div class="q ${q.done ? 'done' : ''}">${esc(q.text)}<div class="row"><button class="up" data-up="${esc(q.id)}" aria-pressed="${!!mine('up')[q.id]}" aria-label="Upvote">▲ ${ups(q)}</button><span class="muted">${esc(q.uid === me ? 'You' : q.name)}</span>${q.done ? '<span class="pill">Answered</span>' : ''}${admin ? `${q.done ? '' : `<button class="x" data-done="${epPath}/qa/${esc(q.id)}">Mark answered</button>`}<button class="x" data-del="${epPath}/qa/${esc(q.id)}" aria-label="Delete question">✕</button>` : ''}</div></div>`).join('')
      : '<p class="empty">No questions yet. Ask the host anything about this episode.</p>';
  } else {
    const list = [...polls].sort((a, b) => (b.open - a.open) || (ms(b.at) - ms(a.at)));
    feed.innerHTML = list.length ? list.map(p => {
      const opts = p.opts || [], counts = opts.map(() => 0);
      let total = 0, my = null;
      for (const [u, f] of Object.entries(fans)) {
        const c = f && f.poll && f.poll[p.id];
        if (Number.isInteger(c) && c >= 0 && c < counts.length) { counts[c]++; total++; if (u === me) my = c; }
      }
      const res = !p.open || my !== null || admin;
      return `<div class="poll"><h3>${esc(p.q)}</h3><span class="muted">${p.open ? 'Open' : 'Closed'} · ${total} vote${total === 1 ? '' : 's'}</span>${opts.map((o, i) => {
        const pct = total ? Math.round(counts[i] / total * 100) : 0;
        return `<button class="opt ${my === i ? 'mine' : ''}" ${p.open ? `data-vote="${esc(p.id)}" data-i="${i}"` : 'disabled'}>${res ? `<i class="bar" style="width:${pct}%"></i>` : ''}<span>${esc(o)}${my === i ? ' (your vote)' : ''}</span>${res ? `<span>${pct}%</span>` : ''}</button>`;
      }).join('')}${admin ? `<div class="row"><button class="x" data-toggle="${esc(p.id)}">${p.open ? 'Close poll' : 'Reopen'}</button><button class="x" data-del="${epPath}/polls/${esc(p.id)}">Delete</button></div>` : ''}</div>`;
    }).join('') : `<p class="empty">${admin ? 'No polls yet. Start one below.' : 'No polls yet. The host will start one during the show.'}</p>`;
  }
}

function renderHost() {
  if (!admin) return;
  const sel = $('#es'), v = sel.value;
  sel.innerHTML = shows.map(s => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
  if (v) sel.value = v;
  $('#mgr').innerHTML = eps.length ? '<h3>Manage episodes</h3>' + [...eps].sort((a, b) => (b.starts || 0) - (a.starts || 0)).map(e => {
    const s = shows.find(x => x.id === e.show);
    return `<div class="r"><span><b>${esc(s ? s.title : '')}</b> · Ep ${esc(e.n || '')}: ${esc(e.title)}</span><select data-st="${esc(e.id)}" aria-label="Status">${['upcoming', 'live', 'replay'].map(k => `<option value="${k}" ${e.status === k ? 'selected' : ''}>${LBL[k]}</option>`).join('')}</select><button class="x" data-dele="${esc(e.id)}">Delete</button></div>`;
  }).join('') : '';
}

// ---------- actions ----------
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b || !me) return;
  if (b.dataset.t) { tab = b.dataset.t; renderSide(); return; }
  if (b.dataset.s) { showSel = b.dataset.s; renderShows(); renderEps(); return; }
  if (b.dataset.e) { select(eps.find(x => x.id === b.dataset.e), true); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (b.dataset.r) {
    const now = Date.now(); if (!cur || now - lastReact < 1000) return; lastReact = now;
    floatEmoji(b.dataset.r);
    addDoc(collection(db, 'episodes', cur.id, 'reactions'), { uid: me, e: b.dataset.r, at: serverTimestamp() }).catch(() => {});
    return;
  }
  if (b.hasAttribute('data-like') && cur) { setFan('like', cur.id, !mine('like')[cur.id]); return; }
  if (b.hasAttribute('data-follow') && cur) { setFan('follow', cur.show, !mine('follow')[cur.show]); return; }
  if (b.dataset.up) { setFan('up', b.dataset.up, !mine('up')[b.dataset.up]); return; }
  if (b.dataset.vote) { setFan('poll', b.dataset.vote, Number(b.dataset.i)); return; }
  try {
    if (b.dataset.del) { await deleteDoc(doc(db, b.dataset.del)); return; }
    if (b.dataset.done) { await updateDoc(doc(db, b.dataset.done), { done: true }); return; }
    if (b.dataset.toggle) { const p = polls.find(x => x.id === b.dataset.toggle); if (p) await updateDoc(doc(db, 'episodes', cur.id, 'polls', p.id), { open: !p.open }); return; }
    if (b.dataset.dele) {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Delete for good?'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Delete'; }, 4000); return; }
      await deleteDoc(doc(db, 'episodes', b.dataset.dele));
    }
  } catch (e) { fail(e); }
});

document.addEventListener('change', async ev => {
  const s = ev.target.closest('[data-st]'); if (!s) return;
  try { await updateDoc(doc(db, 'episodes', s.dataset.st), { status: s.value }); } catch (e) { fail(e); }
});

$('#compose').addEventListener('submit', async ev => {
  ev.preventDefault();
  const inp = $('#say'), text = inp.value.trim().slice(0, tab === 'qa' ? 300 : 500);
  if (!text || !cur || !me) return;
  inp.value = '';
  try {
    if (tab === 'qa') await addDoc(collection(db, 'episodes', cur.id, 'qa'), { uid: me, name: myName.slice(0, 80), text, at: serverTimestamp(), done: false });
    else await addDoc(collection(db, 'episodes', cur.id, 'chat'), { uid: me, name: myName.slice(0, 80), text, at: serverTimestamp() });
  } catch (e) { inp.value = text; fail(e); }
});

$('#newpoll').addEventListener('submit', async ev => {
  ev.preventDefault();
  const q = $('#pq').value.trim(), opts = $('#po').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 6);
  if (!q || opts.length < 2) { status('A poll needs a question and at least two options.'); return; }
  try { await addDoc(collection(db, 'episodes', cur.id, 'polls'), { q, opts, open: true, at: serverTimestamp() }); $('#pq').value = ''; $('#po').value = ''; } catch (e) { fail(e); }
});

$('#fshow').addEventListener('submit', async ev => {
  ev.preventDefault();
  const title = $('#st').value.trim(); if (!title) return;
  try { const r = await addDoc(collection(db, 'shows'), { title, tag: $('#sg').value.trim(), at: Date.now() }); $('#st').value = ''; $('#sg').value = ''; showSel = r.id; } catch (e) { fail(e); }
});

$('#fep').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#epmsg'), show = $('#es').value, title = $('#et').value.trim();
  if (!show) { msg.textContent = 'Add a show first.'; return; }
  if (!title) return;
  const link = $('#el').value.trim();
  if (link && !okLink(link)) { msg.textContent = 'The link must start with https://'; return; }
  if (link && !ytId(link)) { msg.textContent = 'That doesn’t look like a YouTube link. It will show as a button instead of playing here.'; }
  const video = $('#ev').value.trim();
  if (video && !okVideo(video)) { msg.textContent = 'A site video looks like videos/name.m3u8 or videos/name.mp4'; return; }
  const d = $('#ed').value, n = Number($('#en').value) || 1;
  try {
    await addDoc(collection(db, 'episodes'), { show, n, title, about: $('#ea').value.trim(), status: $('#ez').value, starts: d ? new Date(d).getTime() : Date.now(), link, video, at: Date.now() });
    msg.textContent = 'Episode added.';
    $('#et').value = ''; $('#ea').value = ''; $('#el').value = ''; $('#ev').value = ''; $('#en').value = String(n + 1);
    showSel = show; renderShows(); renderEps();
  } catch (e) { msg.textContent = 'Couldn’t add the episode.'; fail(e); }
});

window.addEventListener('hashchange', () => {
  const h = location.hash.replace(/^#ep-/, ''); const e = eps.find(x => x.id === h); if (e) select(e, false);
});
