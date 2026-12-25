"use strict";
// 창 자리. 게임 창은 창의 종류와 위치만으로 찾는다 — 주소 · 제목은 읽지 않는다(읽을 권한도 없다).
// 도우미가 쓰는 자리 기록 = {left, top, width, height, scr:{l,t,w,h}} · scr 은 그 창이 있던 화면의 작업 영역

const GAP_EDGE = 32;                         // 게임 창 가장자리에서 띄우는 폭. 최대화한 창은 화면보다 8px 크다
const HELPER_OUT = { width: 396, height: 679 };   // 창 틀을 포함한 처음 크기 — 안쪽이 380×640 이 되게 helper.js 가 다시 맞춘다
const PIP_OUT = { width: 356, height: 262 };

function okBounds(b) { return !!b && [b.left, b.top, b.width, b.height].every(Number.isFinite) && b.left > -30000 && b.top > -30000 && b.width > 0; }
// 게임 창의 가운데가 그 화면 안인가
function onScreen(b, scr) {
  if (!okBounds(b) || !scr) return false;
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  return x >= scr.l && x < scr.l + scr.w && y >= scr.t && y < scr.t + scr.h;
}
const clampTo = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));

// 어디에 띄울까. game 이 없으면 지난번 자리(없으면 null = 브라우저가 정한다)
//   지난번 자리가 게임과 같은 화면이면 그대로 쓰고, 아니면 게임 창 안쪽(도우미 = 오른쪽 위 · 작은 창 = 오른쪽 아래)
function placeFor(kind, game, saved, size) {
  const fit = s => ({ left: clampTo(s.left, s.scr.l, Math.max(s.scr.l, s.scr.l + s.scr.w - size.width)), top: clampTo(s.top, s.scr.t, Math.max(s.scr.t, s.scr.t + s.scr.h - size.height)) });
  const keep = okBounds(saved) && saved.scr;
  if (!okBounds(game)) return keep ? fit(saved) : null;
  if (keep && onScreen(game, saved.scr)) return fit(saved);
  const left = game.left + game.width - size.width - GAP_EDGE;
  const top = kind === "pip" ? game.top + game.height - size.height - GAP_EDGE : game.top + GAP_EDGE + 32;
  return { left: Math.round(Math.max(game.left, left)), top: Math.round(Math.max(game.top, top)) };
}

// 게임 창 찾기. pressed = 확장 버튼을 누른 창의 id(단축키는 창을 알려 주지 않으므로 없다)
//   ① 버튼을 누른 창 ② 전에 버튼을 누른 앱 창 ③ 가장 최근에 쓴 앱 창 ④ 전에 버튼을 누른 보통 창
async function findGame(pressed) {
  const bounds = w => w && okBounds(w) ? { id: w.id, left: w.left, top: w.top, width: w.width, height: w.height } : null;
  const get = id => chrome.windows.get(id, { windowTypes: ["app", "normal"] }).catch(() => null);
  if (pressed != null) {
    const w = await get(pressed);
    if (w && !w.alwaysOnTop) { await chrome.storage.session.set({ gameWin: w.id }); return bounds(w); }
  }
  const id = (await chrome.storage.session.get("gameWin")).gameWin;
  const old = id != null ? await get(id) : null;
  if (old && old.type === "app") return bounds(old);
  const app = await chrome.windows.getLastFocused({ windowTypes: ["app"] }).catch(() => null);
  return bounds(app) || bounds(old);
}
