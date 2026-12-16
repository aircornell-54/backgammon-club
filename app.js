import { api } from './data.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const die = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return 1 + (a[0] % 6); };
const KIND = { single: 'single', gammon: 'gammon', backgammon: 'backgammon', declined: 'double passed', resign: 'resignation' };

let me = null, myEmail = '', authName = '', admin = false;
let rooms = [], room = null, unsubs = [], editing = null;
const S = { players: [], games: new Map(), results: [], chat: [], loaded: false };
let view = 'rooms', gid = null, L = null, busy = false;
const rp = p => 'rooms/' + room + '/' + p;

function nm(id) { const p = S.players.find(x => x.id === id); return (p && p.name) || 'Player'; }
function say(t) { const m = $('msg'); m.textContent = t || ''; m.hidden = !t; }
const errMsg = e => (e && (e.code || e.message)) || '';

// ---------- routing ----------
const SECTIONS = ['vAuth', 'vRooms', 'vLobby', 'vGame', 'vStand', 'vRules'];
function show(id) { SECTIONS.forEach(s => $(s).hidden = s !== id); }
function route() {
  if (!me) { show('vAuth'); $('nav').hidden = true; return; }
  const [r, a, b] = location.hash.slice(1).split('/');
  if (!r) { view = 'rooms'; enterRoom(null); }
  else {
    enterRoom(r);
    view = a === 'g' && b ? 'game' : a === 'standings' ? 'standings' : a === 'rules' ? 'rules' : 'lobby';
    gid = view === 'game' ? b : null;
  }
  show({ rooms: 'vRooms', lobby: 'vLobby', game: 'vGame', standings: 'vStand', rules: 'vRules' }[view]);
  $('nav').hidden = !room;
  $('tRooms').setAttribute('aria-current', false);
  $('tLobby').setAttribute('aria-current', view === 'lobby' || view === 'game');
  $('tStand').setAttribute('aria-current', view === 'standings');
  $('tRules').setAttribute('aria-current', view === 'rules');
  const rm = rooms.find(x => x.id === room);
  $('title').textContent = rm ? rm.name : 'Backgammon club';
  render();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  const v = b.dataset.v;
  location.hash = v === 'rooms' ? '' : room + (v === 'lobby' ? '' : '/' + v);
});
window.addEventListener('hashchange', route);
$('back').onclick = () => { location.hash = room; };
const go = (g) => { location.hash = room + '/g/' + g; };

function ask(text) {
  return new Promise(res => {
    const d = $('dlg'); $('dlgT').textContent = text;
    $('dlgY').onclick = () => { d.close(); res(true); };
    $('dlgN').onclick = () => { d.close(); res(false); };
    d.showModal();
  });
}

// ---------- rooms ----------
function renderRooms() {
  $('rlist').innerHTML = rooms.length ? rooms.map(r => '<div class="gi" style="cursor:default"><span><b>' + esc(r.name) + '</b></span><span class="mute">' + r.members.length + ' players</span><span class="row"><button class="b" data-open="' + esc(r.id) + '">Open</button>' + (admin && r.owner === me ? '<button class="b alt" data-edit="' + esc(r.id) + '">Edit players</button>' : '') + '</span></div>').join('')
    : '<p class="mute">You are not in any rooms yet. Ask the club owner to add ' + esc(myEmail) + '.</p>';
  $('rAdmin').hidden = !admin;
}
$('rlist').addEventListener('click', e => {
  const o = e.target.closest('[data-open]'); if (o) { location.hash = o.dataset.open; return; }
  const ed = e.target.closest('[data-edit]');
  if (ed) {
    const r = rooms.find(x => x.id === ed.dataset.edit); editing = r.id;
    $('rName').value = r.name; $('rMem').value = r.members.join('\n');
    $('rfTitle').textContent = 'Edit ' + r.name; $('rSave').textContent = 'Save changes'; $('rCancel').hidden = false;
    $('rName').focus();
  }
});
function resetRoomForm() { editing = null; $('rForm').reset(); $('rfTitle').textContent = 'Create a room'; $('rSave').textContent = 'Create room'; $('rCancel').hidden = true; }
$('rCancel').onclick = resetRoomForm;
$('rForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('rName').value.trim();
  const members = [...new Set($('rMem').value.split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)))];
  if (!members.includes(myEmail)) members.push(myEmail);
  if (!name) return;
  try {
    if (editing) await api.update('rooms/' + editing, { name, members });
    else await api.set('rooms/' + api.newId('rooms'), { name, members, owner: me, createdAt: Date.now() });
    say(''); resetRoomForm();
  } catch (err) { say('Could not save the room. ' + errMsg(err)); }
});

function enterRoom(r) {
  if (r === room) return;
  unsubs.forEach(u => u()); unsubs = [];
  room = r; L = null;
  Object.assign(S, { players: [], games: new Map(), results: [], chat: [], loaded: false });
  if (!r) return;
  let joined = false;
  const fail = what => e => say('Could not load ' + what + '. You may not be on this room\'s list. ' + errMsg(e));
  unsubs.push(api.watch(rp('players'), snap => {
    S.players = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    if (!snap.metadata.fromCache && !joined && !S.players.some(p => p.id === me)) {
      joined = true;
      api.set(rp('players/' + me), { name: authName || myEmail.split('@')[0], joinedAt: Date.now() }).catch(fail('your player entry'));
    }
    render();
  }, fail('players')));
  unsubs.push(api.watch(rp('games'), snap => {
    S.games = new Map(snap.docs.map(d => [d.id, { id: d.id, ...JSON.parse(JSON.stringify(d.data())) }]));
    S.loaded = true; render();
  }, fail('games')));
  unsubs.push(api.watch(rp('results'), snap => { S.results = snap.docs.map(d => d.data()); render(); }, fail('results')));
  unsubs.push(api.watch(rp('chat'), snap => { S.chat = snap.docs.map(d => ({ id: d.id, ...d.data() })).reverse(); renderChat(); }, fail('chat'), { order: 'at', limit: 200 }));
}

// ---------- chat ----------
function chatHtml(id) {
  return '<div class="mute" style="font-weight:600">Room chat</div><div class="msgs" id="' + id + 'M"></div><form data-chat><input maxlength="500" placeholder="Say something" aria-label="Chat message" autocomplete="off"><button class="b">Send</button></form>';
}
$('chatL').innerHTML = chatHtml('chatL'); $('chatG').innerHTML = chatHtml('chatG');
let seenChat = 0;
function renderChat() {
  const fmt = t => { const d = new Date(t); const today = new Date().toDateString() === d.toDateString(); return (today ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ') + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  const html = S.chat.length ? S.chat.map(m => '<div class="m"><b>' + esc(nm(m.uid)) + '</b><span class="t">' + esc(fmt(m.at)) + '</span><br>' + esc(m.text) + '</div>').join('') : '<p class="mute">No messages yet.</p>';
  for (const id of ['chatLM', 'chatGM']) {
    const box = $(id); const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.innerHTML = html; if (atEnd || S.chat.length !== seenChat) box.scrollTop = box.scrollHeight;
  }
  seenChat = S.chat.length;
}
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-chat]'); if (!f) return;
  e.preventDefault();
  const inp = f.querySelector('input'); const text = inp.value.trim().slice(0, 500);
  if (!text || !room) return;
  inp.value = '';
  try { await api.add(rp('chat'), { uid: me, text, at: Date.now() }); }
  catch (err) { inp.value = text; say('Message did not send. ' + errMsg(err)); }
});

// ---------- render ----------
function render() {
  if (!me) return;
  if (view === 'rooms') renderRooms();
  if (view === 'lobby') renderLobby();
  if (view === 'game') renderGame();
  if (view === 'standings') renderStand();
  if (room) renderChat();
  const mine = [...S.games.values()].filter(g => g.status === 'active' && actor(g) === me).length;
  document.title = (mine ? '(' + mine + ') ' : '') + 'Backgammon club';
}
function actor(g) {
  if (g.status !== 'active') return null;
  if (g.phase === 'doubled') return g[BG.opp(g.turn)];
  if (g.phase === 'gameover') return null;
  return g[g.turn];
}
function modeLabel(g) { return g.mode === 'single' ? 'Single game' : 'Match to ' + g.matchTo; }
function gameRow(g) {
  const a = actor(g);
  let tag = '';
  if (g.status === 'active') tag = a === me ? '<span class="tag turn">Your turn</span>' : g.phase === 'gameover' ? '<span class="tag">Between games</span>' : '<span class="tag">' + esc(nm(a)) + ' to play</span>';
  else tag = '<span class="tag">' + esc(nm(g.winner)) + ' won</span>';
  const sc = g.mode === 'single' ? '' : ' · ' + g.score.w + ' to ' + g.score.b;
  return '<button class="gi" data-g="' + esc(g.id) + '"><span><b>' + esc(nm(g.w)) + '</b> vs <b>' + esc(nm(g.b)) + '</b></span><span class="mute">' + esc(modeLabel(g)) + sc + '</span>' + tag + '</button>';
}
function renderLobby() {
  const sel = $('nOpp'), cur = sel.value;
  const others = S.players.filter(p => p.id !== me);
  sel.innerHTML = others.length ? others.map(p => '<option value="' + esc(p.id) + '">' + esc(nm(p.id)) + '</option>').join('') : '<option value="">Nobody else yet</option>';
  if (cur) sel.value = cur;
  $('nGo').disabled = !others.length;
  if (document.activeElement !== $('myName')) $('myName').value = (S.players.find(p => p.id === me) || {}).name || '';
  const gs = [...S.games.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const act = gs.filter(g => g.status === 'active').sort((a, b) => (actor(b) === me) - (actor(a) === me));
  $('active').innerHTML = act.length ? act.map(gameRow).join('') : '<p class="mute">' + (S.loaded ? 'No games in progress. Challenge someone above.' : 'Loading…') + '</p>';
  const dn = gs.filter(g => g.status !== 'active').slice(0, 30);
  $('done').innerHTML = dn.length ? dn.map(gameRow).join('') : '<p class="mute">Nothing finished yet.</p>';
}
$('nameSave').onclick = async () => {
  const n = $('myName').value.trim().slice(0, 30); if (!n) return;
  const p = S.players.find(x => x.id === me) || {};
  try { await api.set(rp('players/' + me), { name: n, joinedAt: p.joinedAt || Date.now() }); } catch (e) { say('Name did not save. ' + errMsg(e)); }
};
document.addEventListener('click', e => { const b = e.target.closest('.gi[data-g]'); if (b) go(b.dataset.g); });

// ---------- new game ----------
function openingRoll(g) {
  let a, b;
  do { a = die(); b = die(); } while (a === b);
  g.turn = a > b ? 'w' : 'b';
  g.dice = [a, b]; g.phase = 'move';
  g.log.push({ t: 'open', w: a, b: b, c: g.turn, n: g.gameNo });
}
$('nGo').onclick = async () => {
  const opp = $('nOpp').value; if (!opp || busy) return;
  const m = $('nMode').value;
  const iw = die() <= 3;
  const id = api.newId(rp('games'));
  const g = {
    mode: m === 'single' ? 'single' : 'match', matchTo: m === 'single' ? 1 : +m,
    w: iw ? me : opp, b: iw ? opp : me, players: [me, opp], createdBy: me, createdAt: Date.now(), updatedAt: Date.now(),
    status: 'active', score: { w: 0, b: 0 }, gameNo: 1, crawford: false, crawfordDone: false,
    pos: BG.start(), cube: 1, cubeOwner: null, games: [], log: [], winner: null
  };
  openingRoll(g);
  busy = true;
  try { await api.set(rp('games/' + id), g); go(id); }
  catch (e) { say('Could not create the game. ' + errMsg(e)); }
  busy = false;
};

// ---------- game logic ----------
async function save(g) {
  if (busy) return false;
  busy = true;
  g.updatedAt = Date.now();
  if (g.log.length > 400) g.log = g.log.slice(-400);
  const id = g.id; const body = { ...g }; delete body.id;
  try { await api.set(rp('games/' + id), body); return true; }
  catch (e) { say('That move did not save. Check your connection and try again. ' + (e && e.message || '')); return false; }
  finally { busy = false; }
}
const copy = g => JSON.parse(JSON.stringify(g));

async function writeResult(g, extra) {
  try { await api.set(rp('results/' + g.id), extra); } catch (e) { say('Result did not save to standings. ' + (e && e.message || '')); }
}

function endGame(g, winner, kind, mult) {
  const loser = BG.opp(winner);
  const pts = g.mode === 'single' ? 1 : g.cube * mult;
  g.score[winner] += pts;
  g.games.push({ n: g.gameNo, winner, kind, pts });
  g.log.push({ t: 'end', c: winner, kind, pts, n: g.gameNo });
  g.dice = [];
  let res = null;
  if (g.mode === 'single') {
    g.status = 'done'; g.phase = 'done'; g.winner = g[winner];
    res = { type: 'single', winner: g[winner], loser: g[loser], kind, at: Date.now() };
  } else if (g.score[winner] >= g.matchTo) {
    g.status = 'done'; g.phase = 'done'; g.winner = g[winner];
    res = { type: 'match', matchTo: g.matchTo, winner: g[winner], loser: g[loser], ws: g.score[winner], ls: g.score[loser], at: Date.now() };
  } else g.phase = 'gameover';
  return res;
}
async function commit(g, res) {
  if (await save(g)) { if (res) await writeResult(g, res); }
}

async function doRoll() {
  const g = copy(cur());
  const a = die(), b = die();
  g.dice = [a, b]; g.phase = 'move';
  g.log.push({ t: 'roll', c: g.turn, d: [a, b] });
  await commit(g);
}
async function doDouble() {
  const g = copy(cur());
  g.phase = 'doubled';
  g.log.push({ t: 'dbl', c: g.turn, v: g.cube * 2 });
  await commit(g);
}
async function doTake() {
  const g = copy(cur());
  g.cube *= 2; g.cubeOwner = BG.opp(g.turn); g.phase = 'roll';
  g.log.push({ t: 'take', c: BG.opp(g.turn), v: g.cube });
  await commit(g);
}
async function doPass() {
  const g = copy(cur());
  g.log.push({ t: 'pass', c: BG.opp(g.turn) });
  const res = endGame(g, g.turn, 'declined', 1);
  await commit(g, res);
}
async function doResign() {
  const g = cur(); const myc = g.w === me ? 'w' : 'b';
  const v = g.mode === 'single' ? 'this game' : (g.cube + (g.cube > 1 ? ' points' : ' point'));
  if (!await ask('Resign and give up ' + v + '?')) return;
  const h = copy(cur());
  const res = endGame(h, BG.opp(myc), 'resign', 1);
  await commit(h, res);
}
async function doNext() {
  const g = copy(cur());
  g.gameNo++; g.pos = BG.start(); g.cube = 1; g.cubeOwner = null;
  const near = g.score.w === g.matchTo - 1 || g.score.b === g.matchTo - 1;
  if (!g.crawfordDone && near) { g.crawford = true; g.crawfordDone = true; } else g.crawford = false;
  openingRoll(g);
  await commit(g);
}
async function doConfirm() {
  const g = copy(cur());
  const c = g.turn;
  g.pos = L.pos;
  g.log.push({ t: 'move', c, d: g.dice, s: L.steps.map(m => [m.from, m.to, m.hit ? 1 : 0]) });
  g.dice = [];
  let res = null;
  if (g.pos.off[c] === 15) { const r = BG.result(g.pos, c); res = endGame(g, c, r.kind, r.mult); }
  else { g.turn = BG.opp(c); g.phase = 'roll'; }
  await commit(g, res);
}

function cur() { return S.games.get(gid); }

function localState(g) {
  const key = g.id + '|' + g.updatedAt + '|' + g.phase;
  if (L && L.key === key) return L;
  L = null;
  if (g.status === 'active' && g.phase === 'move' && g[g.turn] === me) {
    const dice = g.dice[0] === g.dice[1] ? [g.dice[0], g.dice[0], g.dice[0], g.dice[0]] : g.dice.slice();
    const { seqs, max } = BG.sequences(g.pos, g.turn, dice);
    L = { key, pos: g.pos, base: g.pos, steps: [], seqs, all: seqs, max, sel: null, dice };
  }
  return L;
}
function nextSteps() {
  const k = L.steps.length, out = [];
  for (const s of L.seqs) {
    const m = s[k]; if (!m) continue;
    const f = out.find(o => o.from === m.from && o.to === m.to);
    if (!f) out.push(m); else if (m.d < f.d) { out[out.indexOf(f)] = m; }
  }
  return out;
}
function usedDice() { return L ? L.steps.map(s => s.d) : []; }

function clickSpot(spot) {
  if (!L || L.steps.length >= L.max) return;
  const ns = nextSteps();
  const same = (a, b) => String(a) === String(b);
  if (L.sel !== null) {
    const m = ns.find(o => same(o.from, L.sel) && same(o.to, spot));
    if (m) {
      const g = cur(); const r = BG.apply(L.pos, g.turn, m);
      L.pos = r.pos; L.steps.push({ ...m, hit: r.hit });
      const k = L.steps.length - 1;
      L.seqs = L.seqs.filter(s => s[k] && same(s[k].from, m.from) && same(s[k].to, m.to) && s[k].d === m.d);
      L.sel = null;
      const nx = L.steps.length < L.max ? nextSteps() : [];
      const srcs = [...new Set(nx.map(o => String(o.from)))];
      if (srcs.length === 1 && srcs[0] === 'bar') L.sel = 'bar';
      renderGame(); return;
    }
  }
  if (ns.some(o => same(o.from, spot))) L.sel = same(L.sel, spot) ? null : (spot === 'bar' ? 'bar' : +spot);
  else L.sel = null;
  renderGame();
}
function undo() { if (!L) return; L.pos = L.base; L.steps = []; L.seqs = L.all; L.sel = null; renderGame(); }

// ---------- board drawing ----------
const PW = 52, X0 = 16, XR = 368, TOP = 16, BOT = 524, PH = 205, R = 23;
function px(pn) {
  if (pn <= 6) return { x: XR + (6 - pn) * PW, top: false };
  if (pn <= 12) return { x: X0 + (12 - pn) * PW, top: false };
  if (pn <= 18) return { x: X0 + (pn - 13) * PW, top: true };
  return { x: XR + (pn - 19) * PW, top: true };
}
function checker(cx, cy, c, extra) {
  const f = c === 'w' ? '#f4ead6' : '#1f1a17', s = c === 'w' ? '#b9a57f' : '#000';
  return '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + f + '" stroke="' + s + '" stroke-width="2"' + (extra || '') + '/><circle cx="' + cx + '" cy="' + cy + '" r="' + (R - 7) + '" fill="none" stroke="' + s + '" stroke-opacity=".35"/>';
}
function dieSvg(x, y, v, c, used) {
  const f = c === 'w' ? '#f8f1e3' : '#2a221d', d = c === 'w' ? '#1f1a17' : '#f4ead6';
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  return '<g opacity="' + (used ? .35 : 1) + '"><rect x="' + (x - 20) + '" y="' + (y - 20) + '" width="40" height="40" rx="8" fill="' + f + '" stroke="#0006"/>' + P[v].map(([a, b]) => '<circle cx="' + (x + a * 11) + '" cy="' + (y + b * 11) + '" r="4" fill="' + d + '"/>').join('') + '</g>';
}
function drawBoard(g) {
  const myc = g.b === me ? 'b' : 'w';
  const pnOf = i => myc === 'w' ? i + 1 : 24 - i;
  const pos = L ? L.pos : g.pos;
  const ns = L && L.steps.length < L.max ? nextSteps() : [];
  const srcs = new Set(ns.map(o => String(o.from)));
  const tg = new Set(L && L.sel !== null ? ns.filter(o => String(o.from) === String(L.sel)).map(o => String(o.to)) : []);
  let s = '<rect x="0" y="0" width="800" height="540" rx="14" fill="var(--wood)"/>';
  s += '<rect x="' + X0 + '" y="' + TOP + '" width="312" height="508" fill="var(--felt)"/><rect x="' + XR + '" y="' + TOP + '" width="312" height="508" fill="var(--felt)"/>';
  s += '<rect x="328" y="' + TOP + '" width="40" height="508" fill="var(--wood2)"/>';
  s += '<rect x="696" y="' + TOP + '" width="88" height="508" rx="6" fill="#3d2414"/>';
  let hits = '';
  for (let i = 0; i < 24; i++) {
    const pn = pnOf(i), { x, top } = px(pn);
    const col = pn % 2 ? 'var(--pa)' : 'var(--pb)';
    const tip = top ? TOP + PH : BOT - PH, base = top ? TOP : BOT;
    const isT = tg.has(String(i));
    s += '<polygon points="' + (x + 2) + ',' + base + ' ' + (x + PW - 2) + ',' + base + ' ' + (x + PW / 2) + ',' + tip + '" fill="' + col + '"' + (isT ? ' stroke="#f2b632" stroke-width="5"' : '') + '/>';
    s += '<text x="' + (x + PW / 2) + '" y="' + (top ? TOP + PH + 18 : BOT - PH - 8) + '" font-size="12" text-anchor="middle" fill="#5a3720" opacity=".7">' + pn + '</text>';
    const n = Math.abs(pos.b[i]), c = pos.b[i] > 0 ? 'w' : 'b';
    const shown = Math.min(n, 5);
    for (let k = 0; k < shown; k++) {
      const cy = top ? TOP + R + 1 + k * (2 * R - 2) : BOT - R - 1 - k * (2 * R - 2);
      const hl = k === shown - 1 && srcs.has(String(i)) ? (String(L.sel) === String(i) ? ' style="stroke:#f2b632;stroke-width:5"' : ' style="stroke:#f2b632;stroke-width:2.5"') : '';
      s += checker(x + PW / 2, cy, c, hl);
      if (k === 4 && n > 5) s += '<text x="' + (x + PW / 2) + '" y="' + (cy + 6) + '" font-size="17" font-weight="800" text-anchor="middle" fill="' + (c === 'w' ? '#1f1a17' : '#f4ead6') + '">' + n + '</text>';
    }
    hits += '<rect data-s="' + i + '" x="' + x + '" y="' + (top ? TOP : BOT - 254) + '" width="' + PW + '" height="254" fill="transparent" style="cursor:pointer"/>';
  }
  // bar: opponent top, me bottom
  const oc = BG.opp(myc);
  [[oc, true], [myc, false]].forEach(([c, top]) => {
    const n = pos.bar[c];
    for (let k = 0; k < Math.min(n, 4); k++) {
      const cy = top ? 200 - k * 30 : 340 + k * 30;
      const hl = !top && srcs.has('bar') ? (L.sel === 'bar' ? ' style="stroke:#f2b632;stroke-width:5"' : ' style="stroke:#f2b632;stroke-width:2.5"') : '';
      s += checker(348, cy, c, hl);
    }
    if (n > 4) s += '<text x="348" y="' + (top ? 120 : 470) + '" font-size="16" font-weight="800" text-anchor="middle" fill="#f6ead8">' + n + '</text>';
  });
  hits += '<rect data-s="bar" x="328" y="' + TOP + '" width="40" height="508" fill="transparent" style="cursor:pointer"/>';
  // tray
  [[oc, true], [myc, false]].forEach(([c, top]) => {
    const n = pos.off[c];
    for (let k = 0; k < n; k++) {
      const y = top ? TOP + 8 + k * 13 : BOT - 18 - k * 13;
      s += '<rect x="706" y="' + y + '" width="68" height="10" rx="3" fill="' + (c === 'w' ? '#f4ead6' : '#1f1a17') + '" stroke="#0007"/>';
    }
  });
  if (tg.has('off')) s += '<rect x="698" y="' + (TOP + 254) + '" width="84" height="252" rx="6" fill="none" stroke="#f2b632" stroke-width="5"/>';
  hits += '<rect data-s="off" x="696" y="' + TOP + '" width="88" height="508" fill="transparent" style="cursor:pointer"/>';
  // cube
  if (g.mode === 'match') {
    const cy = g.cubeOwner === null ? 270 : (g.cubeOwner === myc ? 470 : 70);
    const cx = g.cubeOwner === null ? 740 : 740;
    const v = g.cubeOwner === null && g.cube === 1 ? 64 : g.cube;
    s += '<rect x="' + (cx - 21) + '" y="' + (cy - 21) + '" width="42" height="42" rx="7" fill="#fbf7ee" stroke="#0008" stroke-width="1.5"' + (g.crawford ? ' opacity=".35"' : '') + '/><text x="' + cx + '" y="' + (cy + 7) + '" font-size="19" font-weight="800" text-anchor="middle" fill="#1f1a17">' + v + '</text>';
  }
  // dice
  if (g.dice && g.dice.length && g.status === 'active') {
    if (g.phase === 'move' && g.log.length && g.log[g.log.length - 1].t === 'open') {
      s += dieSvg(498, 270, g.dice[0], 'w') + dieSvg(548, 270, g.dice[1], 'b');
    } else {
      const c = g.turn, used = usedDice().slice();
      const list = g.dice[0] === g.dice[1] ? [g.dice[0], g.dice[0], g.dice[0], g.dice[0]] : g.dice;
      list.forEach((v, k) => { const ui = used.indexOf(v); if (ui > -1) used.splice(ui, 1); const x = (c === myc ? 498 : 146) + (k - (list.length - 1) / 2) * 48; s += dieSvg(x + 26, 270, v, c, ui > -1); });
    }
  }
  $('board').innerHTML = s + hits;
}
$('board').addEventListener('click', e => { const r = e.target.closest('[data-s]'); if (r) clickSpot(r.dataset.s); });

function logLine(g, e) {
  const who = c => esc(nm(g[c]));
  const sp = (x, c) => x === 'bar' ? 'bar' : x === 'off' ? 'off' : (c === 'w' ? x + 1 : 24 - x);
  switch (e.t) {
    case 'open': return '<b>Game ' + e.n + '.</b> Opening roll ' + e.w + ' and ' + e.b + '. ' + who(e.c) + ' starts.';
    case 'roll': return who(e.c) + ' rolls ' + e.d.join(' ') + '.';
    case 'move': return who(e.c) + ' plays ' + (e.s.length ? e.s.map(([f, t, h]) => sp(f, e.c) + '/' + sp(t, e.c) + (h ? '*' : '')).join(' ') : 'nothing (no legal move)') + '.';
    case 'dbl': return who(e.c) + ' doubles to ' + e.v + '.';
    case 'take': return who(e.c) + ' takes.';
    case 'pass': return who(e.c) + ' passes.';
    case 'end': return '<b>' + who(e.c) + ' wins game ' + e.n + '</b> by ' + KIND[e.kind] + (g.mode === 'match' ? ', ' + e.pts + (e.pts > 1 ? ' points' : ' point') : '') + '.';
  }
  return '';
}

function renderGame() {
  const g = cur();
  if (!g) { $('status').textContent = S.loaded ? 'Game not found.' : 'Loading game…'; $('actions').innerHTML = ''; $('board').innerHTML = ''; return; }
  localState(g);
  drawBoard(g);
  const myc = g.w === me ? 'w' : g.b === me ? 'b' : null;
  const pv = myc ? [BG.opp(myc), myc] : ['b', 'w'];
  $('players').innerHTML = pv.map(c => '<div class="pl"><span><span class="dot" style="background:' + (c === 'w' ? '#f4ead6' : '#1f1a17') + '"></span>' + esc(nm(g[c])) + (g[c] === me ? ' (you)' : '') + '</span><span class="mute">' + BG.pips(L && c === g.turn ? L.pos : g.pos, c) + ' pips</span>' + (g.mode === 'match' ? '<span class="score">' + g.score[c] + '</span>' : '') + '</div>').join('<hr style="border:0;border-top:1px solid var(--line);margin:10px 0">') +
    '<div class="mute" style="margin-top:8px">' + esc(modeLabel(g)) + (g.mode === 'match' ? ' · game ' + g.gameNo + (g.crawford ? ' · Crawford game, no doubling' : '') : '') + '</div>';
  const A = [], who = c => esc(nm(g[c]));
  let st = '';
  const turnMe = g[g.turn] === me;
  if (g.status !== 'active') {
    st = esc(nm(g.winner)) + ' won' + (g.mode === 'match' ? ' the match ' + Math.max(g.score.w, g.score.b) + ' to ' + Math.min(g.score.w, g.score.b) : '') + '.';
  } else if (g.phase === 'gameover') {
    const lg = g.games[g.games.length - 1];
    st = who(lg.winner) + ' won game ' + lg.n + ' (' + lg.pts + (lg.pts > 1 ? ' points' : ' point') + '). Score ' + g.score.w + ' to ' + g.score.b + '.';
    if (myc) A.push(['Start next game', doNext]);
  } else if (g.phase === 'doubled') {
    const resp = BG.opp(g.turn);
    if (g[resp] === me) { st = who(g.turn) + ' doubles to ' + g.cube * 2 + '. Take or pass?'; A.push(['Take', doTake], ['Pass', doPass, 1]); }
    else st = 'Waiting for ' + who(resp) + ' to answer your double.';
  } else if (g.phase === 'roll') {
    if (turnMe) {
      st = 'Your turn. Roll the dice.';
      A.push(['Roll', doRoll]);
      const canD = g.mode === 'match' && !g.crawford && (g.cubeOwner === null || g.cubeOwner === myc) && g.cube < 64;
      if (canD) A.push(['Double to ' + g.cube * 2, doDouble, 1]);
    } else st = who(g.turn) + ' to roll.';
  } else if (g.phase === 'move') {
    if (turnMe && L) {
      if (L.max === 0) { st = 'You rolled ' + g.dice.join(' and ') + '. No legal moves.'; A.push(['Pass turn', doConfirm]); }
      else if (L.steps.length >= L.max) { st = 'Move done. Confirm it or undo.'; A.push(['Confirm move', doConfirm]); A.push(['Undo', undo, 1]); }
      else { st = 'You rolled ' + g.dice.join(' and ') + '. ' + (L.sel === null ? 'Tap a checker to move.' : 'Tap where it goes.'); if (L.steps.length) A.push(['Undo', undo, 1]); }
    } else st = who(g.turn) + ' is moving (' + g.dice.join(' and ') + ').';
  }
  if (g.status === 'active' && myc && g.phase !== 'gameover') A.push(['Resign', doResign, 1]);
  if (!myc) st += ' You are watching.';
  $('status').innerHTML = st;
  const box = $('actions'); box.innerHTML = '';
  if (myc) A.forEach(([t, fn, alt]) => { const b = document.createElement('button'); b.className = 'b' + (alt ? ' alt' : ''); b.textContent = t; b.onclick = fn; box.appendChild(b); });
  $('log').innerHTML = g.log.slice(-60).reverse().map(e => '<div>' + logLine(g, e) + '</div>').join('');
}

// ---------- standings ----------
function tally() {
  const T = {}, H = {};
  const t = id => T[id] || (T[id] = { sw: 0, sl: 0, mw: 0, ml: 0, gm: 0 });
  const h = (a, b) => { H[a] = H[a] || {}; return H[a][b] || (H[a][b] = { sw: 0, sl: 0, mw: 0, ml: 0 }); };
  for (const r of S.results) {
    if (!r.winner || !r.loser) continue;
    if (r.type === 'single') { t(r.winner).sw++; t(r.loser).sl++; h(r.winner, r.loser).sw++; h(r.loser, r.winner).sl++; if (r.kind === 'gammon' || r.kind === 'backgammon') t(r.winner).gm++; }
    if (r.type === 'match') { t(r.winner).mw++; t(r.loser).ml++; h(r.winner, r.loser).mw++; h(r.loser, r.winner).ml++; }
  }
  return { T, H };
}
const pct = (w, l) => w + l ? Math.round(100 * w / (w + l)) + '%' : '';
function renderStand() {
  const { T, H } = tally();
  const ids = [...new Set([...S.players.map(p => p.id), ...Object.keys(T)])];
  ids.sort((a, b) => { const x = T[a] || {}, y = T[b] || {}; return ((y.mw || 0) * 3 + (y.sw || 0)) - ((x.mw || 0) * 3 + (x.sw || 0)); });
  $('stTable').innerHTML = '<thead><tr><th>Player</th><th>Single games won</th><th>Lost</th><th>Win rate</th><th>Matches won</th><th>Lost</th><th>Win rate</th></tr></thead><tbody>' +
    (ids.length ? ids.map(id => { const x = T[id] || { sw: 0, sl: 0, mw: 0, ml: 0 }; return '<tr><td class="big">' + esc(nm(id)) + (id === me ? ' (you)' : '') + '</td><td>' + x.sw + '</td><td>' + x.sl + '</td><td>' + pct(x.sw, x.sl) + '</td><td>' + x.mw + '</td><td>' + x.ml + '</td><td>' + pct(x.mw, x.ml) + '</td></tr>'; }).join('') : '<tr><td colspan="7" class="mute">No results yet.</td></tr>') + '</tbody>';
  const sel = $('hPick'), cv = sel.value || me;
  sel.innerHTML = ids.map(id => '<option value="' + esc(id) + '">' + esc(nm(id)) + '</option>').join('');
  if (ids.includes(cv)) sel.value = cv;
  const p = sel.value, rows = H[p] || {};
  const opps = Object.keys(rows);
  $('hTable').innerHTML = '<thead><tr><th>Against</th><th>Single games won</th><th>Lost</th><th>Matches won</th><th>Lost</th></tr></thead><tbody>' +
    (opps.length ? opps.map(o => { const x = rows[o]; return '<tr><td class="big">' + esc(nm(o)) + '</td><td>' + x.sw + '</td><td>' + x.sl + '</td><td>' + x.mw + '</td><td>' + x.ml + '</td></tr>'; }).join('') : '<tr><td colspan="5" class="mute">No finished games for this player yet.</td></tr>') + '</tbody>';
}
$('hPick').onchange = renderStand;

// ---------- auth and boot ----------
let roomsUnsub = null;
$('gBtn').onclick = async () => { try { await api.google(); } catch (e) { say('Google sign in did not finish. ' + errMsg(e)); } };
$('lForm').addEventListener('submit', async e => {
  e.preventDefault();
  const em = $('lEmail').value.trim().toLowerCase();
  try { await api.sendLink(em); say('Check ' + em + ' for a sign in link. Open it on this device.'); }
  catch (err) { say('Could not send the link. ' + errMsg(err)); }
});
function whoBar() {
  $('who').innerHTML = me ? esc(myEmail) + ' <button id="soBtn">Sign out</button>' : '';
  if (me) $('soBtn').onclick = () => api.signOut();
}
(async () => {
  if (!api.configured) { show('vAuth'); say('This site is not connected to its database yet. Paste your Firebase settings into firebase-config.js.'); return; }
  if (api.isLink()) {
    let em = api.savedEmail();
    if (!em) { show('vAuth'); say('Type the email you asked for the link with, then press Email me a link again, or open the link on the device you asked from.'); }
    else { try { await api.finishLink(em); } catch (e) { say('That sign in link did not work. It may be old. Ask for a new one. ' + errMsg(e)); } }
  }
  api.onAuth(async u => {
    if (roomsUnsub) { roomsUnsub(); roomsUnsub = null; }
    me = u && u.uid; myEmail = u ? u.email : ''; authName = u ? u.name : '';
    enterRoom(null); whoBar();
    if (!me) { route(); return; }
    say('');
    admin = await api.isAdmin(myEmail);
    roomsUnsub = api.watchRooms(myEmail, snap => {
      rooms = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      route();
    }, e => say('Could not load your rooms. ' + errMsg(e)));
    route();
  });
})();
