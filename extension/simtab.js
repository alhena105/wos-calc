"use strict";
// 시뮬레이터 탭 하나를 다시 쓴다(background.js 에서 돈다). 탭의 주소는 읽지 않는다 — 읽을 권한이 없고, 새로 받지도 않는다.
// 주소 대신 탭의 「불러오는 중」 신호를 센다. 시뮬레이터는 #wosr1= 값을 받자마자 주소에서 지우므로 한 번 보내면 신호가 꼭 둘이다(열기 + 지우기).
//   둘이었던 탭만 기억한다 = 값을 받아 간 탭. 로그인 화면이나 다른 페이지는 하나라서 기억하지 않는다
//   기억한 뒤 신호가 하나라도 오면 잊는다 = 사람이 그 탭을 다른 곳으로 옮겼거나 새로 고쳤다. 구별할 수 없으니 다시 쓰지 않고 새 탭을 연다
// 기억은 storage.session 에만 둔다 — 도우미를 닫거나 이 스크립트가 잠들어도 남고, 브라우저를 껐다 켜면 사라진다(탭 번호가 다른 탭의 것이 될 수 있다)
const SIM_QUIET = 1000, SIM_WAIT = 10000;         // 다 열린 뒤 신호를 더 기다리는 시간 · 다 열리기를 기다리는 한도(ms)
let simTab = null, simNav = null, simQueue = Promise.resolve();   // simTab = {id, base} · simNav = 지금 보내는 중 {to, id, seen:{탭: {loads, at}}, gone}
function simUpdated(id, ch) {
  if (simNav) {
    const s = simNav.seen[id] = simNav.seen[id] || { loads: 0, at: 0 };
    if (ch.status === "loading") s.loads++;
    if (ch.status === "complete" && !s.at) s.at = Date.now();
  } else if (simTab && simTab.id === id && ch.status === "loading") simKeep(null);
}
function simRemoved(id) { if (simNav && simNav.id === id) simNav.gone = true; if (simTab && simTab.id === id) simKeep(null); }
// 듣는 동안에는 아무 탭이나 열려도 이 스크립트가 깬다 — 기억한 탭이 있을 때만 듣는다. 깨어날 때는 먼저 듣고 나서 기억을 읽는다
function simListen(on) {
  const f = on ? "addListener" : "removeListener";
  chrome.tabs.onUpdated[f](onUpdated); chrome.tabs.onRemoved[f](onRemoved);
}
const onUpdated = (id, ch) => { if (simReady.done) simUpdated(id, ch); else simReady.then(() => simUpdated(id, ch)); };
const onRemoved = id => { if (simReady.done) simRemoved(id); else simReady.then(() => simRemoved(id)); };
function simKeep(t) { simTab = t; simListen(!!(t || simNav)); return chrome.storage.session.set({ simTab: t }).catch(() => {}); }
simListen(true);
const simReady = chrome.storage.session.get("simTab").catch(() => ({})).then(s => { simReady.done = true; simTab = s.simTab || null; if (!simTab) simListen(false); });

async function simFront(windowId) {
  const w = await chrome.windows.get(windowId);
  await chrome.windows.update(windowId, w.state === "minimized" ? { focused: true, state: "normal" } : { focused: true });
}
async function simOpen(to) {
  try { return await chrome.tabs.create({ url: to }); }
  catch (e) { return (await chrome.windows.create({ url: to })).tabs[0]; }   // 보통 창이 하나도 없다
}
// 보낸 탭이 조용해질 때까지 기다린다 → 신호의 수(다 안 열렸거나 닫혔으면 0)
async function simSettle(nav) {
  for (const t0 = Date.now(); Date.now() - t0 < SIM_WAIT && !nav.gone;) {
    const s = nav.seen[nav.id];
    if (s && s.at && Date.now() - s.at >= SIM_QUIET) return s.loads;
    await new Promise(r => setTimeout(r, 100));
  }
  return 0;
}
async function simGo(to, reply) {
  await simReady;
  const base = to.split("#")[0], old = simTab && simTab.base === base ? simTab.id : null, nav = simNav = { to, id: old, seen: {}, gone: false };
  try {
    simKeep(null);                                 // 보내다 이 스크립트가 꺼지면 잊은 채로 둔다
    let t = old == null ? null : await chrome.tabs.update(old, { url: to, active: true }).catch(() => null);
    const again = !!t;
    if (!t) { nav.gone = false; t = await simOpen(to); nav.id = t.id; }
    await simFront(t.windowId).catch(() => {});
    reply({ ok: true, again });
    let loads = await simSettle(nav);
    if (again && loads === 1) {                    // 열려 있던 화면이 새 값을 받아 가지 않았다 — 값이 사라지지 않게 새 탭으로 연다
      nav.seen = {}; nav.gone = false; t = await simOpen(to); nav.id = t.id; await simFront(t.windowId).catch(() => {});
      loads = await simSettle(nav);
    }
    simNav = null; simKeep(loads === 2 && !nav.gone ? { id: nav.id, base } : null);
  } catch (e) { simNav = null; simKeep(null); reply({ ok: false }); }
}
// 두 번 눌러도 탭은 하나다: 같은 값을 보내는 중이면 그대로 두고, 다른 값이면 앞의 것이 끝난 뒤 그 탭에 보낸다
let simLast = null;                                // 맨 뒤에 줄 선 것 {to, sent}
function simSend(to) {
  if (simLast && simLast.to === to) {
    if (simNav && simNav.to === to && simNav.id != null) chrome.tabs.get(simNav.id).then(t => simFront(t.windowId)).catch(() => {});   // 다시 누르느라 도우미가 앞에 와 있다
    return simLast.sent;
  }
  const me = simLast = { to }; me.sent = new Promise(reply => { simQueue = simQueue.then(() => simGo(to, reply)).then(() => { if (simLast === me) simLast = null; }); });
  return me.sent;
}
