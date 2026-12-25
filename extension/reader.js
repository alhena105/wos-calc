"use strict";
// 리포트 탭. 그림 한 장을 받아 다른 스레드(ocr-worker.js)에서 읽는다. 그림과 결과는 이 창의 메모리에만 있고 창을 닫으면 사라진다.
// rep = {s:"idle"|"read"|"done"|"fail", …} · cells[i] = {v, why, draft} (한 줄에 왼쪽 · 오른쪽 차례)
//   troops = [{k:자리 0~5, t:병종|null, lv, fc, n:{v, why, draft}, prints, pic, cut}] · null = 병력 줄이 안 보임
//   칸의 이름: "s7" = 능력치 7번 칸 · "t2.lv" = 둘째 병력의 레벨. why 가 있으면 아직 확인하지 않은 칸이고 보낼 수 없다
let rep = { s: "idle" }, reader = null, ours = null, peek = false, icons = [];   // icons = 오너가 가르친 병종 그림의 지문 [{t, f}]
const SIM = "http://localhost:3001/ko";
// 적은 주소 → {host, far} · 못 쓰면 null. http 는 이 컴퓨터만, https 는 직접 적은 어디든. 이름 · 비밀번호(@)가 든 주소는 안 받는다
function simAt(s) {
  if (typeof s !== "string" || !/^https?:\/\/[^\s\\]+$/i.test(s) || /^[^/]*\/\/[^/?#]*@/.test(s)) return null;
  let u; try { u = new URL(s); } catch (e) { return null; }
  const here = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  return here || u.protocol === "https:" ? { host: u.host, far: !here } : null;
}
// 지금 보내면 갈 곳. 비어 있으면 처음 주소이고, 저장된 주소를 쓸 수 없으면 null — 몰래 처음 주소로 바꾸지 않는다
const simUrl = () => String(set.sim || SIM), simTo = () => simAt(simUrl());
// 긴 이름은 가운데를 줄인다 — 어디의 주소인지는 끝에 적혀 있다
const shortHost = h => h.length > 30 ? h.slice(0, 9) + "…" + h.slice(-20) : h;
function simHtml() {
  const to = simTo();
  return to ? `<p class="sm sub cut to" title="${esc(to.host)}">보낼 곳 <b>${esc(shortHost(to.host))}</b>${to.far ? "" : " · 이 컴퓨터"}</p>` : `<p class="sm warn cut to">보낼 주소를 쓸 수 없습니다 — 설정에서 고치세요</p>`;
}
const cellOf = k => k[0] === "s" ? rep.cells[+k.slice(1)] : rep.troops[+k[1]][k.slice(3)];
const sideOf = q => q.k < 3 ? 0 : 1, troopsAt = side => (rep.troops || []).filter(q => sideOf(q) === side);
const sideName = s => ours == null ? ["왼쪽", "오른쪽"][s] : s === ours ? "우리" : "상대";
let repNote = null;                               // 새로 읽을 때 앞 리포트의 안내만 지운다(카랠 경고는 둔다)
const rsay = (text, sec) => { say(text, sec); repNote = note; };
const f1 = v => v.toFixed(1), cnt = v => v.toLocaleString("en-US");
const draftOf = (f, v) => v == null ? "" : f === "fc" ? String(v) : f === "n" ? cnt(v) : f1(v);

// ── 병종 ────────────────────────────────────────────────────
// 자리로는 정하지 않는다. 배운 그림이면 그 병종, 아니면 묻는다. 위가 가려진 그림은 배우지 않고 이번 한 번만 쓴다
function matchTroops() {
  const was = [0, 1].map(s => troopsAt(s).map(q => q.t).join());
  for (const q of rep.troops || []) { const i = rpKnown(q.prints, icons); q.t = i >= 0 ? icons[i].t : q.own || null; }
  for (const s of [0, 1]) if (rep.fine && troopsAt(s).map(q => q.t).join() !== was[s]) rep.fine[s] = false;
}
function setUnit(i, t) {
  const q = rep.troops[i], at = rpKnown(q.prints, icons);
  if (at >= 0) icons[at] = { t, f: icons[at].f };
  else if (q.cut) q.own = t;
  else icons.push({ t, f: q.prints[4] });
  rep.pick = null; matchTroops();
  put({ icons: rpPack(icons) });
}
const sideWhy = s => { const w = rpSideWhy(troopsAt(s).map(q => q.t)); return w === "order" && rep.fine[s] ? "" : w; };
// 지금 물을 병력의 차례(없으면 −1) — 누른 것 → 모르는 것 → 겹치거나 순서가 어긋난 편의 뒤쪽 것
function askAt() {
  const T = rep.troops || []; if (rep.pick != null) return rep.pick;
  const no = T.findIndex(q => !q.t); if (no >= 0) return no;
  for (const s of [0, 1]) if (sideWhy(s)) { const L = troopsAt(s), rank = q => RP_UNITS.indexOf(q.t); return T.indexOf(L.find((q, i) => i && rank(q) <= rank(L[i - 1])) || L[L.length - 1]); }
  return -1;
}
// 아직 확인하지 않은 것의 이름들. 하나라도 있으면 보내지 않는다
function remains() {
  const o = []; rep.cells.forEach((c, i) => { if (c.why) o.push(`${sideName(i % 2)} ${RP_ROWS[i >> 1].t} ${RP_ROWS[i >> 1].s}`); });
  for (const s of [0, 1]) {
    const L = troopsAt(s), w = sideWhy(s);
    if (!L.length && !rep.bare) o.push(sideName(s) + " 병력");
    L.forEach((q, i) => { const nm = `${sideName(s)} ${q.t ? RP_UNIT[q.t] : i + 1 + "번째 병력"} `; if (!q.t) o.push(nm + "병종"); for (const [f, t] of [["lv", "레벨"], ["fc", "FC"], ["n", "병력 수"]]) if (q[f].why) o.push(nm + t); });
    if (w) o.push(sideName(s) + (w === "twice" ? " 병종 겹침" : " 병종 순서"));
  }
  return o;
}

function stopRead() { if (reader) reader.terminate(); reader = null; }
const doneOf = d => ({ s: "done", at: d.at, pick: null, bare: false, fine: [false, false], cells: d.cells.map(c => ({ ...c, draft: draftOf("s", c.v) })),
  troops: d.troops && d.troops.map(q => ({ ...q, t: null, ...Object.fromEntries(["lv", "fc", "n"].map(f => [f, { ...q[f], draft: draftOf(f, q[f].v) }])) })) });
// quiet = 확장 버튼으로 연 경우. 화면에 표가 없어도 아무 말 하지 않고 보던 탭에 둔다
function startRead(src, quiet) {
  stopRead();
  const before = rep, silent = quiet && view !== "p", t0 = performance.now();
  if (!silent) { rep = { s: "read" }; ours = null; peek = false; if (note && note === repNote) note = null; }
  const w = reader = new Worker("ocr-worker.js"), end = r => { if (reader !== w) return; stopRead(); if (silent && !r.cells) { rep = before; return; } rep = { ...r, blob: rep.blob, sec: (performance.now() - t0) / 1000 }; if (rep.s === "done") matchTroops(); peek = false; draw(); };
  let blob = null;
  w.onerror = e => end({ s: "fail", why: "error", text: e.message });
  w.onmessage = e => {
    const m = e.data;
    if (m.step === "image") { blob = m.blob; if (!silent) rep.blob = blob; }
    else if (m.step === "found") { if (silent) { rep = { s: "read", blob }; ours = null; peek = false; if (!st.calls.length && !ui.asks.length && !questionOf(st, ui, clockNow())) tab("p"); } }
    else if (m.fail) end({ s: "fail", why: m.fail, size: m.size, rows: m.rows, pitch: m.pitch, text: m.text });
    else end(doneOf(m.done));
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
const WHY = { unread: "읽지 못했습니다", differ: "두 번 읽은 값이 다릅니다", faint: "글자가 흐립니다", color: "값과 색이 어긋납니다", cut: "위쪽이 가려져 FC 를 볼 수 없습니다", edit: "고치는 중 — Esc 로 되돌립니다" };
const FC_OPT = `<option value="">FC?</option><option value="0">없음</option>` + Array.from({ length: 10 }, (_, i) => `<option>${i + 1}</option>`).join("");
// 값 하나. 확인된 값도 누르면 노란 칸이 된다
function valHtml(k, name, text) {
  const c = cellOf(k), f = k.slice(3);
  if (!c.why) return btn("edit", k, text, "v", `title="눌러서 고치기" aria-label="${name} ${text.replace(/<[^>]+>/g, "")} — 고치기"`);
  const x = `data-k="${k}" title="${WHY[c.why]}" aria-label="${name} — ${WHY[c.why]}"`;
  return `<span class="ask">${f === "fc" ? `<select ${x}>${FC_OPT}</select>` : `<input ${x} inputmode="decimal" maxlength="${f === "n" ? 11 : 7}">`}${btn("cellok", k, "✓", "xs warn", 'title="이 값이 맞음" aria-label="이 값이 맞음"')}</span>`;
}
const statHtml = i => `<td class="n">${valHtml("s" + i, `${RP_ROWS[i >> 1].t} ${RP_ROWS[i >> 1].s} ${sideName(i % 2)}`, rep.cells[i].why ? "" : f1(rep.cells[i].v))}</td>`;
function troopHtml(q, first) {
  const i = rep.troops.indexOf(q), nm = `${sideName(sideOf(q))} ${q.t ? RP_UNIT[q.t] : "병력"}`, v = (f, show) => valHtml(`t${i}.${f}`, `${nm} ${{ lv: "레벨", fc: "FC", n: "병력 수" }[f]}`, q[f].why ? "" : show(q[f].v));
  return `<li${first ? ' class="top"' : ""}><span class="sub">${first ? sideName(sideOf(q)) : ""}</span>${btn("unit", i, q.t ? RP_UNIT[q.t] : "병종?", "v" + (q.t ? "" : " no") + (askAt() === i ? " at" : ""), 'title="눌러서 병종 고치기"')}${v("lv", x => "Lv." + f1(x))}${v("fc", x => x ? "FC" + x : '<span class="mut">FC 없음</span>')}${v("n", cnt)}</li>`;
}
function troopsHtml(a) {
  const none = [a, 1 - a].filter(s => !troopsAt(s).length), list = [a, 1 - a].map(s => troopsAt(s).map((q, i) => troopHtml(q, !i)).join("")).join("");
  const what = rep.troops ? none.map(sideName).join(" · ") + " 병력이 안 보입니다" : "병력 줄이 안 보입니다";
  return (list ? `<ul class="trp">${list}</ul>` : "") + (none.length ? `<div class="row sm${rep.bare ? " mut" : " warn"}"><span class="grow">${what}${rep.bare ? " — 병력 없이 진행" : ". 보이게 하고 다시 읽으세요"}</span>${rep.bare ? "" : btn("bare", "", "병력 없이 진행", "s warn")}</div>` : "");
}
// 병종 고르기 — 오너의 화면에서 오린 그 그림과 버튼 셋
function pickHtml(i) {
  const q = rep.troops[i], s = sideOf(q), w = q.t ? sideWhy(s) : "", more = rep.troops.filter(x => !x.t).length - 1;
  const head = !q.t ? `${sideName(s)} ${troopsAt(s).indexOf(q) + 1}번째 병종은?` + (more > 0 ? ` <span class="mut">남은 그림 ${more}</span>` : "") : w === "twice" ? `<span class="warn">${sideName(s)}에 ${RP_UNIT[q.t]}이 둘 — 이 그림은?</span>` : w ? `<span class="warn">${sideName(s)} 순서가 방패 · 창 · 궁이 아닙니다</span>` : `${sideName(s)} ${RP_UNIT[q.t]} — 고칠 병종은?`;
  return `<div class="pk"><canvas id="pkC" width="96" height="96"></canvas><div class="grow"><p class="sm cut">${head}</p><div class="row">${RP_UNITS.map(u => btn("learn", i + "|" + u, RP_UNIT[u], "s" + (q.t === u ? " at" : ""), `aria-pressed="${q.t === u}"`)).join("")}<span class="grow"></span>${w === "order" ? btn("fine", s, "이 순서가 맞음", "xs warn") : rep.pick != null ? btn("unit", "", "✕", "xs", 'aria-label="닫기"') : ""}</div></div></div>`;
}
// ours = 우리 쪽(0 왼쪽 · 1 오른쪽 · null 모름). 모르면 왼쪽 − 오른쪽
function diffs() { const a = ours || 0; return RP_ROWS.map((r, i) => { const x = rep.cells[i * 2 + a], y = rep.cells[i * 2 + 1 - a]; return x.why || y.why ? null : Math.round((x.v - y.v) * 10) / 10; }); }
const sgn1 = v => (v > 0 ? "+" : v < 0 ? "−" : "") + f1(Math.abs(v));
function doneHtml() {
  const left = remains(), n = left.length, a = ours || 0, d = diffs(), side = (v, t) => btn("ours", v, t, "s" + (ours === v ? " pri" : ""), `aria-pressed="${ours === v}"`), at = askAt();
  const low = ours == null || d.some(x => x == null) ? -1 : d.indexOf(Math.min(...d));
  const line = ours == null ? "어느 쪽이 우리인지는 그림으로 알 수 없습니다" : low < 0 ? "확인할 칸을 채우면 가장 밀린 곳이 나옵니다" : d[low] < 0 ? `가장 밀린 곳 <b class="bad">${RP_ROWS[low].t} ${RP_ROWS[low].s}</b>` : "밀린 곳이 없습니다";
  const rows = RP_ROWS.map((r, i) => `<tr${i && i % 4 === 0 ? ' class="top"' : ""}><th>${i % 4 ? "" : `<b>${r.t}</b> `}${r.s}</th>${statHtml(i * 2 + a)}${statHtml(i * 2 + 1 - a)}<td class="n ${d[i] == null ? "mut" : d[i] < 0 ? "lo" : d[i] > 0 ? "hi" : ""}">${d[i] == null ? "?" : sgn1(d[i])}</td></tr>`).join("");
  const end = rep.which ? `<div class="row whose"><b class="grow">우리는 어느 쪽?</b>${btn("whose", 0, "왼쪽", "pri")}${btn("whose", 1, "오른쪽", "pri")}${btn("whose", "", "✕", "", 'aria-label="그만두기"')}</div>`
    : `<div class="row">${btn("tcopy", "", "표 복사", "grow")}${btn("peek", "", "그림 보기", "grow")}${btn("sim", "", "시뮬레이터로 보내기 ↗", "grow")}</div>`;
  return `<div class="row"><span class="pill ${n ? "w" : "g"}" title="${left.join(", ")}">${n ? `확인할 칸 ${n}개` : "모두 확인됨"}</span><span class="grow"></span><span class="sm sub">우리 쪽</span>${side(0, "왼쪽")}${side(1, "오른쪽")}</div>${at < 0 ? `<p class="sm sub">${line}</p>` : pickHtml(at)}
    <table class="rp"><thead><tr><th>속성 버프 %</th><th>${sideName(a)}</th><th>${sideName(1 - a)}</th><th>차이</th></tr></thead><tbody>${rows}</tbody></table>${troopsHtml(a)}${simHtml()}${end}`;
}
function reportHtml() {
  if (peek && rep.blob) return `<canvas id="peekC"></canvas><div class="row">${btn("peek", "", "그림 닫기", "grow")}</div>`;
  if (rep.s === "read") return `<div class="mid"><div class="g">📄</div><h3>읽는 중…</h3><p>보통 3~5초 걸립니다.<br>게임으로 돌아가셔도 됩니다.</p>${btn("stop", "", "그만두기")}</div>`;
  if (rep.s === "fail") return failHtml();
  if (rep.s === "done") return doneHtml();
  return `<div class="mid"><div class="g">📄</div><h3>전투 리포트를 읽습니다</h3><p>게임에서 리포트의 <b>속성 버프</b> 12줄을<br>화면에 띄우고 <b>게임 창에서</b></p>${KEYS()}<p class="sm">누른 순간의 화면 한 장만 읽고,<br>그림은 저장하지 않습니다.</p>${PASTE}</div>`;
}
// 다시 그린 뒤: 고치던 글과 그림을 채운다
async function afterReport(root) {
  for (const e of root.querySelectorAll("[data-k]")) e.value = cellOf(e.dataset.k).draft;
  const pk = root.querySelector("#pkC"); if (pk) pk.getContext("2d").putImageData(rep.troops[askAt()].pic, 0, 0);
  const c = root.querySelector("#peekC"); if (!c) return;
  const bm = await createImageBitmap(rep.blob), a = rep.at || { x: 0, y: 0, w: bm.width, h: bm.height };
  const x = Math.max(0, a.x), y = Math.max(0, a.y), w = Math.min(bm.width - x, a.w), h = Math.min(bm.height - y, a.h), k = Math.min(1, 1400 / w);
  c.width = w * k; c.height = h * k; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(bm, x, y, w, h, 0, 0, c.width, c.height); bm.close();
}
// 노란 칸 — Enter 나 ✓ 를 눌러야 확인된다
function readDraft(k, text) {                      // → 값 · 잘못 적었으면 이유(글)
  const s = text.replace(/[\s,]/g, ""), f = k.slice(3); let m;
  if (f === "fc") return /^(\d|10)$/.test(s) ? +s : "FC 를 고르세요 — 배지가 없으면 「없음」";
  if (f === "lv") return (m = /^(?:lv\.?)?(\d{1,2}(?:\.\d)?)$/i.exec(s)) && +m[1] >= 1 && +m[1] <= 11.9 ? +m[1] : "레벨은 1.0~11.9 로 적으세요 (예: 10.3)";
  if (f === "n") return /^\d{1,9}$/.test(s) && +s >= 1 ? +s : "병력 수는 1 이상의 수로 적으세요 (예: 123,456)";
  return (m = /^\+?(\d{1,4}(\.\d)?)%?$/.exec(s)) ? +m[1] : "숫자로 적으세요 (예: 1234.5)";
}
function confirmCell(k) {
  if (note && note === repNote) note = null;
  const c = cellOf(k), v = readDraft(k, c.draft); if (typeof v === "string") return rsay(v);
  c.v = v; c.why = ""; c.draft = draftOf(k.slice(3) || "s", v); draw(); focusCell();
}
function editCell(k) { const c = cellOf(k); c.why = "edit"; draw(); focusCell(k); }
function undoCell(k) { const c = cellOf(k); if (c.why !== "edit") return; c.why = ""; c.draft = draftOf(k.slice(3) || "s", c.v); draw(); }
function focusCell(k) { const e = document.querySelector(k ? `#rep [data-k="${k}"]` : "#rep [data-k]"); if (e) { e.focus(); if (e.select) e.select(); } }
function tableText() {
  const a = ours || 0, d = diffs(), v = (c, show = f1) => c.why ? (c.v == null ? "?" : show(c.v) + "?") : show(c.v), n = remains().length;
  const troop = q => `${sideName(sideOf(q))}\t${q.t ? RP_UNIT[q.t] : "병종?"} ${v(q.lv, x => "Lv." + f1(x))} · ${v(q.fc, x => x ? "FC" + x : "FC 없음")} · ${v(q.n, cnt)}`;
  return [["속성 버프 %", sideName(a), sideName(1 - a), "차이"].join("\t"), ...RP_ROWS.map((r, i) => [`${r.t} ${r.s}`, v(rep.cells[i * 2 + a]), v(rep.cells[i * 2 + 1 - a]), d[i] == null ? "?" : sgn1(d[i]).replace("−", "-")].join("\t")), ...[a, 1 - a].flatMap(s => troopsAt(s).map(troop)), ...(n ? [`확인하지 않은 칸 ${n}개 — ? 가 붙은 값과 병종을 게임과 견주어 보세요`] : [])].join("\n");
}
// 확인한 값만 주소 뒤 # 에 실어 설정에 적은 주소의 시뮬레이터를 연다(약속 v1 — report.js 의 rpHandoff). 그림과 이름은 안 보낸다
function sendSim() {
  const left = remains(); rep.which = false;
  if (left.length) { rsay(`아직 못 보냅니다 — 확인할 칸: ${left.slice(0, 3).join(", ")}${left.length > 3 ? ` 외 ${left.length - 3}개` : ""}`, 15); return focusCell(); }
  const to = simTo(); if (!to) return rsay("보내지 않았습니다 — 저장된 시뮬레이터 주소를 쓸 수 없습니다. 설정에서 고치세요", 15);
  if (ours == null) { rep.which = true; return; }
  const side = s => ({ stats: RP_ROWS.map((r, i) => rep.cells[i * 2 + s].v), troops: troopsAt(s).map(q => ({ u: q.t, lv: q.lv.v, fc: q.fc.v, n: q.n.v })) });
  chrome.tabs.create({ url: rpHandoff(simUrl(), side(ours), side(1 - ours)) });
  // 열렸는지는 알 수 없다(그 주소를 볼 권한이 없다)
  rsay(to.far ? `값을 실어 시뮬레이터(${to.host})를 열었습니다. 로그인 화면이 나오면 로그인한 뒤 다시 누르세요` : "값을 실어 시뮬레이터를 열었습니다. 화면이 안 열리면 이 컴퓨터의 시뮬레이터 서버를 먼저 켜고 다시 누르세요", 20);
}
const calm = f => (...a) => { if (note && note === repNote) note = null; f(...a); };   // 무언가 고쳤으면 앞의 안내는 묵은 글이다
const REP_DO = {
  stop: () => { stopRead(); rep = { s: "idle" }; }, peek: () => { peek = !peek; }, ours: v => { ours = ours === +v ? null : +v; },
  cellok: v => confirmCell(v), edit: calm(v => editCell(v)), unit: v => { rep.pick = v === "" || rep.pick === +v ? null : +v; }, learn: calm(v => { const [i, t] = v.split("|"); setUnit(+i, t); }), fine: calm(v => { rep.fine[+v] = true; rep.pick = null; }), bare: calm(() => { rep.bare = true; }),
  sim: () => sendSim(), whose: v => { rep.which = false; if (v !== "") { ours = +v; sendSim(); } },
  tcopy: async (v, now, w) => { try { await w.navigator.clipboard.writeText(tableText()); rsay(remains().length ? "표를 복사했습니다 — 확인 안 한 칸에는 ? 가 붙어 있습니다" : "표를 복사했습니다"); } catch (e) { rsay("복사가 막혔습니다", 12); } },
};
