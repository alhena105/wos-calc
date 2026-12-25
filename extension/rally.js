"use strict";
// 카랠 진행. 화면도 저장소도 모르는 함수만 있다. 시각 산수는 전부 calc/ (wos-calc SvS 엔진)가 한다.
//   st  엔진 상태(배치 + 진행 중인 집결 · 콜)
//   ui  {asks:[{rid, gid, why}], ords:{콜: {text, at:{리더:여는 시각}, fail}}, path:{콜: [{vs, base, land}]}, share:{상대 집결: 콜}, left:{우리 집결: {nm, by, q, foes}}, aim:{rid, cid}}
//       asks = 사람이 골라야 하는 상대 집결 · why: none 이어 둔 조 없음 / free 쓸 리더 없음 / late 이미 늦음 / full 콜 자리 없음
//       path = 콜이 겨눠 온 상대 순서 · base 는 그 상대 뒤로 잡은 첫 도착, land 는 다음 상대로 옮겨 가기 직전의 첫 도착(사람이 민 것 포함)
//       share = 새 콜 없이 이미 선 콜이 같이 받는 상대
//       left = 콜은 취소됐는데 리더가 이미 연 집결 · nm 취소한 상대 이름 · by 취소한 시각(한 번의 취소를 가리킨다 — 집결 번호는 다시 열면 재사용된다) · q 아직 안 물어본 것이면 true · foes 그 집결이 같이 받는 다른 상대
//       aim = 사람이 고른 것 · rid 취소할 상대 집결 · cid 조로 골랐을 때 그 콜 — 안 골랐으면 null

const newUi = () => ({ asks: [], ords: {}, path: {}, share: {}, left: {}, aim: null });
function makeState(plan, live, clock) {
  const l = live || {}, st = svsClean({ ...plan, rallies: l.rallies, calls: l.calls, log: l.log, clock });
  const ui = newUi();
  for (const a of Array.isArray(l.asks) ? l.asks : []) if (a && svsRally(st, a.rid)) ui.asks.push({ rid: a.rid, gid: svsGroup(st, a.gid) ? a.gid : null, why: a.why });
  for (const cl of st.calls) { const o = (l.ords || {})[cl.cid]; if (o && typeof o.text === "string" && o.at && typeof o.at === "object") ui.ords[cl.cid] = o; }
  const okStep = e => e && typeof e.vs === "string" && Number.isFinite(e.base) && Number.isFinite(e.land);
  for (const cl of st.calls) { const p = (l.path || {})[cl.cid]; if (Array.isArray(p) && p.every(okStep)) ui.path[cl.cid] = p; }
  for (const [rid, cid] of Object.entries(l.share || {})) if (svsRally(st, rid) && typeof cid === "string" && cid && svsCallOf(st, cid)) ui.share[rid] = cid;
  for (const [id, x] of Object.entries(l.left || {})) if (svsRally(st, id) && x && typeof x.nm === "string" && Number.isFinite(x.by) && Array.isArray(x.foes)) ui.left[id] = { nm: x.nm, by: x.by, q: !!x.q, foes: x.foes.filter(f => typeof f === "string" && svsRally(st, f)) };
  const a = l.aim, foe = a && st.rallies.some(r => r.side === "en" && r.id === a.rid), call = a && typeof a.cid === "string" && a.cid && svsCallOf(st, a.cid);
  if (foe || call) ui.aim = { rid: foe ? a.rid : null, cid: call ? a.cid : null };
  return { st, ui };
}
const liveOf = (st, ui) => ({ rallies: st.rallies, calls: st.calls, log: st.log, asks: ui.asks, ords: ui.ords, path: ui.path, share: ui.share, left: ui.left, aim: ui.aim });

const foesOf = st => svsLeads(st, "en");
const usableGroups = st => st.groups.filter(g => g.ids.length);
const openedOf = (st, cl, now) => svsSyncRows(st, now, cl.cid).filter(w => w.state === "done").length;
const foeCall = (st, rid) => st.calls.find(cl => cl.auto === rid) || null;
const startPath = (ui, cl, base) => { ui.path[cl.cid] = [{ vs: cl.vs, base, land: base }]; };
// 새 맨 뒤 상대로 옮겨 가는 콜 — 돌아올 자리를 적어 둔다. 옮겼으면 true
function moveOn(st, ui, cl) {
  const land = cl.land;
  if (!svsCallRekey(st, cl)) return false;
  const p = ui.path[cl.cid] || [];
  if (p.length) p[p.length - 1].land = land;
  ui.path[cl.cid] = p.concat([{ vs: cl.vs, base: cl.land, land: cl.land }]);
  return true;
}
const dropAsk = (ui, rid) => { ui.asks = ui.asks.filter(a => a.rid !== rid); };

// 상대가 집결을 걸었다 → 이어 둔 조로 콜을 세운다. 이미 집결 중인 상대면 null
function tapFoe(st, ui, id, now) {
  const r = svsTrigger(st, { city: id }, now);
  if (!r) return null;
  const moved = st.calls.filter(cl => moveOn(st, ui, cl)).map(cl => cl.cid), gid = svsEnemyGroup(st, id);
  return { rid: r.id, moved, ...assign(st, ui, r.id, gid && svsGroup(st, gid).ids.length ? gid : null, now) };
}
function assign(st, ui, rid, gid, now) {
  dropAsk(ui, rid); delete ui.share[rid];
  const ask = why => { ui.asks.push({ rid, gid: gid || null, why }); return { cl: null, ask: why }; };
  if (!gid) return ask("none");
  const has = svsGroupAims(st, gid, rid);
  if (has) { ui.share[rid] = has.cid; return { cl: null, has }; }             // 그 조가 이미 이 연집의 맨 뒤를 받는다
  const res = svsGroupCall(st, gid, "counter", now, rid);
  if (res.cl) { res.cl.auto = rid; startPath(ui, res.cl, res.cl.land); return { cl: res.cl, out: res.out }; }
  return ask(!res.ids.length ? "free" : !svsNextCid(st) ? "full" : "late");
}

// 이미 늦은 조 — 고를 수 있는 두 가지. delay = 전원을 몇 초 늦추면 되나 · keep/drop = 못 맞추는 리더를 뺀 나머지
function lateOf(st, ask, now) {
  const en = svsRally(st, ask.rid);
  if (!en || !svsGroup(st, ask.gid)) return null;
  const vs = svsRally(st, svsWaveLast(st, en.id)), land = svsCounterLand(st, vs), min = now + SVS_MIN_OPEN * SVS_MS;
  const slots = ids => svsCallSlots(land, ids.map(id => svsMarch(st, svsCity(st, id))), st.stagger).map((s, i) => ({ id: ids[i], open: s.open }));
  const ids = svsGroupFree(st, ask.gid, now).ids;
  if (!ids.length) return null;
  const worst = slots(ids).reduce((p, q) => q.open < p.open ? q : p);
  let keep = ids;                                // 한 명을 빼면 뒤 리더의 자리가 당겨지므로 다시 잰다
  for (let n = -1; n !== keep.length;) { n = keep.length; keep = slots(keep).filter(s => s.open >= min).map(s => s.id); }
  return { vs: vs.id, land, ids, worst: worst.id, over: (now - worst.open) / SVS_MS, delay: Math.max(0, Math.ceil((min - worst.open) / SVS_MS)), keep, drop: ids.filter(id => !keep.includes(id)) };
}
function goLate(st, ui, rid, mode, now) {
  const ask = ui.asks.find(a => a.rid === rid), x = ask && lateOf(st, ask, now);
  if (!x) return null;
  const ids = mode === "drop" ? x.keep : x.ids, land = x.land + (mode === "drop" ? 0 : x.delay * SVS_MS);
  const { pick, order } = st;                    // 고른 목록을 잠깐 빌려 쓴다(svsGroupCall 과 같은 방법)
  st.pick = ids.slice(); st.order = "manual";
  const cl = svsCallStart(st, land, now, { kind: "counter", vs: x.vs });
  st.pick = pick; st.order = order;
  if (cl) { cl.grp = ask.gid; cl.auto = rid; startPath(ui, cl, x.land); dropAsk(ui, rid); }
  return cl;
}

const itemOf = (cl, r) => cl.items.some(it => it.id === r.city && it.goal === r.goal);
// 잘못 눌렀다 · 상대가 취소했다 — 상대 집결과 그 콜을 지운다. 이미 연 우리 집결은 남기고 어떻게 됐는지 묻는다(ui.left)
function cancelFoe(st, ui, rid, now) {
  const hit = st.calls.filter(cl => cl.vs === rid && cl.auto !== rid && svsRally(st, cl.auto));
  const was = svsRally(st, rid) ? svsCounterLand(st, svsRally(st, rid)) : 0;
  const mine = foeCall(st, rid), nm = svsRally(st, rid) ? svsRallyNm(svsRally(st, rid)) : "";
  if (mine) {
    const foes = [...new Set([mine.vs, ...Object.keys(ui.share).filter(id => ui.share[id] === mine.cid)])].filter(id => id && id !== rid);
    for (const r of st.rallies) if (r.side === "us" && svsPhase(r, now) !== "landed" && itemOf(mine, r)) ui.left[r.id] = { nm, by: now, q: true, foes };
  }
  // 전에 남겨 둔 집결이 받던 상대까지 취소됐다 — 사정이 달라졌으니 다시 묻는다
  for (const x of Object.values(ui.left)) if (x.foes.includes(rid)) Object.assign(x, { nm, by: now, q: true, foes: x.foes.filter(id => id !== rid) });
  if (mine) { svsCallDrop(st, mine.cid); delete ui.ords[mine.cid]; delete ui.path[mine.cid]; }
  if (!svsCancel(st, rid)) return false;
  dropAsk(ui, rid); delete ui.share[rid];
  // 지운 집결 뒤로 옮겨 갔던 콜은 옮기기 전 자리로 돌려놓는다. 자리를 지금 다시 재면 그 사이 연 다른 조만큼 연집 간격이 끼어든다
  for (const cl of hit) {
    const p = ui.path[cl.cid] || [], top = p[p.length - 1], moved = cl.land - (top && top.vs === rid ? top.base : was);   // 옮긴 뒤에 사람이 민 만큼
    const rest = p.filter(e => e.vs !== rid && svsRally(st, e.vs)), back = rest[rest.length - 1], en = svsRally(st, back ? back.vs : cl.auto);
    cl.vs = en.id;
    if (st.rallies.some(r => cl.items.some(it => it.id === r.city && it.goal === r.goal))) { ui.path[cl.cid] = [{ vs: en.id, base: cl.land, land: cl.land }]; continue; }
    const base = back ? back.base : svsCounterLand(st, en);
    svsCallNudge(st, ((back ? back.land : base) + moved - cl.land) / SVS_MS, cl);
    ui.path[cl.cid] = back ? rest : [{ vs: en.id, base, land: base }];
    moveOn(st, ui, cl);
  }
  for (const k of Object.keys(ui.path)) ui.path[k] = ui.path[k].filter(e => e.vs !== rid);
  // 지운 콜이 같이 받던 상대는 받는 조가 없어졌다 — 다시 고르게 한다. 시간은 처음 누른 순간부터 그대로 센다
  for (const [id, cid] of Object.entries(ui.share)) {
    const r = svsRally(st, id), cl = svsCallOf(st, cid);
    if (cl && r && cl.land >= svsLand(r)) continue;
    delete ui.share[id];
    if (r && !(now >= svsLand(r))) ui.asks.push({ rid: id, gid: null, why: "none" });
  }
  return true;
}

// ── 고른 것 · 취소할 상대 ──
const runFoes = (st, now) => st.rallies.filter(r => r.side === "en" && svsPhase(r, now) !== "landed").sort((a, b) => b.t0 - a.t0);
// 콜이 받는 상대들 — 콜을 세운 상대가 맨 앞이다(그 상대를 취소해야 콜이 지워진다)
const callFoes = (st, ui, cl) => [...new Set([cl.auto, ...(ui.path[cl.cid] || []).map(e => e.vs), cl.vs, ...Object.keys(ui.share).filter(id => ui.share[id] === cl.cid)])].filter(id => id && svsRally(st, id));
// 상대를 받는 콜 — 그 상대 때문에 선 콜 먼저
const callFor = (st, ui, rid) => foeCall(st, rid) || (ui.share[rid] && svsCallOf(st, ui.share[rid])) || st.calls.find(cl => cl.vs === rid) || null;
const aimFoe = (st, ui, rid, now) => { if (runFoes(st, now).some(r => r.id === rid)) ui.aim = { rid, cid: null }; };
function aimCall(st, ui, cid, now) {
  const cl = svsCallOf(st, cid), run = runFoes(st, now).map(r => r.id);
  if (cl) ui.aim = { rid: callFoes(st, ui, cl).find(id => run.includes(id)) || null, cid };
}
// 고른 상대가 도착했거나 콜이 끝났으면 놓는다. 콜 이름과 집결 번호는 다시 쓰이므로 바로바로 지워야 엉뚱한 것을 가리키지 않는다
function keepAim(st, ui, now) {
  const a = ui.aim; if (!a) return;
  const rid = a.rid && runFoes(st, now).some(r => r.id === a.rid) ? a.rid : null, cid = a.cid && svsCallOf(st, a.cid) ? a.cid : null;
  if (rid !== a.rid && cid) aimCall(st, ui, cid, now); else ui.aim = rid || cid ? { rid, cid } : null;
}
// 취소 버튼이 지울 상대 — 고른 상대 · 안 골랐으면 가장 최근에 누른 상대
function undoTarget(st, ui, now) { const run = runFoes(st, now); return run.find(r => ui.aim && r.id === ui.aim.rid) || run[0] || null; }
const aimedCall = (st, ui) => ui.aim && ((ui.aim.cid && svsCallOf(st, ui.aim.cid)) || (ui.aim.rid && callFor(st, ui, ui.aim.rid))) || null;

// ── 콜 없이 남은 우리 집결 ──
// 도착하기 전이고 어느 콜에도 안 든 우리 집결. 진행 중인 콜의 집결은 여기 없으므로 여기서 풀리지 않는다(그건 ↶ 가 한다)
const strays = (st, now) => st.rallies.filter(r => r.side === "us" && r.city && svsPhase(r, now) !== "landed" && !st.calls.some(cl => itemOf(cl, r)));
// 그 집결이 같이 받는, 아직 오고 있는 상대 — 이 집결보다 먼저(같이) 닿는 것만
const alsoFoes = (st, ui, r, now) => (ui.left[r.id] ? ui.left[r.id].foes : [r.vs]).filter(id => { const e = id && svsRally(st, id); return e && svsPhase(e, now) !== "landed" && svsLand(e) <= svsLand(r); });
const strayRow = (st, ui, r, now) => ({ id: r.city, rid: r.id, name: svsRallyNm(r), wait: (svsLand(r) - now) / SVS_MS, foes: alsoFoes(st, ui, r, now) });
// 물어볼 것 — 가장 최근에 취소한 상대의 것 하나. 답을 안 해도 아무 일도 없고, 도착하면 저절로 사라진다
function questionOf(st, ui, now) {
  const open = strays(st, now).filter(r => ui.left[r.id] && ui.left[r.id].q), seq = r => ui.left[r.id].by;
  if (!open.length) return null;
  const last = open.reduce((a, b) => seq(b) > seq(a) ? b : a), { by, nm } = ui.left[last.id];
  const rows = open.filter(r => ui.left[r.id].by === by).map(r => strayRow(st, ui, r, now));
  return { by, nm, rows, foes: [...new Set(rows.flatMap(x => x.foes))] };
}
// 우리 집결도 취소됐다 → 그 리더를 바로 푼다. 사이에 낀 우리 도착이 사라지면 콜이 새 맨 뒤로 옮겨 갈 수 있다(상대를 누를 때와 같은 규칙) — 옮긴 콜을 돌려준다
function freeOwn(st, ui, rids, now) {
  const go = strays(st, now).filter(r => rids.includes(r.id));
  for (const r of go) { svsCancel(st, r.id); delete ui.left[r.id]; }
  return { names: go.map(svsRallyNm), moved: go.length ? st.calls.filter(cl => moveOn(st, ui, cl)).map(cl => cl.cid) : [] };
}
function answerOwn(st, ui, by, free, now) {
  const rids = Object.keys(ui.left).filter(id => ui.left[id].by === by && ui.left[id].q);
  if (free) return freeOwn(st, ui, rids, now);
  for (const id of rids) ui.left[id].q = false;
  return null;
}
// 고르는 화면에서 지금 못 쓰는 리더 — 그 조 사람 먼저, 콜 없이 남은 집결(풀 수 있음) 먼저. wait = 몇 초 뒤 풀리나
function busyOf(st, ui, ask, now) {
  const g = svsGroup(st, ask.gid), own = g ? g.ids : [], left = strays(st, now), out = [];
  for (const id of new Set([...own, ...st.groups.flatMap(x => x.ids)])) { const r = left.find(r => r.city === id); if (r) out.push(strayRow(st, ui, r, now)); }
  for (const id of own) {
    const cid = svsInCall(st, id, now), cl = cid && svsCallOf(st, cid), c = svsCity(st, id);
    if (!cl || !c || out.some(x => x.id === id)) continue;
    const it = cl.items.find(it => it.id === id), r = st.rallies.find(r => r.city === id && r.goal === it.goal);
    out.push({ id, rid: null, cid, name: svsNm(c), wait: ((r ? svsLand(r) : it.goal > now ? it.goal : svsSyncEnd(st, cl) + SVS_KEEP * SVS_MS) - now) / SVS_MS, foes: [] });
  }
  return out;
}
// 조에는 있는데 이 콜에 안 든 리더
function leftOut(st, cl) { const g = svsGroup(st, cl.grp); return g ? g.ids.filter(id => !cl.items.some(it => it.id === id)).map(id => svsCity(st, id)).filter(Boolean) : []; }

// 리더가 열었다 / 잘못 눌렀다
function markOpen(st, cid, id, now) {
  const cl = svsCallOf(st, cid), w = cl && svsSyncRows(st, now, cid).find(x => x.id === id);
  return w && w.state !== "done" ? svsTrigger(st, { city: id, goal: w.goal, vs: cl.vs && svsRally(st, cl.vs) ? cl.vs : null }, now) : null;
}
function unOpen(st, cid, id, now) {
  const w = svsCallOf(st, cid) && svsSyncRows(st, now, cid).find(x => x.id === id);
  return !!(w && w.done) && svsCancel(st, w.done);
}

// 아직 안 연 차례 — 모든 콜을 여는 시각 순으로. 「지금!」은 SVS_OPEN_GRACE 초 동안 남는다
function queueOf(st, now) {
  const q = [];
  for (const cl of st.calls) for (const w of svsSyncRows(st, now, cl.cid))
    if (w.state !== "done" && w.state !== "busy" && w.wait >= -SVS_OPEN_GRACE) q.push({ cid: cl.cid, id: w.id, name: svsNm(w), start: w.start, wait: w.wait });
  return q.sort((a, b) => a.start - b.start);
}
// 크게 보일 한 명 — 여는 시각이 된 사람 중 가장 최근 · 없으면 다음 사람
function heroOf(q) { const due = q.filter(x => x.wait <= 0); return due.length ? due[due.length - 1] : q[0] || null; }

// 오더. 「바뀜」 = 복사한 뒤 아직 안 연 리더의 여는 시각(초)이 달라졌다
const openSec = (st, w) => Math.floor((w.start + (st.clock || 0) * SVS_MS) / SVS_MS);
function orderOf(st, cid, now) {
  const at = {};
  for (const w of svsSyncRows(st, now, cid)) at[w.id] = openSec(st, w);
  return { text: svsOrderLine(st, now, cid), at };
}
function orderState(st, ui, cid, now) {
  const o = ui.ords[cid];
  if (!o) return "none";
  if (svsSyncRows(st, now, cid).some(w => w.state !== "done" && o.at[w.id] !== openSec(st, w))) return "changed";
  return o.fail ? "fail" : "ok";
}

// 시간이 지나 끝난 것을 치운다. 바뀌었으면 true
function sweep(st, ui, now) {
  const ch = svsExpire(st, now), n = ui.asks.length;
  ui.asks = ui.asks.filter(a => { const r = svsRally(st, a.rid); return r && svsPhase(r, now) !== "landed"; });
  for (const k of Object.keys(ui.ords)) if (!svsCallOf(st, k)) delete ui.ords[k];
  for (const k of Object.keys(ui.path)) if (!svsCallOf(st, k)) delete ui.path[k];
  for (const k of Object.keys(ui.share)) if (!svsRally(st, k)) delete ui.share[k];
  for (const k of Object.keys(ui.left)) { const r = svsRally(st, k); if (!r || svsPhase(r, now) === "landed") delete ui.left[k]; }
  return ch || ui.asks.length < n;
}
// prev 와 now 사이에 지난 소리 신호 — 5초 전부터 1초마다, 그리고 여는 순간
function cuesOf(st, prev, now) {
  if (!prev || now <= prev || now - prev > 3000) return [];
  const out = [];
  for (const cl of st.calls) for (const w of svsSyncRows(st, now, cl.cid))
    if (w.state !== "done" && w.state !== "busy") for (const c of [5, 4, 3, 2, 1, 0]) { const t = w.start - c * SVS_MS; if (prev < t && t <= now) out.push(c); }
  return out;
}
// 게임 시계가 정각 분(:00)일 때 눌렀다 → 시계 보정(초)
function clockFrom(now) { const m = 60000; return Math.round((Math.round(now / m) * m - now) / 100) / 10; }
