"use strict";
importScripts("place.js", "simtab.js");
const PAGE = chrome.runtime.getURL("helper.html");

async function helper() {
  const c = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  const h = c.find(x => (x.documentUrl || "").split("#")[0] === PAGE);
  if (h) return h;
  // 방금 만든 창은 주소가 아직 안 잡혀 위에서 안 보인다 — 만든 창의 번호로 한 번 더 찾는다(창이 둘이면 진행 상태가 갈린다)
  const id = (await chrome.storage.session.get("helperWin")).helperWin;
  const w = id != null ? await chrome.windows.get(id).catch(() => null) : null;
  return w && { windowId: w.id };
}
// 화면 한 장. 게임 창에서 확장 버튼이나 Ctrl+Shift+2 를 누른 그 순간에만 찍는다(activeTab).
// 저장하지 않는다 — 도우미가 가져가면(또는 30초 뒤) 지운다
let shot = null;
async function capture(tab, quiet) {
  const w = tab && await chrome.windows.get(tab.windowId).catch(() => null), h = await helper();
  if (!w || w.alwaysOnTop || (h && h.windowId === w.id)) return { quiet, fail: "game window not pressed" };   // 도우미 · 작은 창에서 누름
  try { return { quiet, png: await chrome.tabs.captureVisibleTab(w.id, { format: "png" }) }; }
  catch (e) { return { quiet, fail: String(e.message || e) }; }
}
function shoot(tab, quiet) { const s = shot = capture(tab, quiet); setTimeout(() => { if (shot === s) shot = null; }, 30000); return s; }
chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (m.kind === "sim") { simSend(m.to).then(reply); return true; }
  if (m.kind !== "take") return;
  const s = shot; shot = null;
  if (!s) { reply(null); return; }
  s.then(reply); return true;
});
// read: "" 열기만 · "quiet" 버튼(표가 있으면 읽는다) · "now" 단축키(리포트 탭으로 간다)
async function open(pressed, read) {
  const h = await helper(), own = h && h.windowId === pressed;
  const game = await findGame(own ? null : pressed);
  if (h) {
    await chrome.runtime.sendMessage({ kind: "game", game, read }).catch(() => {});   // 다른 화면에 있으면 도우미가 스스로 게임 화면으로 옮긴다
    return chrome.windows.update(h.windowId, { focused: true, state: "normal" });
  }
  const place = (await chrome.storage.local.get("place")).place || {};
  const at = placeFor("helper", game, place.helper, HELPER_OUT) || {}, tag = (game ? "" : "nogame") + (read === "now" ? "read" : "");
  const make = o => chrome.windows.create({ url: PAGE + (tag && "#" + tag), type: "popup", ...HELPER_OUT, ...o });
  const w = await make(at).catch(() => make({}));   // 지난번 화면이 없어졌으면 자리를 빼고 연다
  await chrome.storage.session.set({ helperWin: w.id });
}
// 빠르게 두 번 눌러도 창은 하나다
let busy = Promise.resolve();
const queue = (pressed, read) => { busy = busy.then(() => open(pressed, read)).catch(e => console.warn(e)); };
chrome.action.onClicked.addListener(tab => { if (tab) shoot(tab, true); queue(tab ? tab.windowId : null, tab ? "quiet" : ""); });
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === "open") queue(null, "");
  if (cmd === "report") { shoot(tab, false); queue(tab ? tab.windowId : null, "now"); }
});
