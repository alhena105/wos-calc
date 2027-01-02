"use strict";
// 주유 탭과 작은 창의 주유 화면. 셈은 fuel.js 가 하고, 그리기 · 저장 · 소리의 조각은 helper.js 것을 같이 쓴다.
let fuel = newFuel(), fuelEdit = false, fuelPage = 0;
let fuelPin = null;                                // 남은 시간을 적기 시작한 상대 — 적는 사이 다른 상대가 걸어도 이 상대를 맞추고, 맞추면 놓는다
const fixTarget = now => { const p = volleyOn() && volleyPlan(fuel, now); return fuelShown(fuel, now).find(r => r.id === fuelPin) || (p ? volleyMainRun(p) : fuelTarget(fuel, now)); };   // 몰아 보내기는 메인의 시각만 셈에 든다
const fuelRang = {};                               // 집결마다 이미 울린 알림 — 저장하지 않는다
const saveFuel = () => put({ fuel: { ...fuel, bad: undefined } });
const fuelWait = s => left(s) + (s > 0 && s < 60 ? "초" : "");   // 줄 안에서는 숫자만 있으면 무엇인지 모른다
const fuelSay = s => s < 60 ? s + "초" : svsMs(s);   // 글 속의 행군 시간
const fuelPets = () => "펫 " + (fuel.pets ? "있음" : "없음");
// 다음에 나갈 것 — 탭 이름에 적는다. 몰아 보내기면 첫 부대의 출발
function fuelNext(now) {
  if (!volleyOn()) return fuelRows(fuel, now).find(x => ["wait", "soon", "now"].includes(x.state)) || null;
  const p = volleyPlan(fuel, now);
  return p && ["wait", "soon", "press"].includes(p.state) ? { wait: p.state === "press" ? 0 : p.wait } : null;
}
const fuelBusy = now => volleyOn() ? !!fuelNext(now) : fuelRows(fuel, now).some(x => ["wait", "soon", "now"].includes(x.state));   // 울릴 알림이 남았나

// ── 조각 ──
function fuelGrid(now, small, max, fill) {
  const t = fuelTarget(fuel, now);
  return gridHtml({ all: fuelFoes(st, fuel), page: fuelPage, turn: "fpage", tap: "ffoe", aim: "faim", sub: f => `행군 ${f.march}초`, name: f => f.name,
    on: f => { const r = fuelOn(fuel, f.id, now); return r && { id: r.id, sel: !!fuel.aim && t === r }; }, tip: "시간 맞추기 · 취소할 상대로 고릅니다" }, small, max, fill);
}
const FUEL_TAG = { gather: "집결 중", march: "행군 중" };
const fuelLand = x => x.left > 0 ? `${FUEL_TAG[fuelPhase(x.run, clockNow())]} · 도착까지 ${num("fl" + x.id, svsMs(x.left))}` : "도착함";
function fuelHeroHtml(x, now, tiny) {
  if (!x) return "";
  const nm = esc(x.run.name) || "상대", my = fuelMarch(fuel), late = x.state === "late";
  const head = x.state === "none" ? "상대 도착까지" : late ? "출발 시각 지남" : `내 출발까지 · ${fuelPets()} ${fuelSay(my)}`;
  const big = x.state === "none" ? num("fh", svsMs(x.left), "n l") : late ? num("fh", "+" + Math.round(-x.wait) + "초", "n l") : num("fh", left(x.wait), "n" + (x.wait >= 60 ? " l" : ""));
  const line = x.state === "none" ? tiny ? fuelNoteHtml() : `<span class="warn">아래 「내 행군 시간」을 적으면 출발 시각이 나옵니다</span>`
    : late || x.state === "now" ? `지금 출발하면 <b>${num("fd", fuelDiff(x.diff))}</b>`
    : `${fuelLand(x)} → ${fuel.slack ? `${fuel.slack}초 뒤` : "같은 순간"} 내 병력`;
  return `<div class="fh ${late ? "late" : x.state}"><div class="cd"><div class="who"><span class="sub sm cut">${head}</span><b class="cut">${nm}</b></div>${big}${x.state === "none" ? "" : btn("fsent", x.id, "보냈음", x.state === "now" ? "go" : "")}</div><p class="sm ${late ? "bad" : "sub"} cut">${line}</p></div>`;
}
const fuelUndo = (r, cls) => r ? btn("fundo", r.id, `↶ <span class="cut">${esc(r.name) || "상대"}</span> 취소`, "un " + cls, `title="${esc(r.name)} — ${r.src ? "카랠에서도 같이 취소합니다" : "이 집결을 지웁니다"}"`) : "";
const fuelPetBtn = ask => btn("fpet", fuel.pets ? "off" : "on", `${fuelPets()}${ask ? "" : " · " + fuelSay(fuelMarch(fuel))} ⇄`, "s" + (fuel.pets ? " at" : ""), 'title="펫 없음 · 있음 바꾸기"');

// ── 도우미 창 ──
function fuelHtml(now) {
  const rows = fuelRows(fuel, now), hero = fuelHero(rows), foes = fuelFoes(st, fuel), list = !fuelEdit && fuelFold !== "set" && (rows.length > 1 || (rows.length && !hero)), max = fuelNeed() ? 4 : 6;   // 적는 동안 · 적으라고 알리는 동안에는 적는 칸에 자리를 내준다
  if (!foes.length && !rows.length) return `<div class="mid"><h3>상대를 먼저 적으세요</h3><p>이름과 행군 시간을 아래에 적으면 버튼이 생깁니다.<br>플래너 배치를 가져왔으면 그 상대도 같이 나옵니다.</p></div>`;
  if (volleyOn() && rows.length) return volleyHtml(now);
  const grid = fuelGrid(now, (rows.length > 0 || fuelEdit) && foes.length > 3, 12);
  if (!rows.length) return grid + `<div class="mid"><h3>대기 중</h3><p>${volleyOn() ? "메인이 집결을 거는 순간 그 상대 하나만 누르세요.<br>앞 집결은 누르지 않아도 됩니다." : "상대가 집결을 거는 순간 위의 버튼을 누르세요.<br>놓쳤으면 지금 누르고, 남은 시간으로 맞추면 됩니다."}</p>${soundHtml()}</div>`;
  const li = x => { const s = x.state, sent = s === "sent";
    return `<li class="${sent ? "" : "en"}"><b class="cut">${esc(x.run.name) || "상대"}</b><span class="sub sm cut">${sent ? `<span class="${x.diff < 0 ? "warn" : ""}">보냄 · ${fuelDiff(x.diff)}</span>` : fuelLand(x)}</span>` +
      (sent ? btn("fback", x.id, "↶", "xs", 'title="보냈음 되돌리기" aria-label="보냈음 되돌리기"') : s === "none" ? "" : `<span class="t ${s === "late" ? "bad" : s === "wait" ? "" : "warn"}">${s === "late" ? "지남 " : "출발 "}${num("fw" + x.id, s === "late" ? "+" + Math.round(-x.wait) + "초" : fuelWait(x.wait))}</span>`) + `</li>`; };
  return grid + (hero ? `<section class="card hero">${fuelHeroHtml(hero, now)}</section>` : `<section class="card"><b>모두 보냈습니다</b></section>`) +
    (list ? `<section class="card"><h3>출발이 빠른 순서${rows.length > max ? ` <span class="pill">외 ${rows.length - max}</span>` : ""}<span class="grow"></span>${volleyHint(now)}${rows.length > 2 ? moreBtn() : ""}</h3><ul class="tl">${rows.slice(0, max).map(li).join("")}</ul></section>` : "");
}
function fuelEndHtml(now) {
  const t = fuelTarget(fuel, now);
  if (volleyOn() && fuelShown(fuel, now).length) return `<div class="row calm">${btn("fedit", "", fuelEdit ? "닫기" : "＋ 상대 적기", "grow")}${btn("pip", "", pip ? "작은 창 닫기" : "작은 창", "grow")}</div>`;
  return `<div class="row">${fuelUndo(t, "grow")}${btn("fedit", "", fuelEdit ? "닫기" : "＋ 상대 적기", t ? "" : "grow")}${btn("pip", "", t ? (pip ? "작은 창 닫기" : "작은 창") : pip ? "작은 창 닫기" : "작은 창으로 띄우기", "grow" + (pip ? "" : " pri"))}</div>`;
}
const fuelListHtml = () => fuel.foes.length ? `<div class="chips">${fuel.foes.map(f => btn("fdel", f.id, `<span class="cut">${esc(f.name)}</span> ${f.march}초 ✕`, "xs un", `title="${esc(f.name)} 지우기"`)).join("")}</div>` : "";
// 글을 적는 칸은 다시 만들지 않는다(적던 글이 사라진다) — 값과 숨김만 맞춘다
function fuelDraw(now) {
  const t = fixTarget(now), edit = fuelEdit || (!fuelFoes(st, fuel).length && !fuelShown(fuel, now).length);
  const fix = volleyBoxes(now);
  hide($("fuelFix"), edit || !t || !fix); hide($("fuelAdd"), !edit);
  fuelNote();
  const nm = t ? t.name || "상대" : "";
  if ($("fixName").textContent !== nm) $("fixName").textContent = nm;
  paint($("fuelList"), fuelListHtml, now); paint($("fuelEnd"), fuelEndHtml, now); paint($("fuelOut"), fuelHtml, now);
}
const setField = (id, v) => { const e = $(id); if (document.activeElement !== e) e.value = v == null ? "" : String(v); };   // 적고 있는 칸은 그대로 둔다
function fuelFields() {                            // 저장된 값 → 칸
  for (const k in FUEL_MY) if (!fuel.bad[k]) setField(FUEL_MY[k], fuelShow(fuel[k]));   // 못 읽는 글은 고칠 수 있게 그대로 둔다
  setField("fSlack", fuel.slack); setField("fLead", fuel.lead);
  volleyFields();
  for (const [id, on] of [["petOff", false], ["petOn", true]]) { $(id).classList.toggle("pri", fuel.pets === on); $(id).setAttribute("aria-pressed", String(fuel.pets === on)); }
}

// ── 내 행군 시간 ── 도우미 창의 두 칸(펫 없음 · 있음)이 본디이고, 작은 창의 한 칸은 지금 펫 쪽 칸을 그대로 비춘다
const FUEL_MY = { off: "fOff", on: "fOn" }, FUEL_HOW = "45(초)나 1:05(분:초)", fuelWas = {};   // fuelWas = 적는 중인 칸 → 적기 시작할 때의 값
// 적는 대로 저장한다. 못 읽는 글이면 적기 전 값으로 두었다가, 칸을 떠날 때도 못 읽으면 모르는 것으로 친다
function fuelMy(k, e, leave) {
  const text = e.value.trim(), v = fuelSec(text, SVS_MARCH_MAX, false), no = v == null && !!text;
  if (!(k in fuelWas)) fuelWas[k] = fuel[k];
  fuel[k] = no ? fuelWas[k] : v;
  fuel.bad[k] = no && !!leave;
  if (leave) { delete fuelWas[k]; if (!no) e.value = fuelShow(v); }
  if (e !== $(FUEL_MY[k])) $(FUEL_MY[k]).value = e.value;
  volleyFields(); saveFuel(); draw();
}
// 적던 것을 끝낸다 — 작은 창의 칸은 다시 그릴 때마다 새로 생겨 떠나도 change 가 안 올 수 있다. 글은 언제나 도우미 창의 칸에도 있다
function fuelDone() { for (const k in fuelWas) fuelMy(k, $(FUEL_MY[k]), true); }
// 무엇을 적어야 하나 — 다 됐으면 "". one = 지금 펫 쪽 칸만 본다(작은 창에는 그 칸뿐이다)
function fuelNeed(one) {
  const p = fuelPet(fuel), k = [p, ...(one ? [] : ["off", "on"])].find(k => fuel.bad[k]);
  if (k) return /^\d+([:：][0-5]\d)?$/.test($(FUEL_MY[k]).value.trim()) ? `1초부터 ${svsMs(SVS_MARCH_MAX)}까지 적을 수 있습니다` : `못 읽는 시간입니다 — ${FUEL_HOW}로 적으세요`;
  return volleyKnown(fuel) ? "" : `${fuelPets()} 행군 시간을 적으세요 — ${FUEL_HOW}`;
}
const fuelNoteHtml = () => `<span class="warn sm">${fuelNeed(true)}</span>`;
function fuelNote() {
  const t = fuelNeed(), e = $("fMyNote");
  if (e.textContent !== t) e.textContent = t;
  hide(e, !t);
  for (const k in FUEL_MY) $(FUEL_MY[k]).classList.toggle("need", fuel.bad[k] || (!!t && k === fuelPet(fuel) && fuel[k] == null));
}
// 상대를 눌렀는데 내 행군을 모르면 세지 않고 적을 칸으로 보낸다
function fuelReady(w) {
  if (volleyKnown(fuel)) return true;
  if (volleyOn()) fuelFold = "set";
  fuelEdit = false; draw();
  const e = pip && w === pip.document.defaultView ? pip.document.querySelector("[data-my]") : $(FUEL_MY[fuelPet(fuel)]);
  if (e) { e.focus(); if (e.select) e.select(); }
  return false;
}

// ── 작은 창 ──
// 행군을 모를 때와 적고 있는 동안에만 칸을 보인다(두 자리를 적는 사이 사라지지 않게). 대기 중에는 늘 보인다
const fuelPipAsk = () => !volleyKnown(fuel) || fuelPet(fuel) in fuelWas;
const fuelPipField = () => `<label class="row sm">내 행군 <input class="in sec" data-my="${fuelPet(fuel)}" autocomplete="off" aria-label="내 행군 시간(${fuelPets()})" placeholder="0:45"></label>`;
function fuelPipFill() {                            // 작은 창의 칸은 그릴 때마다 새로 생긴다 — 적던 글은 helper.js 의 paint 가 지킨다
  const e = pip.document.querySelector("[data-my]");
  if (!e) return;
  const v = $(FUEL_MY[e.dataset.my]).value;
  if (e.value !== v) e.value = v;
  e.classList.toggle("need", fuelNeed(true) !== "");
}
function fuelPip(now) {
  const rows = fuelRows(fuel, now), hero = fuelHero(rows), t = fuelTarget(fuel, now);
  if (!fuelFoes(st, fuel).length && !rows.length) return `<div class="mid"><h3>상대를 먼저 적으세요</h3><p>도우미 창의 주유 탭에서 이름과 행군을 적습니다.</p></div>`;
  if (!rows.length) return `<div class="row">${fuelPipField()}<span class="grow"></span>${fuelPetBtn(true)}</div><p class="sub sm">${fuelNeed(true) ? fuelNoteHtml() : volleyOn() ? "메인이 집결을 거는 순간 그 상대만 누르세요. 앞 집결은 안 눌러도 됩니다." : "상대가 집결을 거는 순간 누르세요."}${set.sound && !canSound() ? " 눌러야 소리도 켜집니다." : ""}</p>` + fuelGrid(now, false, 8, true);
  if (volleyOn()) return volleyPip(now);
  const ask = fuelPipAsk(), rest = rows.filter(x => x !== hero && x.state !== "sent"), sent = rows.filter(x => x.state === "sent").pop();
  const q = rest.length ? `<span>이어서</span>` + rest.slice(0, 3).map(x => `<span class="qi"><span class="cut">${esc(x.run.name) || "상대"}</span><b>${num("fq" + x.id, x.state === "none" ? svsMs(x.left) : x.state === "late" ? "지남" : fuelWait(x.wait))}</b></span>`).join("")
    : sent && hero ? `<span class="cut">${esc(sent.run.name)} 보냄 · ${fuelDiff(sent.diff)}</span>` : "";
  return `<div class="row">${ask ? fuelPipField() : ""}${fuelPetBtn(ask)}<span class="grow"></span>${fuelUndo(t, "s")}</div>` +
    (hero ? fuelHeroHtml(hero, now, true) : `<div class="cd"><div class="who"><span class="sub sm">모두 보냄</span><b class="cut">${esc(sent.run.name) || "상대"}</b><span class="sm ${sent.diff < 0 ? "warn" : "sub"} cut">${fuelDiff(sent.diff)}</span></div>${btn("fback", sent.id, "↶ 안 보냄", "s")}</div>`) +
    `<div class="q">${q}</div>` + fuelGrid(now, true, 8);
}

// ── 누르기 ──
const FUEL_DO = {
  ...VOLLEY_DO,
  ffoe: (v, now, w) => { if (!fuelReady(w)) return; fuelPage = 0; fuelTap(st, fuel, v, now); if (!$("fixLeft").value.trim()) fuelPin = null; }, faim: v => { fuel.aim = v; fuelPin = null; }, fpage: () => { fuelPage++; },
  fundo: (v, now) => {
    const c = fuelCancel(st, ui, fuel, v, now); if (!c) return;
    keepAim(st, ui, now); saveLive();
    say((c.run.name || "상대") + (c.both ? " 취소 — 카랠에서도 지웠습니다" : " 취소"));
  },
  fsent: (v, now) => { const r = fuel.runs.find(r => r.id === v), my = fuelMarch(fuel); if (r && my != null) r.sent = now + my * SVS_MS; },
  fback: v => { const r = fuel.runs.find(r => r.id === v); if (r) r.sent = null; },
  fpet: v => { fuel.pets = v === "on"; fuelFields(); },
  fsync: (v, now) => {
    const t = fixTarget(now), e = $("fixLeft"), x = fuelSync(fuel, t && t.id, v, e.value, now);
    if (x.err) return say(x.err);
    fuelPin = null; e.value = ""; if (volleyOn()) fuelFold = null;
    say(`${t.name || "상대"} — ${v === "g" ? "집결" : "도착까지"} ${svsMs(x.sec)} 남은 것으로 맞췄습니다`);
  },
  fedit: () => { fuelEdit = !fuelEdit; if (volleyOn()) fuelFold = null; draw(); if (fuelEdit) $("addName").focus(); },
  fadd: () => {
    const x = fuelAdd(fuel, $("addName").value, $("addMarch").value);
    if (x.err) return say(x.err);
    $("addName").value = $("addMarch").value = ""; $("addName").focus(); fuelEdit = true;
    say(`${x.foe.name} 행군 ${x.foe.march}초 — ${x.old ? "고쳤습니다" : "적었습니다"}`);
  },
  fdel: (v, now) => { if (!fuelDel(fuel, v, now)) say("세고 있는 상대입니다 — 먼저 취소하세요"); },
};
// 여유 · 알림 칸. 적는 대로 저장하고, 못 읽는 글은 떠날 때 되돌린다
function fuelField(id, leave) {
  const [k, max, up, min] = { fSlack: ["slack", FUEL_SLACK_MAX, true, 0], fLead: ["lead", FUEL_LEAD_MAX, true, 1] }[id];
  const text = $(id).value.trim(), v = text ? fuelSec(text, max, up, min) : newFuel()[k];
  if (text && v == null) { if (leave) { $(id).value = fuel[k]; say(`${min}~${max} 사이의 초로 적으세요`); } return; }
  if (!text && !leave) return;              // 여유 · 알림을 지우고 새로 적는 중
  fuel[k] = v; if (leave) $(id).value = v;
  saveFuel(); draw();
}
function fuelListen() {
  volleyListen();
  for (const k in FUEL_MY) for (const t of ["input", "change"]) $(FUEL_MY[k]).addEventListener(t, e => fuelMy(k, $(FUEL_MY[k]), t === "change"));
  for (const id of ["fSlack", "fLead"]) { $(id).addEventListener("input", () => fuelField(id)); $(id).addEventListener("change", () => fuelField(id, true)); }
  const enter = f => e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); f(); } };
  for (const id of ["addName", "addMarch"]) $(id).addEventListener("keydown", enter(() => { FUEL_DO.fadd(); saveFuel(); draw(); }));
  $("fixLeft").addEventListener("keydown", enter(() => say("게임이 그 시간이 되는 순간 「집결 중」이나 「행군 중」을 누르세요")));
  for (const t of ["focus", "input"]) $("fixLeft").addEventListener(t, () => { const r = t === "focus" || $("fixLeft").value.trim() ? fixTarget(clockNow()) : null; fuelPin = r && r.id; });   // 지우면 놓는다
}
// 카랠의 누르기 · 취소를 따라간다. 누를 때마다 · 0.1초마다 부른다
function fuelStep(now, ring) {
  const a = fuelSweep(fuel, now), msg = [], b = fuelMirror(st, fuel, now, t => msg.push(t)), c = volleySweep(fuel, now), v = ring && volleyTick(fuel, now);
  fuelKeepAim(fuel, now);
  if (a || b || c || v) saveFuel();
  if (msg.length) say((note && now < note.until ? [note.text] : []).concat(msg).join(" · "), 12);
  if (beats && !volleyPressing(now)) hush();
  if (v) volleyRing(v, now);
  if (ring && volleyOn()) { if (volleyReady(fuel, fuelRang, now)) cue("ready"); }
  else if (ring) { const c = fuelCue(fuel, fuelRang, now); if (c) cue(c); }
}
