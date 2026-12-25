"use strict";
importScripts("place.js");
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
async function open(pressed) {
  const h = await helper();
  const game = await findGame(h && h.windowId === pressed ? null : pressed);
  if (h) {
    await chrome.runtime.sendMessage({ kind: "game", game }).catch(() => {});   // 다른 화면에 있으면 도우미가 스스로 게임 화면으로 옮긴다
    return chrome.windows.update(h.windowId, { focused: true, state: "normal" });
  }
  const place = (await chrome.storage.local.get("place")).place || {};
  const at = placeFor("helper", game, place.helper, HELPER_OUT) || {};
  const make = o => chrome.windows.create({ url: PAGE + (game ? "" : "#nogame"), type: "popup", ...HELPER_OUT, ...o });
  const w = await make(at).catch(() => make({}));   // 지난번 화면이 없어졌으면 자리를 빼고 연다
  await chrome.storage.session.set({ helperWin: w.id });
}
// 빠르게 두 번 눌러도 창은 하나다
let busy = Promise.resolve();
const queue = pressed => { busy = busy.then(() => open(pressed)).catch(e => console.warn(e)); };
chrome.action.onClicked.addListener(tab => queue(tab ? tab.windowId : null));
chrome.commands.onCommand.addListener(cmd => { if (cmd === "open") queue(null); });
