"use strict";
// 카랠 진행. 화면도 저장소도 모르는 함수만 있다. 시각 산수는 전부 calc/ (wos-calc SvS 엔진)가 한다.
//   st  엔진 상태(배치 + 진행 중인 집결 · 콜)
//   ui  {asks:[{rid, gid, why}], ords:{콜: {text, at:{리더:여는 시각}, fail}}}
//       asks = 사람이 골라야 하는 상대 집결 · why: none 이어 둔 조 없음 / free 쓸 리더 없음 / late 이미 늦음 / full 콜 자리 없음

const newUi = () => ({ asks: [], ords: {} });
function makeState(plan, live, clock) {
  const l = live || {}, st = svsClean({ ...plan, rallies: l.rallies, calls: l.calls, log: l.log, clock });
  const ui = newUi();
  for (const a of Array.isArray(l.asks) ? l.asks : []) if (a && svsRally(st, a.rid)) ui.asks.push({ rid: a.rid, gid: svsGroup(st, a.gid) ? a.gid : null, why: a.why });
  for (const cl of st.calls) { const o = (l.ords || {})[cl.cid]; if (o && typeof o.text === "string" && o.at && typeof o.at === "object") ui.ords[cl.cid] = o; }
  return { st, ui };
}
const liveOf = (st, ui) => ({ rallies: st.rallies, calls: st.calls, log: st.log, asks: ui.asks, ords: ui.ords });

const foesOf = st => svsLeads(st, "en");
const usableGroups = st => st.groups.filter(g => g.ids.length);
const openedOf = (st, cl, now) => svsSyncRows(st, now, cl.cid).filter(w => w.state === "done").length;
const foeCall = (st, rid) => st.calls.find(cl => cl.auto === rid) || null;
const dropAsk = (ui, rid) => { ui.asks = ui.asks.filter(a => a.rid !== rid); };

// 상대가 집결을 걸었다 → 이어 둔 조로 콜을 세운다. 이미 집결 중인 상대면 null
function tapFoe(st, ui, id, now) {
  const r = svsTrigger(st, { city: id }, now);
  if (!r) return null;
  const moved = svsRekeyAll(st), gid = svsEnemyGroup(st, id);
  return { rid: r.id, moved, ...assign(st, ui, r.id, gid && svsGroup(st, gid).ids.length ? gid : null, now) };
}
function assign(st, ui, rid, gid, now) {
  dropAsk(ui, rid);
  const ask = why => { ui.asks.push({ rid, gid: gid || null, why }); return { cl: null, ask: why }; };
  if (!gid) return ask("none");
  const has = svsGroupAims(st, gid, rid);
  if (has) return { cl: null, has };             // 그 조가 이미 이 연집의 맨 뒤를 받는다
  const res = svsGroupCall(st, gid, "counter", now, rid);
  if (res.cl) { res.cl.auto = rid; return { cl: res.cl, out: res.out }; }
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
  if (cl) { cl.grp = ask.gid; cl.auto = rid; dropAsk(ui, rid); }
  return cl;
}

// 잘못 눌렀다 — 상대 집결과 그 콜을 지운다. 이미 연 우리 집결은 실제로 일어난 일이라 남긴다
function cancelFoe(st, ui, rid) {
  const hit = st.calls.filter(cl => cl.vs === rid && cl.auto !== rid && svsRally(st, cl.auto));
  const was = svsRally(st, rid) ? svsCounterLand(st, svsRally(st, rid)) : 0;
  const mine = foeCall(st, rid);
  if (mine) { svsCallDrop(st, mine.cid); delete ui.ords[mine.cid]; }
  if (!svsCancel(st, rid)) return false;
  dropAsk(ui, rid);
  for (const cl of hit) {                        // 지운 집결 뒤로 옮겨 갔던 콜은 원래 상대에게 돌려놓는다
    const en = svsRally(st, cl.auto), opened = st.rallies.some(r => cl.items.some(it => it.id === r.city && it.goal === r.goal));
    cl.vs = en.id;
    if (!opened) { svsCallNudge(st, (svsCounterLand(st, en) - was) / SVS_MS, cl); svsCallRekey(st, cl); }
  }
  return true;
}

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
