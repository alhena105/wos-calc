"use strict";
// 리포트 탭. 그림 한 장을 받아 다른 스레드(ocr-worker.js)에서 읽는다. 그림과 결과는 이 창의 메모리에만 있고 창을 닫으면 사라진다.
// rep = {s:"idle"|"read"|"done"|"fail", …} · cells[i] = {v, why, draft} (한 줄에 왼쪽 · 오른쪽 차례)
let rep = { s: "idle" }, reader = null, ours = null, peek = false;
const SIM = "http://localhost:3001/ko";
const simOk = s => /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?(\/\S*)?$/.test(s);
const left12 = () => rep.cells.filter(c => c.why).length;
let repNote = null;                               // 새로 읽을 때 앞 리포트의 안내만 지운다(카랠 경고는 둔다)
const rsay = (text, sec) => { say(text, sec); repNote = note; };
const f1 = v => v.toFixed(1);

function stopRead() { if (reader) reader.terminate(); reader = null; }
// quiet = 확장 버튼으로 연 경우. 화면에 표가 없어도 아무 말 하지 않고 보던 탭에 둔다
function startRead(src, quiet) {
  stopRead();
  const before = rep, silent = quiet && view !== "p", t0 = performance.now();
  if (!silent) { rep = { s: "read" }; ours = null; peek = false; if (note && note === repNote) note = null; }
  const w = reader = new Worker("ocr-worker.js"), end = r => { if (reader !== w) return; stopRead(); if (silent && !r.cells) { rep = before; return; } rep = { ...r, blob: rep.blob, sec: (performance.now() - t0) / 1000 }; peek = false; draw(); };
  let blob = null;
  w.onerror = e => end({ s: "fail", why: "error", text: e.message });
  w.onmessage = e => {
    const m = e.data;
    if (m.step === "image") { blob = m.blob; if (!silent) rep.blob = blob; }
    else if (m.step === "found") { if (silent) { rep = { s: "read", blob }; ours = null; peek = false; if (!st.calls.length && !ui.asks.length && !questionOf(st, ui, clockNow())) tab("p"); } }
    else if (m.fail) end({ s: "fail", why: m.fail, size: m.size, rows: m.rows, pitch: m.pitch, text: m.text });
    else end({ s: "done", cells: m.done.cells.map(c => ({ ...c, draft: c.v == null ? "" : f1(c.v) })), troops: m.done.troops, at: m.done.at });
  };
  w.postMessage(src);
  draw();
}
// 게임 창에서 누른 단축키 · 버튼이 찍어 둔 그림을 background.js 에서 받아 온다(한 번만 준다)
async function takeShot(now) {
  if (now) { stopRead(); rep = { s: "read" }; ours = null; tab("p"); }
  const p = await chrome.runtime.sendMessage({ kind: "take" }).catch(() => null);
  if (!p) { if (now) { rep = { s: "fail", why: "perm" }; draw(); } return; }
  if (p.fail) { if (!p.quiet || view === "p") { stopRead(); rep = { s: "fail", why: "perm", text: p.fail }; tab("p"); } return; }
  if (!p.quiet && view !== "p") tab("p");
  startRead({ png: p.png }, p.quiet);
}
function pasteImage(e) {
  const f = [...(e.clipboardData ? e.clipboardData.items : [])].find(x => x.kind === "file" && x.type.startsWith("image/"));
  if (!f) return;
  e.preventDefault(); tab("p"); startRead({ blob: f.getAsFile() });
}

const KEYS = (n = 2) => `<span class="keys"><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>${n}</kbd></span>`;
const PASTE = `<p class="sm mut">캡처한 그림이 있으면 이 창에서 <kbd>Ctrl</kbd>+<kbd>V</kbd></p>`;
const seeBtn = () => rep.blob ? btn("peek", "", peek ? "그림 닫기" : "읽은 그림 보기") : "";
function failHtml() {
  const h = rep.size && rep.pitch ? Math.ceil(rep.size.h * RP_MIN_PITCH / rep.pitch / 10) * 10 : 0;
  const [icon, title, body] = {
    none: ["🔍", "속성 버프 표를 못 찾았습니다", `<ol><li>리포트에서 <b>속성 버프</b>까지 내렸는지</li><li>게임 안의 다른 창이 표를 가리지 않는지</li><li>12줄이 한 화면에 다 보이는지</li></ol><p>확인하고 게임 창에서 ${KEYS()}</p>`],
    part: ["↕", `표가 ${rep.rows}줄만 보입니다`, `<p>방패병 공격력부터 궁병 HP까지<br><b>12줄이 다 보이게</b> 맞추고<br>게임 창에서 ${KEYS()}</p>`],
    order: ["↕", "표의 줄 순서를 확인하지 못했습니다", `<p>12줄이 가려지지 않고 다 보이게 맞추고<br>게임 창에서 ${KEYS()}</p>`],
    small: ["🔍", "글자가 작아 믿고 읽을 수 없습니다", `<p>게임 창을 키우고 다시 누르세요.${h ? `<br>지금 그림은 높이 ${rep.size.h}픽셀이고,<br><b>${h}픽셀 이상</b>이어야 합니다.` : ""}</p>`],
    perm: ["🔒", "화면을 읽을 권한이 아직 없습니다", `<p>브라우저는 <b>게임 창에서 직접 누른 때만</b><br>화면 읽기를 허락합니다.</p><ol><li>게임 창을 한 번 클릭</li><li>${KEYS()} 누르기</li></ol><p class="sm">단축키가 안 먹으면 게임 창 제목 줄의<br>확장 버튼에서 WOS 도우미를 누르세요.</p>`],
    missing: ["📦", "글자 인식 파일이 없습니다", `<p>이 폴더의 <b>ocr</b> 안에 있어야 할 파일이 없습니다.<br>저장소 폴더에서 아래를 한 번 실행하세요.</p><p class="ord cmd">node tools/fetch-ocr.mjs</p><p class="sm">카랠과 조이너는 그대로 쓸 수 있습니다.</p>`],
  }[rep.why] || ["⚠", "그림을 읽지 못했습니다", `<p>다시 한 번 눌러 보세요.</p>${rep.text ? `<p class="sm mut">${esc(rep.text.slice(0, 160))}</p>` : ""}`];
  return `<div class="mid"><div class="g">${icon}</div><h3>${title}</h3>${body}${seeBtn()}${["missing", "perm"].includes(rep.why) ? "" : PASTE}</div>`;
}
function cellHtml2(i) {
  const c = rep.cells[i], r = RP_ROWS[i >> 1];
  if (!c.why) return `<td class="n">${f1(c.v)}</td>`;
  const why = { unread: "읽지 못했습니다", differ: "두 번 읽은 값이 다릅니다", faint: "글자가 흐립니다", color: "값과 글자 색(초록 = 높은 쪽)이 어긋납니다" }[c.why];
  return `<td class="n ask"><input data-i="${i}" inputmode="decimal" maxlength="7" title="${why}" aria-label="${r.t} ${r.s} ${i % 2 ? "오른쪽" : "왼쪽"} — ${why}">${btn("cellok", i, "✓", "xs warn", 'title="이 값이 맞음" aria-label="이 값이 맞음"')}</td>`;
}
// ours = 우리 쪽(0 왼쪽 · 1 오른쪽 · null 모름). 모르면 왼쪽 − 오른쪽
function diffs() { const a = ours || 0; return RP_ROWS.map((r, i) => { const x = rep.cells[i * 2 + a], y = rep.cells[i * 2 + 1 - a]; return x.why || y.why ? null : Math.round((x.v - y.v) * 10) / 10; }); }
const sgn1 = v => (v > 0 ? "+" : v < 0 ? "−" : "") + f1(Math.abs(v));
function doneHtml() {
  const n = left12(), a = ours || 0, d = diffs(), head = ours == null ? ["왼쪽", "오른쪽"] : ["우리", "상대"], side = (v, t) => btn("ours", v, t, "s" + (ours === v ? " pri" : ""), `aria-pressed="${ours === v}"`);
  const low = ours == null || d.some(x => x == null) ? -1 : d.indexOf(Math.min(...d));
  const line = ours == null ? "어느 쪽이 우리인지는 그림으로 알 수 없습니다" : low < 0 ? "확인할 칸을 채우면 가장 밀린 곳이 나옵니다" : d[low] < 0 ? `가장 밀린 곳 <b class="bad">${RP_ROWS[low].t} ${RP_ROWS[low].s}</b>` : "밀린 곳이 없습니다";
  const rows = RP_ROWS.map((r, i) => `<tr${i && i % 4 === 0 ? ' class="top"' : ""}><th>${i % 4 ? "" : `<b>${r.t}</b> `}${r.s}</th>${cellHtml2(i * 2 + a)}${cellHtml2(i * 2 + 1 - a)}<td class="n ${d[i] == null ? "mut" : d[i] < 0 ? "lo" : d[i] > 0 ? "hi" : ""}">${d[i] == null ? "?" : sgn1(d[i])}</td></tr>`).join("");
  const t = [rep.troops.slice(0, 3), rep.troops.slice(3)], troop = k => t[k].map(v => v == null ? "–" : v.toLocaleString("en-US")).join(" · ");
  return `<div class="row"><span class="pill ${n ? "w" : "g"}">${n ? `확인할 칸 ${n}개` : "24칸 읽음"}</span><span class="grow"></span><span class="sm sub">우리 쪽</span>${side(0, "왼쪽")}${side(1, "오른쪽")}</div><p class="sm sub">${line}</p>
    <table class="rp"><thead><tr><th>속성 버프 %</th><th>${head[0]}</th><th>${head[1]}</th><th>차이</th></tr></thead><tbody>${rows}</tbody></table>
    <section class="card trp"><h3>병력 <span class="pill w">직접 확인</span><span class="sm mut">아이콘 순서 · –는 못 읽었거나 없음</span></h3><p class="sm">${head[0]} ${troop(a)}</p><p class="sm">${head[1]} ${troop(1 - a)}</p></section>
    <div class="row">${btn("tcopy", "", "표 복사", "grow")}${btn("peek", "", "그림 보기", "grow")}${btn("sim", "", "시뮬레이터로 보내기 ↗", "grow")}</div>`;
}
function reportHtml() {
  if (peek && rep.blob) return `<canvas id="peekC"></canvas><div class="row">${btn("peek", "", "그림 닫기", "grow")}</div>`;
  if (rep.s === "read") return `<div class="mid"><div class="g">📄</div><h3>읽는 중…</h3><p>보통 2~4초 걸립니다.<br>게임으로 돌아가셔도 됩니다.</p>${btn("stop", "", "그만두기")}</div>`;
  if (rep.s === "fail") return failHtml();
  if (rep.s === "done") return doneHtml();
  return `<div class="mid"><div class="g">📄</div><h3>전투 리포트를 읽습니다</h3><p>게임에서 리포트의 <b>속성 버프</b> 12줄을<br>화면에 띄우고 <b>게임 창에서</b></p>${KEYS()}<p class="sm">누른 순간의 화면 한 장만 읽고,<br>그림은 저장하지 않습니다.</p>${PASTE}</div>`;
}
// 다시 그린 뒤: 고치던 글과 그림을 채운다
async function afterReport(root) {
  for (const e of root.querySelectorAll("input[data-i]")) e.value = rep.cells[e.dataset.i].draft;
  const c = root.querySelector("#peekC"); if (!c) return;
  const bm = await createImageBitmap(rep.blob), a = rep.at || { x: 0, y: 0, w: bm.width, h: bm.height };
  const x = Math.max(0, a.x), y = Math.max(0, a.y), w = Math.min(bm.width - x, a.w), h = Math.min(bm.height - y, a.h), k = Math.min(1, 1400 / w);
  c.width = w * k; c.height = h * k; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(bm, x, y, w, h, 0, 0, c.width, c.height); bm.close();
}
// 노란 칸 — Enter 나 ✓ 를 눌러야 확인된다
function confirmCell(i) {
  const c = rep.cells[i], m = /^\+?(\d{1,4}(\.\d)?)%?$/.exec(c.draft.replace(/[\s,]/g, ""));
  if (!m) return rsay("숫자로 적으세요 (예: 1234.5)");
  c.v = +m[1]; c.why = ""; draw();
  const next = document.querySelector("#rep input[data-i]"); if (next) next.focus();
}
function tableText() {
  const a = ours || 0, d = diffs(), v = c => c.why ? (c.v == null ? "?" : f1(c.v) + "?") : f1(c.v), h = ours == null ? ["왼쪽", "오른쪽"] : ["우리", "상대"], n = left12();
  const t = [rep.troops.slice(0, 3), rep.troops.slice(3)], tr = k => t[k].map(x => x ?? "?").join(" / ");
  return [["속성 버프 %", ...h, "차이"].join("\t"), ...RP_ROWS.map((r, i) => [`${r.t} ${r.s}`, v(rep.cells[i * 2 + a]), v(rep.cells[i * 2 + 1 - a]), d[i] == null ? "?" : sgn1(d[i]).replace("−", "-")].join("\t")), ["병력(확인 필요)", tr(a), tr(1 - a), ""].join("\t"), ...(n ? [`? = 아직 확인하지 않은 칸 ${n}개`] : [])].join("\n");
}
async function sendSim(w) {
  try {
    let b = rep.blob;
    if (b.type !== "image/png") { const bm = await createImageBitmap(b), c = new OffscreenCanvas(bm.width, bm.height); c.getContext("2d").drawImage(bm, 0, 0); b = await c.convertToBlob({ type: "image/png" }); }
    await w.navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
  } catch (e) { return rsay("그림 복사가 막혔습니다 — 창을 한 번 누르고 다시 해 보세요", 12); }
  await chrome.tabs.create({ url: set.sim || SIM });
  rsay("그림을 복사했습니다. 열린 화면의 업로드 창에서 Ctrl+V. 화면이 안 열리면 이 컴퓨터의 시뮬레이터 서버를 먼저 켜세요", 40);
}
const REP_DO = {
  stop: () => { stopRead(); rep = { s: "idle" }; }, peek: () => { peek = !peek; }, ours: v => { ours = ours === +v ? null : +v; },
  cellok: v => confirmCell(+v), sim: (v, now, w) => { sendSim(w); },
  tcopy: async (v, now, w) => { try { await w.navigator.clipboard.writeText(tableText()); rsay(left12() ? "표를 복사했습니다 — 확인 안 한 칸에는 ? 가 붙어 있습니다" : "표를 복사했습니다"); } catch (e) { rsay("복사가 막혔습니다", 12); } },
};
