"use strict";
// 도우미 창 + 게임 위 작은 창. 두 화면이 같은 상태를 그린다.
var clockNow = () => Date.now();                  // 시험에서 바꿀 수 있게 var
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
let plan = null, st = svsNewState(), ui = newUi(), set = { sound: true, clock: 0 }, place = {};
let view = "r", page = 0, pip = null, note = null, lineups = [], luSel = null, adding = false, chatFail = null, armed = null, cueAt = 0, ac = null, down = false;

// ── 저장 ────────────────────────────────────────────────────
const put = o => chrome.storage.local.set(o).then(() => true, () => { say("저장하지 못했습니다 — 창을 닫으면 진행 중인 콜이 사라집니다", 15); return false; });   // → 저장됐나
const saveLive = () => put({ live: liveOf(st, ui) });
const rebuild = live => { ({ st, ui } = makeState(plan || {}, live, set.clock)); };
function say(text, sec = 8) { note = { text, until: clockNow() + sec * 1000 }; draw(); }

// 지금 쓰는 주소. 비어 있으면 처음 주소이고, 저장된 주소를 쓸 수 없어도 그대로 돌려준다 — 쓰는 쪽이 addrAt · siteBase 로 가린다
const addrOf = k => String(set[k] || ADDR[k].first);

// ── 조각 ────────────────────────────────────────────────────
// 숫자는 자리만 만들고 따로 채운다 — 숫자만 바뀔 때 버튼을 다시 만들면 누르는 순간 클릭이 사라진다
let NUM = {};
const num = (key, text, cls = "") => { NUM[key] = text; return `<span data-n="${key}" class="${cls}"></span>`; };
const btn = (a, v, text, cls = "", x = "") => `<button class="b ${cls}" data-a="${a}" data-v="${esc(v)}" ${x}>${text}</button>`;
const left = s => s <= 0 ? "지금!" : s < 60 ? String(Math.ceil(s)) : svsMs(s);
const gname = gid => esc(svsGrpNm(svsGroup(st, gid)));
const foeName = rid => { const r = svsRally(st, rid); return r ? esc(svsRallyNm(r)) : "상대"; };
const toFoe = cl => `${gname(cl.grp)} → ${callFoes(st, ui, cl).map(foeName).join(" · ") || "상대"}`;   // 맨 앞이 이 콜을 세운 상대

// 상대 버튼 격자 — 카랠과 주유가 같이 쓴다. 진행 중인 상대를 누르면 새로 세지 않고 「취소할 상대」로 고른다
//   o {all 상대들, on(상대) 진행 중인 집결 {id, sel 고름} 또는 null, name · sub(상대) 적을 글, tap · aim · turn 동작 이름, page 몇 쪽, tip 고르기 설명}
function gridHtml(o, small, max, fill) {
  const all = o.all, on = o.on, many = all.length > max, per = many ? max - 1 : max, pages = Math.ceil(all.length / per);
  const turn = max < 12, from = turn ? o.page % pages * per : 0, show = many ? all.slice().sort((a, b) => !!on(a) - !!on(b)).slice(from, from + per) : all;   // 많으면 아직 안 건 상대 먼저
  const n = show.length + many, cols = n > 6 || (small && n === 4) ? 4 : Math.min(3, n);
  const cell = c => { const r = on(c), nm = esc(o.name(c)), sel = !!r && r.sel;
    return r ? `<button class="foe run${sel ? " sel" : ""}" data-a="${o.aim}" data-v="${r.id}" data-id="${c.id}" aria-pressed="${sel}" title="${nm} — ${o.tip}"><b>${nm}</b><small>${sel ? "고름" : "진행 중"}</small></button>`
      : `<button class="foe" data-a="${o.tap}" data-v="${c.id}" data-id="${c.id}" title="${nm}"><b>${nm}</b><small>${o.sub(c)}</small></button>`; };
  return `<div class="foes${small ? " t" : ""}${fill ? " fill" + (n <= 3 ? " one" : "") : ""}" data-c="${cols}">${show.map(cell).join("")}${many ? turn ? btn(o.turn, "", `외 ${all.length - show.length}명 ▸`, "s") : `<span class="sm mut">외 ${all.length - show.length}명은 작은 창에</span>` : ""}</div>`;
}
function foesHtml(now, small, max, fill) {
  const run = runFoes(st, now), on = c => { const r = run.find(r => r.city === c.id); return r ? { id: r.id, sel: !!ui.aim && ui.aim.rid === r.id } : null; };
  return gridHtml({ all: foesOf(st), on, name: svsNm, sub: c => { const g = svsEnemyGroup(st, c.id); return g ? "→ " + gname(g) : "조 없음"; }, tap: "foe", aim: "aim", turn: "page", page, tip: "취소할 상대로 고릅니다" }, small, max, fill);
}
const outNames = cl => leftOut(st, cl).map(c => esc(svsNm(c)));
function heroHtml(x, now, asking) {
  if (x) {
    const cl = svsCallOf(st, x.cid), out = asking ? [] : outNames(cl), s = x.wait <= 0 ? "now" : x.wait <= 5 ? "soon" : "wait";
    return `<div class="cd ${s}"><div class="who"><span class="sub sm cut">${toFoe(cl)} · 다음</span><b class="cut">${esc(x.name)}</b>${out.length ? `<span class="warn sm cut">${out[0]}${out.length > 1 ? ` 외 ${out.length - 1}명` : ""} 빠짐</span>` : ""}</div>${num("hero", left(x.wait), "n" + (x.wait >= 60 ? " l" : ""))}${btn("open", x.cid + "|" + x.id, "열었음", s === "now" ? "go" : "")}</div>`;
  }
  const foes = st.rallies.filter(r => r.side === "en" && svsLand(r) > now).sort((a, b) => svsLand(a) - svsLand(b));
  const mine = st.rallies.filter(r => r.side === "us" && svsLand(r) > now).sort((a, b) => svsLand(a) - svsLand(b));
  const all = st.calls.length && st.calls.every(cl => openedOf(st, cl, now) === cl.items.length);
  const r = foes[0] || mine[0], cap = !st.calls.length ? "받는 조 없음" : all ? "모두 열었음" : "여는 시각이 모두 지남";
  return `<div class="cd"><div class="who"><span class="sub sm">${cap}</span><b class="cut">${r ? esc(svsRallyNm(r)) + " 도착까지" : "모두 도착함"}</b></div>${r ? num("land", svsMs((svsLand(r) - now) / 1000), "n l") : ""}</div>`;
}
// 다음 차례들 — 여는 시각이 지났는데 아직 「열었음」을 안 누른 사람은 버튼으로 남긴다
function queueHtml(q, hero, max) {
  const rest = q.filter(x => x !== hero);
  if (!rest.length) return `<div class="q">${hero ? "이어서 없음 — 마지막 차례" : ""}</div>`;
  const due = rest.filter(x => x.wait <= 0), next = rest.filter(x => x.wait > 0);
  return `<div class="q">${due.slice(-2).map(x => btn("open", x.cid + "|" + x.id, esc(x.name) + " 열었음", "go xs")).join("")}${next.length ? "<span>이어서</span>" : ""}${next.slice(0, max - Math.min(2, due.length)).map(x => `<span class="qi"><span class="cut">${esc(x.name)}</span><b>${num("q" + x.cid + x.id, left(x.wait))}</b></span>`).join("")}</div>`;
}
const STATE = { ok: ["g", "복사됨"], changed: ["w", "바뀜 — 다시 복사"], fail: ["r", "복사 안 됨"], none: ["", "복사 전"] };
function copyHtml(cid, now, small) {
  const s = orderState(st, ui, cid, now);
  return btn("copy", cid, small ? `📣 ${st.calls.length > 1 ? gname(svsCallOf(st, cid).grp) + " " : "오더 "}복사` : "📣 복사", "s" + (s === "changed" ? " warn" : small ? "" : " pri")) + `<span class="pill ${STATE[s][0]}">${STATE[s][1]}</span>`;
}
// 취소한 상대 때 이미 연 우리 집결은 어떻게 됐나 — 답을 안 해도 된다(진행 중으로 친다). 카운트다운을 가리지 않는 자리에만 놓는다
function leftHtml(x, tall) {
  if (!x) return "";
  const names = x.rows.map(r => esc(r.name)), foes = x.foes.map(foeName).join(" · "), out = st.calls.some(cl => leftOut(st, cl).some(c => x.rows.some(r => r.id === c.id)));
  return `<div class="left${tall ? " card" : ""}"><div class="row sm"><span class="pill w cut">${esc(x.nm)} 취소</span><b class="cut grow" title="${names.join(" · ")}">${names.length > 3 ? names[0] + ` 외 ${names.length - 1}명` : names.join(" · ")}</b><span class="mut">${out ? "콜에서 빠짐" : "이미 열었음"}</span></div>` +
    (foes ? `<p class="sm warn${tall ? "" : " cut"}">⚠ ${foes}도 받는 집결 — 취소하면 거기서도 빠집니다</p>` : "") +
    `<div class="picks" data-c="2">${btn("own", x.by + "|free", "우리 집결도 취소", "warn")}${btn("own", x.by + "|keep", "우리 집결은 진행 중")}</div></div>`;
}
// 취소 버튼 — 지울 상대의 이름을 언제나 적는다
const undoBtn = (rid, cls) => btn("undo", rid, `↶ <span class="cut">${foeName(rid)}</span> 취소`, "un " + cls, `title="${foeName(rid)} — ${undoWhat(rid)}"`);
function undoHtml(now, cls) { const r = undoTarget(st, ui, now); return r ? undoBtn(r.id, cls) : ""; }
// 그 상대를 취소하면 콜이 어떻게 되나
function undoWhat(rid) {
  const cl = foeCall(st, rid), sh = !cl && ui.share[rid] && svsCallOf(st, ui.share[rid]), back = st.calls.filter(c => c !== cl && c !== sh && c.auto !== rid && c.vs === rid).map(c => gname(c.grp));
  const main = cl ? `${gname(cl.grp)} 콜도 지움${cl.vs !== rid && svsRally(st, cl.vs) ? ` (${foeName(cl.vs)} 뒤에 도착하던 콜)` : ""}` : sh ? `${gname(sh.grp)} 콜은 남음` : back.length ? "" : "받는 조 없음";
  return [main, back.length ? `${back.join(" · ")} 콜은 앞당겨짐` : ""].filter(Boolean).join(" · ");
}
// 고르는 화면의 묶인 리더 — 이름과 풀릴 때까지 남은 시간. 콜 없이 남은 집결은 누르면 바로 풀린다
function busyHtml(all, tall) {
  if (!all.length) return "";
  const max = tall ? 8 : 3, show = all.slice(0, max), own = all.filter(x => x.rid), foes = [...new Set(own.flatMap(x => x.foes))].map(foeName).join(" · ");
  const cell = x => { const t = num("f" + (x.rid || x.id), svsMs(x.wait)), nm = `<b class="cut">${x.foes.length ? "⚠ " : ""}${esc(x.name)}</b>`;
    return x.rid ? btn("free", x.rid, `${nm}<small>${t} 뒤</small>`, x.foes.length ? "warn" : "", `title="${esc(x.name)} — 이 집결을 취소한 것으로 하고 바로 풉니다"`) : `<button class="b" disabled title="${gname(svsCallOf(st, x.cid).grp)} 콜에 들어 있습니다">${nm}<small>콜 ${t}</small></button>`; };
  const more = own.length > 1 ? btn("free", own.map(x => x.rid).join(","), `<b>모두</b><small>${own.length}명 취소</small>`) : "";
  return (foes ? `<p class="sm warn">⚠ 는 ${foes}도 받는 집결 — 취소하면 거기서도 빠집니다</p>` : "") +
    `<div class="picks busy" data-c="${tall ? Math.min(4, Math.max(3, show.length + !!more)) : 4}">${show.map(cell).join("")}${more}</div>` + (all.length > max && (tall || usableGroups(st).length <= 4) ? `<p class="sm mut">외 ${all.length - max}명${tall ? "" : "은 도우미 창에"}</p>` : "");
}
// 사람이 골라야 하는 상대 집결
function askHtml(ask, now, tall) {
  const busy = busyOf(st, ui, ask, now), own = busy.some(x => x.rid), tap = " 취소한 집결이면 누르세요.";
  const nm = foeName(ask.rid), head = (tag, cls, text) => `<div class="row"><span class="pill ${cls}">${tag}</span><b class="grow cut">${text}</b>${undoBtn(ask.rid, "s")}</div>`;
  const x = ask.why === "late" ? lateOf(st, ask, now) : null;
  if (x) {
    const w = esc(svsNm(svsCity(st, x.worst))), drop = x.drop.map(id => esc(svsNm(svsCity(st, id))));
    const why = x.over > 0 ? `<b>${w}</b> — 지금 열어도 <b class="bad">${num("over", String(Math.ceil(x.over)))}초 늦습니다.</b>` : `<b>${w}</b> — 여는 시각까지 ${SVS_MIN_OPEN}초도 안 남았습니다.`;
    return head("못 맞춤", "r", `${gname(ask.gid)} → ${nm}`) + `<p class="sm">${why}</p><div class="picks" data-c="${x.keep.length ? 2 : 1}">${btn("late", ask.rid + "|delay", `전원 ${num("delay", String(x.delay))}초 늦춰 걸기`, "pri")}${x.keep.length ? btn("late", ask.rid + "|drop", `${drop.length > 1 ? drop.length + "명" : drop[0]} 빼고 걸기`) : ""}</div>${own ? `<p class="sm sub">집결 중이라 빠짐 — 취소한 집결이면 누르세요</p>` + busyHtml(busy, tall) : ""}`;
  }
  const gs = usableGroups(st), cols = gs.length > 4 ? 4 : Math.max(2, Math.min(gs.length, tall ? 2 : 4));
  const none = !gs.some(g => svsGroupFree(st, g.id, now).ids.length);
  const n = g => svsGroupFree(st, g.id, now).ids.length, back = ask.why === "free" && svsGroup(st, ask.gid) && n(svsGroup(st, ask.gid));
  const why = back ? `${gname(ask.gid)} — 다시 쓸 수 있습니다. 바로 고르세요.` : ask.why === "free" && own ? `${gname(ask.gid)} 모두 집결 중입니다.${tap}` : none ? "지금 쓸 리더가 있는 조가 없습니다." + (own ? tap : " 다른 콜이 끝나면 고르세요.") :
    { free: `${gname(ask.gid)}에 지금 쓸 리더가 없습니다. 다른 조를 고르세요.`, full: "한꺼번에 세울 수 있는 콜 8개가 찼습니다. 끝난 뒤 고르세요." }[ask.why] || (own ? "받을 조를 고르세요." + tap : "어느 조가 받을까요? 시간은 이미 재고 있습니다.");
  return head(ask.why === "none" ? "조 없음" : "못 받음", "w", nm + " 집결 시작") + `<p class="sm sub">${why}</p><div class="picks${busy.length || ask.why === "free" || (!tall && gs.length > 4) ? " one" : ""}" data-c="${cols}">${gs.map(g => btn("pick", ask.rid + "|" + g.id, `${gname(g.id)} <br><small>${n(g) < g.ids.length ? n(g) + "/" : ""}${g.ids.length}명</small>`, "pri", n(g) ? "" : "disabled")).join("")}</div>${busyHtml(busy, tall)}`;   // 묶인 리더는 조 버튼 아래 — 풀어도 조 버튼이 움직이지 않는다
}

function pipHtml(now) {
  if (!plan) return `<div class="mid"><h3>배치가 없습니다</h3><p>도우미 창의 설정에서 플래너 글을 붙여넣으세요.</p></div>`;
  const q = queueOf(st, now), hero = heroOf(q), x = questionOf(st, ui, now);
  if (ui.asks.length) {                              // 묻는 상대의 취소는 위에, 고른(안 골랐으면 마지막에 누른) 상대의 취소는 아래 줄에
    const t = undoTarget(st, ui, now), other = t && t.id !== ui.asks[0].rid ? undoBtn(t.id, "xs") : "";
    return askHtml(ui.asks[0], now) + `<div class="grow"></div>` +
      (hero || other ? `<div class="q">${hero ? `<span class="cut">다음 <b>${esc(hero.name)}</b></span><b class="warn">${num("strip", left(hero.wait))}</b>${hero.wait <= 0 ? btn("open", hero.cid + "|" + hero.id, "열었음", "go xs") : ""}` : ""}<span class="grow"></span>${other}</div>` : "") + foesHtml(now, true, 4);
  }
  if (!st.calls.length && !undoTarget(st, ui, now)) return `<div class="row"><b class="grow">대기 중</b>${soundHtml()}</div>${x ? leftHtml(x) : `<p class="sub">상대가 집결을 거는 순간 누르세요.</p>`}` + foesHtml(now, false, 8, true);
  const aim = aimedCall(st, ui), cid = aim ? aim.cid : hero ? hero.cid : (st.calls[st.calls.length - 1] || {}).cid, state = c => orderState(st, ui, c, now);
  const other = st.calls.find(cl => cl.cid !== cid && ["changed", "fail"].includes(state(cl.cid)));
  const again = other ? btn("copy", other.cid, "📣 " + (state(other.cid) === "fail" ? "복사 안 됨 · " : "바뀜 · ") + gname(other.grp), "s warn") : "";
  const copyRow = aim ? (other ? btn("copy", cid, "📣 " + gname(aim.grp), "s" + (state(cid) === "changed" ? " warn" : "")) + again : copyHtml(cid, now, true)) : again || (!cid || !hero ? `<span class="pill g">${cid ? "진행 중" : "조 없이 진행"}</span>` : copyHtml(cid, now, true));
  return `<div class="row">${copyRow}<span class="grow"></span>${undoHtml(now, "s")}</div>` +
    heroHtml(hero, now, !!x) + queueHtml(q, hero, 3) + leftHtml(x) + foesHtml(now, true, 8);
}
function soundHtml() {
  if (!set.sound) return `<span class="mut sm">소리 끔</span>`;
  return canSound() ? `<span class="mut sm">소리 켬</span>` : btn("wake", "", "🔈 눌러서 소리 켜기", "s");
}
function helperHtml(now) {
  if (!plan) return `<div class="mid"><div class="g">📋</div><h3>배치가 없습니다</h3><p>플래너 ⚙ 탭에서 「JSON 내보내기」 글을 복사해<br>설정에 붙여넣으면 시작할 수 있습니다.</p>${btn("tab", "s", "설정에서 가져오기", "pri")}</div>`;
  const q = queueOf(st, now), hero = heroOf(q), n = foesOf(st).length;
  const pop = btn("pip", "", pip ? "작은 창 닫기" : "작은 창으로 띄우기", "grow" + (pip ? "" : " pri"));
  const live = st.calls.length || undoTarget(st, ui, now);
  let h = foesHtml(now, live && n > 3, 12);
  if (ui.asks.length) h += `<section class="card">${askHtml(ui.asks[0], now, true)}</section>` + (ui.asks.length > 1 ? `<p class="sm warn">고를 것이 ${ui.asks.length - 1}개 더 있습니다</p>` : "");
  else h += leftHtml(questionOf(st, ui, now), true);
  if (!live) return h + `<div class="mid"><div class="g">⏱</div><h3>대기 중</h3><p>상대가 집결을 거는 순간 위의 버튼을 누르면<br>이어 둔 조의 여는 시각과 오더가 나옵니다.</p>${btn("pip", "", pip ? "작은 창 닫기" : "작은 창으로 띄우기", pip ? "" : "pri")}${soundHtml()}</div>`;
  h += `<section class="card hero">${heroHtml(hero, now, true)}</section>`;
  const aim = aimedCall(st, ui), cl = aim || svsCallOf(st, hero ? hero.cid : (st.calls[st.calls.length - 1] || {}).cid), tg = undoTarget(st, ui, now);
  const what = tg && (runFoes(st, now).length > 1 || st.calls.length > 1) ? `<p class="sm sub cut what">${ui.aim && ui.aim.rid === tg.id ? "고른 상대" : "마지막에 누른 상대"} <b>${foeName(tg.id)}</b> 취소 → ${undoWhat(tg.id)}</p>` : "";
  const end = `<div class="grow"></div>${what}<div class="row">${undoHtml(now, "grow")}${pop}</div>`;
  if (!cl) return h + end;
  if (st.calls.length > 1) h += `<div class="foes t" data-c="${Math.min(4, st.calls.length)}">${st.calls.map(c => { const s = orderState(st, ui, c.cid, now); return btn("sel", c.cid, (st.calls.length > 2 ? gname(c.grp) : toFoe(c)) + (s === "changed" ? " ⚠" : ""), "s" + (c === aim ? " pri" : c === cl ? " at" : ""), `aria-pressed="${c === aim}" title="${toFoe(c)}"`); }).join("")}</div>`;
  const en = svsRally(st, cl.vs), base = en ? svsLand(en) : cl.land, t = ms => svsUtc(ms + set.clock * 1000);
  const rows = svsSyncRows(st, now, cl.cid).map(w => { const r = w.done ? svsRally(st, w.done) : null; return { w, r, land: r ? svsLand(r) : w.delta != null ? w.goal + w.delta * 1000 : w.goal }; });
  const li = x => { const w = x.w, late = !x.r && w.state !== "done" && w.wait <= 0, dv = x.r ? (x.r.t0 - w.start) / 1000 : 0;
    const mid = w.state === "done" ? `${x.r ? t(x.r.t0) + " " : ""}열었음${Math.abs(dv) > SVS_OPEN_TOL ? ` <span class="warn">${svsSgn(dv)}초</span>` : ""}` : w.state === "busy" ? `<span class="warn">다른 집결 중</span>` : t(w.start) + " 열기";
    return [x.land, `<li><b class="cut">${esc(svsNm(w))}</b><span class="sub sm">${mid}</span>${x.r ? btn("unopen", cl.cid + "|" + w.id, "↶", "xs", 'title="열었음 되돌리기" aria-label="열었음 되돌리기"') : late && w.state !== "busy" ? btn("open", cl.cid + "|" + w.id, "열었음", "go xs") : ""}<span class="t">${svsSgn((x.land - base) / 1000)}초</span></li>`]; };
  const list = rows.map(li).concat(en ? [[base, `<li class="en"><b class="cut">${foeName(en.id)}</b><span class="sub sm">상대</span><span class="t">${t(base)}</span></li>`]] : []).sort((a, b) => a[0] - b[0]);
  const o = orderOf(st, cl.cid, now), clash = svsCallClash(st, cl), out = outNames(cl), busy = leftOut(st, cl).every(c => svsBusy(st, c.id, now)), done = rows.every(x => x.w.state === "done");
  const warn = clash.overlap.length ? `${clash.overlap.map(c => gname(svsCallOf(st, c).grp)).join(" · ")} 콜과 도착 시각이 겹칩니다` : clash.order.length ? `${foeName(clash.order[0])} 집결이 이 조보다 먼저 닿습니다` : "";
  if (!ui.asks.length) h += `<section class="card"><h3>캐슬 도착 순서 <span class="pill cut">${gname(cl.grp)}${list.length > 9 ? " · 외 " + (list.length - 9) + "명" : ""}</span><span class="grow"></span>${btn("push", cl.cid + "|-1", "−1초", "s", done ? "disabled" : "")}${btn("push", cl.cid + "|1", "+1초", "s", done ? "disabled" : "")}</h3><ul class="tl">${list.slice(0, 9).map(x => x[1]).join("")}</ul>${out.length ? `<p class="sm warn">${out.join(" · ")} 빠짐${busy ? " — 아직 집결 중" : ""}</p>` : ""}${warn ? `<p class="sm warn">⚠ ${warn}</p>` : ""}</section>`;
  h += `<section class="card"><h3>오더 <span class="grow"></span>${done ? '<span class="pill g">모두 열었음</span>' : copyHtml(cl.cid, now)}</h3><div class="ord">${esc(o.text)}</div></section>`;
  return h + end;
}

// ── 조이너 ──────────────────────────────────────────────────
// 답은 편성이 바뀔 때만 다시 계산한다(그리기는 0.1초마다 돈다)
let solved = null;
const curLu = () => lineups.find(x => luKey(x) === luSel) || null;
function answer() { const lu = curLu(), base = siteBase(addrOf("site")); if (!solved || solved.lu !== lu || solved.base !== base) solved = lu && { lu, base, ...solveLineup(lu, base) }; return solved; }
const MODE = { rally: ["", "공성"], defender: ["g", "수성"] }, CLS = { infantry: ["i", "보병"], lancer: ["l", "창병"], marksman: ["m", "궁병"] };
const shape = id => { const [c, n] = CLS[byId[id].cls]; return `<i class="hx ${c}" title="${n}">${n[0]}</i>`; };
const cellHtml = ids => `<div class="hc${ids.length > 1 ? " or" : ""}"><span>${ids.map(shape).join("")}</span><b>${ids.map(id => esc(HN(byId[id]))).join("/<wbr>")}</b></div>`;
function sheetHtml(a, lu) {
  const one = c => `<div class="heroes">${c.cells.map(cellHtml).join("")}${`<div class="hc"><span><i class="hx no">–</i></span><b class="mut">시트 빈칸</b></div>`.repeat(c.blank)}</div>
    <p class="sm sub">${c.alt.length ? "대안 " + esc(c.alt.join(" · ")) : "시트가 대안을 적지 않았습니다"} · 우리 공식으로 <b>×${c.mul.toFixed(3)}</b>${c.un.length ? ` <span class="warn" title="버킷이 확정되지 않아 배율에 넣지 못합니다">(${esc(c.un.join("·"))} 빼고)</span>` : ""}</p>${c.note ? `<p class="sm mut nt" title="${esc(c.note)}">비고 ${esc(c.note)}</p>` : ""}`;
  const head = c => `<span class="pill g">Gen ${c.g}</span>`;
  if (a.sheet.length === 1) return `<section class="card"><h3>📋 시트 조합 ${head(a.sheet[0])}</h3>${one(a.sheet[0])}</section>`;
  if (a.sheet.length) return `<section class="card"><h3>📋 시트 조합 <span class="pill w">시트가 답을 ${a.sheet.length}개 적음</span></h3>${a.sheet.map(c => `<p class="sm sub lb">${head(c)} ${esc(c.label)}</p>${one(c)}`).join("")}</section>`;
  const why = lu.l.filter(Boolean).length < 2 ? "리더가 둘 이상이어야 시트에서 행을 찾습니다." : a.near.length ? `같은 리더로는 <b>${a.near.join(" · ")}</b> 행이 있습니다.` : "이 리더 조합은 시트에 없습니다.";
  return `<section class="card"><h3>📋 시트 조합</h3><p class="sub">이 편성의 시트 행이 없습니다.<br>${why}</p></section>`;
}
function joinHtml() {
  if (!lineups.length) return `<div class="mid"><div class="g">🧩</div><h3>넣어 둔 편성이 없습니다</h3><p>편성 계산기에서 「🔗 링크 복사」를 눌러<br>아래에 붙여넣으세요.</p></div>`;
  const row = x => { const k = luKey(x), on = k === luSel, [c, m] = MODE[x.m], names = esc(leadersOf(x).map(HN).join(" · ")), g = x.g === "99" ? "세대 전체" : "Gen " + x.g + " 이하";
    return `<div class="lu${on ? " on" : ""}"><button data-a="lu" data-v="${esc(k)}" aria-pressed="${on}" title="${names} · ${g}"><span class="pill ${c}">${m}</span><span class="grow cut">${names}</span><span class="sm mut">${x.g === "99" ? "전체" : "G" + x.g}</span><b>${ratioOf(x).text}</b></button>${on ? btn("ludel", k, isArmed("lu" + k) ? "한 번 더" : "✕", "xs" + (isArmed("lu" + k) ? " warn" : ""), 'title="이 편성 빼기" aria-label="이 편성 빼기"') : ""}</div>`; };
  const list = `<div class="lus${lineups.length > 3 ? " many" : ""}">${lineups.map(row).join("")}</div>`, a = answer();
  if (adding || !a) return list;
  return list + sheetHtml(a, a.lu) + `<section class="card"><h3>🧮 계산 추천 <span class="pill">×${a.mul.toFixed(3)}</span></h3><div class="heroes">${a.pick.map(id => cellHtml([id])).join("")}</div>
    <p class="sm sub">시트 조이너 명단에서 공식으로 고른 넷입니다(이 편성의 시트 행은 안 봄). 어느 쪽이 맞는지는 가릴 수 없습니다.</p><p class="sm mut own">🎒 보유 조이너는 링크에 없어 반영되지 않습니다.</p></section>
    ${chatFail ? `<div class="ord full">${esc(chatFail)}</div>` : ""}<div class="row">${btn("chat", "", "💬 채팅용 복사", "pri grow")}${btn("linkon", "", "＋ 편성 링크 넣기", "grow")}</div>`;
}
function linkPreview() {
  const text = $("linkText").value, r = text ? readLink(text, siteBase(addrOf("site"))) : null;
  $("linkTag").hidden = !r; $("linkTag").className = "pill " + (r && r.ok ? "g" : "r"); $("linkTag").textContent = r && r.ok ? "읽었습니다" : "못 읽었습니다";
  $("linkMsg").textContent = r ? (r.ok ? `${MODE[r.lu.m][1]} · ${leadersOf(r.lu).map(HN).join(" · ")} · ${ratioOf(r.lu).text}` : r.err) : "";
  $("linkHint").textContent = r && !r.ok ? r.hint : ""; $("linkAdd").disabled = !(r && r.ok);
}
function linkAdd() {
  const r = readLink($("linkText").value, siteBase(addrOf("site")));
  if (!r.ok) return linkPreview();
  const x = addLineup(lineups, r.lu);
  lineups = x.list; luSel = x.key; chatFail = null; linkMode(false); saveLu();
  say(x.old ? "이미 있던 편성입니다 — 그 편성을 보여 줍니다" : "편성을 넣었습니다");
}
function linkMode(on) { adding = on; $("linkText").value = ""; linkPreview(); draw(); if (on) $("linkText").focus(); }
const saveLu = () => put({ lineups, luSel });

// ── 그리기 ──────────────────────────────────────────────────
let painting = false;                             // 다시 그리는 중 — 적던 칸이 사라지는 것을 떠난 것으로 보지 않는다
const shown = new WeakMap(), tall = new WeakMap(), slots = new WeakMap();
// 같은 자리의 버튼이 가리키는 것이 바뀌면 잠깐 쉬게 한다 — 보던 것과 다른 것이 눌리지 않게. 방금 사람이 고르거나 누른 결과면 쉬지 않는다
const HOLD_MS = 600, HOLD = new Set(["undo", "copy", "push", "open", "own", "pick", "late", "free", "foe", "aim", "learn", "ffoe", "faim", "fundo", "fsent", "fback", "vpush", "vundo", "vgo", "vmain"]), held = new WeakMap();
let cause = null;                                 // 지금 그리는 까닭이 된 누르기
const quiet = a => cause && (["sel", "aim", "page", "faim", "fpage"].includes(cause) || (cause === "foe" && !(a === "undo" && ui.aim)) || (cause === "ffoe" && !(a === "fundo" && fuel.aim) && !(a === "ffoe" && volleyOn())) || (cause === a && (a === "open" || a === "free")));
function holdMoved(root, now) {
  const was = slots.get(root) || {}, is = {}, n = {};
  for (const e of root.querySelectorAll("[data-a]")) {
    const a = e.dataset.a; if (!HOLD.has(a)) continue;
    const aims = a === "aim" || a === "faim", cell = a === "aim" ? "foe" : a === "faim" ? "ffoe" : a === "vpush" ? "vundo" : a, k = cell + (n[cell] = (n[cell] || 0) + 1), v = a + "|" + e.dataset.v, id = e.dataset.id, old = was[k];
    const same = !old || old.v === v || (id && old.id === id && (aims || cause));   // 같은 상대의 칸은, 저절로 도착해 「새 집결」 버튼으로 바뀔 때만 쉰다
    is[k] = { v, id, until: !same && !quiet(a) ? now + HOLD_MS : old && old.v === v ? old.until : 0 };
    if (((a === "undo" && cause === "foe" && ui.aim) || (a === "fundo" && cause === "ffoe" && fuel.aim)) && old) is[k].until = now + HOLD_MS;   // 고른 채 새 상대를 눌렀다 — 취소는 아직 고른 상대의 것이다
    held.set(e, is[k]);
  }
  slots.set(root, is);
}
function paint(root, make, now) {
  NUM = {};
  const html = make(now), fill = () => { for (const e of root.querySelectorAll("[data-n]")) if (e.textContent !== NUM[e.dataset.n]) e.textContent = NUM[e.dataset.n]; };
  if (shown.get(root) !== html) {
    if (down) return;                              // 누르는 중이면 손을 뗀 뒤에 다시 그린다
    const a = root.ownerDocument.activeElement, key = a && root.contains(a) && a.dataset.a ? [a.dataset.a, a.dataset.v] : null, typed = a && root.contains(a) && a.dataset.my ? { k: a.dataset.my, v: a.value, at: a.selectionStart } : null;
    const list = root.querySelector(".lus"), top = list ? list.scrollTop : 0;
    painting = true; root.innerHTML = html; painting = false; shown.set(root, html); holdMoved(root, now);
    for (const e of root.querySelectorAll("[data-c]")) e.style.setProperty("--c", e.dataset.c);
    if (root.id === "rep") afterReport(root);
    fill();                                        // 숫자까지 채운 높이로 맞춘다
    if (root.id) fitIn(root);
    const on = root.querySelector(".lu.on");       // 편성이 많으면 목록만 굴러간다 — 보던 자리와 고른 편성을 지킨다
    if (on) { on.parentNode.scrollTop = top; on.scrollIntoView({ block: "nearest" }); }
    if (key) { const e = [...root.querySelectorAll("[data-a]")].find(e => e.dataset.a === key[0] && e.dataset.v === key[1]); if (e) e.focus({ preventScroll: true }); }
    if (typed) { const e = root.querySelector(`[data-my="${typed.k}"]`); if (e) { e.value = typed.v; e.focus(); e.setSelectionRange(typed.at, typed.at); } }   // 적는 도중에 다시 그려도 글과 커서를 지킨다
  }
  for (const e of root.querySelectorAll("[data-a]")) if (held.has(e)) e.classList.toggle("hold", now < held.get(e).until);
  if (root.id && tall.get(root) !== root.clientHeight) fitIn(root);   // 아래 안내가 두 줄이 되면 자리가 줄어든다
  fill();
}
// 한 화면에 다 들어갈 때까지 한 단계씩 촘촘하게 — 리더 · 콜이 많거나 이름이 길 때만 걸린다
function fitIn(root) {
  const D = ["d1", "d2", "d3", "d4"];
  root.classList.remove(...D);
  for (const c of D) if (root.scrollHeight > root.clientHeight) root.classList.add(c);
  tall.set(root, root.clientHeight);
}
// 같은 값을 다시 넣어도 브라우저는 화면을 다시 계산한다(그리기는 0.1초마다 돈다) — 달라질 때만 넣는다
function hide(e, off) { if (e.hidden !== off) e.hidden = off; }
function draw() {
  const now = clockNow();
  keepAim(st, ui, now);
  sound();
  if (view === "r") paint($("rally"), helperHtml, now);
  if (view === "f") fuelDraw(now);
  if (view === "j") { hide($("linkBox"), !adding && lineups.length > 0); hide($("linkOff"), !lineups.length); paint($("joinOut"), joinHtml, now); }
  if (view === "p") paint($("rep"), reportHtml, now);
  if (pip) { paint(pip.document.body, set.mode === "f" ? fuelPip : pipHtml, now); if (set.mode === "f") fuelPipFill(); }   // 작은 창은 카랠 · 주유 중 마지막에 본 탭
  // 다른 탭을 보는 동안에도 카랠이 돌고 있으면 탭 이름에 남은 초를 적는다
  const hero = view === "r" ? null : heroOf(queueOf(st, now)), rt = view !== "r" && ui.asks.length ? "카랠 · 고르세요" : hero ? "카랠 · " + left(hero.wait) : "카랠";
  if ($("tabR").textContent !== rt) $("tabR").textContent = rt;
  $("tabR").classList.toggle("live", rt !== "카랠");
  const fh = view === "f" ? null : fuelNext(now), ft = fh ? "주유 · " + left(fh.wait) : "주유";
  if ($("tabF").textContent !== ft) $("tabF").textContent = ft;
  $("tabF").classList.toggle("live", ft !== "주유");
  const pt = view !== "p" && rep.s === "read" ? "리포트 · 읽는 중" : view !== "p" && rep.s === "done" && !rep.seen ? "리포트 · 읽음" : "리포트";
  if (view === "p" && rep.s === "done") rep.seen = true;
  if ($("tabP").textContent !== pt) $("tabP").textContent = pt;
  $("tabP").classList.toggle("live", pt !== "리포트");
  const on = note && now < note.until, text = on ? note.text : view === "r" ? "조 · 행군은 플래너에서 고칩니다" : view === "f" ? "카랠에서 누른 상대도 여기서 셉니다" : view === "j" ? (lineups.length ? `넣어 둔 편성 ${lineups.length}개` : "") : view === "p" ? (rep.s === "done" ? "다시 읽기: 게임 창에서 Ctrl+Shift+2" : "") : "";
  if ($("note").textContent !== text) $("note").textContent = text;
  $("note").classList.toggle("warn", !!on);
  drawFoot(!!on);
}
// 아래 링크: 카랠 · 설정 → 플래너, 조이너 → 보고 있는 편성, 리포트 → 시뮬레이터(값 없이 — 저장된 주소 뒤의 # 도 뗀다)
function footLink() {
  if (view === "p") return simTo() && { href: simUrl().split("#")[0], text: "시뮬레이터 열기 ↗" };
  const base = siteBase(addrOf("site")), a = view === "j" ? answer() : null;
  return base && (view === "j" ? { href: a ? a.link : base, text: "편성 계산기 열기 ↗" } : { href: base + "?tab=svs", text: "플래너 열기 ↗" });
}
function drawFoot(on) {                            // 주소를 쓸 수 없으면 링크 대신 까닭이 적힌 버튼 — 누르면 설정의 그 칸으로 간다
  const f = $("foot"), b = $("footBad"), to = footLink(), href = to ? to.href : null, bad = to ? "" : ADDR[footKey()].name + "를 쓸 수 없음 — 고치기";
  const off = on && (view === "p" || (view === "s" && !to));   // 리포트의 안내(남은 칸의 이름)는 길고, 설정에서는 칸 아래에 같은 말이 있다
  hide(f, off || !to); hide(b, off || !!to);
  if (f.getAttribute("href") !== href) { if (to) f.setAttribute("href", href); else f.removeAttribute("href"); }
  if (to && f.textContent !== to.text) f.textContent = to.text;
  if (b.textContent !== bad) b.textContent = bad;
}
const footKey = () => view === "p" ? "sim" : "site";
function fixAddr() { const k = footKey(); tab("s"); $(k).focus(); say(`저장된 ${ADDR[k].name}를 쓸 수 없습니다 — 위에서 고치세요`); }
function tab(v) {
  if (view === "s" && v !== "s") for (const k in ADDR) saveAddr(k, true);
  view = v;
  if ((v === "r" || v === "f") && (set.mode || "r") !== v) { set.mode = v; put({ set }); }
  if (v === "f") fuelFields();
  for (const [k, t, m] of [["r", "tabR", "rally"], ["f", "tabF", "fuel"], ["j", "tabJ", "join"], ["p", "tabP", "rep"], ["s", "tabS", "settings"]]) { $(m).hidden = v !== k; $(t).classList.toggle("on", v === k); }
  if (v === "s") settings();
  draw();
}
const isArmed = k => armed && armed.k === k && clockNow() < armed.until;
const arm = (k, sec = 4) => { if (isArmed(k)) { armed = null; return true; } armed = { k, until: clockNow() + sec * 1000 }; return false; };

// ── 설정 ────────────────────────────────────────────────────
// 두 주소 칸(ADDR)은 같은 길로 저장한다: 적다가 1초 멈추거나 칸 · 탭 · 창을 떠날 때. 덜 적은 주소(example.co)도 멈추면 저장되지만,
// 보내기와 링크를 누르려면 이 칸을 떠나야 해서 그때 칸의 글로 다시 저장된다. 덜 적은 채 창을 닫은 경우는 보내기 위의 「보낼 곳」과 이 칸이 보여 준다
const addrWait = {}, addrLost = {}, NO_ADDR = "https:// 나 이 컴퓨터 주소만 넣을 수 있습니다";
function addrFar(k) {
  const D = ADDR[k], v = $(k).value.trim(), now = addrOf(k), to = addrAt(now), e = $(k + "Far"), bad = v && !addrAt(v);
  const [text, warn] = bad ? [v === now ? "쓸 수 없는 주소입니다 — 고칠 때까지 " + D.stop : "저장 안 됨 — " + NO_ADDR, true]
    : v !== now && (v || set[k]) ? ["저장 전…", false]
    : addrLost[k] ? ["저장하지 못했습니다 — 창을 닫으면 이 주소가 사라집니다", true]
    : ["저장됨 · " + D.go(to), D.warn(to)];
  e.textContent = text; e.title = to ? to.host : ""; e.classList.toggle("warn", warn); e.classList.toggle("sub", !warn);
}
function saveAddr(k, leave) {                      // leave = 칸을 떠남: 못 쓰는 글은 까닭을 말하고 되돌린다 · 비웠으면 처음 주소
  clearTimeout(addrWait[k]);
  const e = $(k), v = e.value.trim(), ok = !!addrAt(v);
  if (v !== addrOf(k) && (ok || (leave && !v && set[k]))) { set[k] = v; put({ set }).then(done => { addrLost[k] = !done; addrFar(k); }); draw(); }
  else if (leave && v && !ok && v !== addrOf(k)) { e.value = addrOf(k); say(/\/\/[^/?#]*@/.test(v) ? "비밀번호가 든 주소는 넣을 수 없습니다" : NO_ADDR); }
  addrFar(k);
}
async function settings() {
  $("ver").textContent = chrome.runtime.getManifest().version;
  $("sound").checked = set.sound;
  $("clock").textContent = set.clock ? svsSgn(set.clock) + "초" : "";
  $("clock0").hidden = !set.clock;
  $("planNow").textContent = plan ? "지금: " + (readPlan(JSON.stringify(plan)).sum || "읽을 수 없음") : "없음";
  preview();
  for (const k in ADDR) { if (document.activeElement !== $(k)) $(k).value = addrOf(k); addrFar(k); }
  $("iconsN").textContent = icons.length ? icons.length + "개" : "없음"; $("forget").disabled = !icons.length; $("forget").textContent = isArmed("icons") ? "한 번 더 누르면 지움" : "모두 지우기";
  const cs = await chrome.commands.getAll(), key = n => (cs.find(x => x.name === n) || {}).shortcut;
  for (const [id, n] of [["key", "open"], ["key2", "report"]]) $(id).innerHTML = key(n) ? key(n).split("+").map(x => `<kbd>${esc(x)}</kbd>`).join(" + ") : "없음";
  $("keyHint").hidden = !!(key("open") && key("report"));
}
function preview() {
  const text = $("planText").value, r = text ? readPlan(text) : null;
  $("planTag").hidden = !r; $("planTag").className = "pill " + (r && r.ok ? "g" : "r"); $("planTag").textContent = r && r.ok ? "읽었습니다" : "못 읽었습니다";
  $("planMsg").textContent = r ? (r.ok ? r.sum : r.err) : "";
  $("planHint").textContent = r ? (r.ok ? r.warn.join(" ") : r.hint) : ""; $("planHint").className = "sm " + (r && r.ok ? "warn" : "sub");
  $("planApply").disabled = !(r && r.ok); $("planApply").textContent = "적용";
}
function apply() {
  const r = readPlan($("planText").value);
  if (!r.ok) return preview();
  if ((st.rallies.length || fuelOfPlan(fuel).length) && !arm("apply")) { $("planApply").textContent = "그래도 적용"; $("planHint").className = "sm warn"; $("planHint").textContent = "진행 중인 집결과 콜이 지워집니다. 괜찮으면 한 번 더 누르세요."; return; }
  plan = r.plan; rebuild(null); fuelUnplan(fuel); saveFuel();
  put({ plan, live: null }); $("planText").value = "";
  tab("r"); say("배치를 바꿨습니다 — " + r.sum);
}

// ── 소리 ────────────────────────────────────────────────────
// 소리 장치는 콜이나 나갈 주유가 있고 소리를 켰을 때만 돌린다. 그리기마다 보므로 콜을 세우는 그 누르기에서 바로 켜진다(첫 소리는 빨라야 그 순간이다)
const canSound = () => !!(navigator.userActivation && navigator.userActivation.hasBeenActive);   // 이 창을 한 번이라도 눌러야 브라우저가 소리를 허락한다
let waking = null, ringing = 0;                    // ringing = 지금 나는 소리가 끝나는 때 — 도중에 쉬게 하면 남은 소리가 다음에 켤 때 난다
function sound() {
  if (!set.sound) hush();
  const need = set.sound && (st.calls.length > 0 || fuelBusy(clockNow()) || performance.now() < ringing);
  try {
    if (need && !ac && canSound()) ac = new AudioContext();
    if (need && ac && ac.state !== "running" && !waking) waking = ac.resume().catch(() => {}).then(() => { waking = null; });
    if (!need && ac && ac.state === "running" && !waking) waking = ac.suspend().catch(() => {}).then(() => { waking = null; sound(); });   // 쉬러 가는 사이 콜이 섰으면 바로 다시 켠다
  } catch (e) { ac = null; waking = null; }
}
let beats = null;                                  // 예약해 둔 박자가 지나는 길 — 끊으면 남은 박자가 안 난다
function hush() { if (beats) { beats.disconnect(); beats = null; } }
function tone(f, at, dur, vol, to = ac.destination) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; ringing = Math.max(ringing, performance.now() + (at + dur) * 1000 + 100); o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur); }
var cueLog = [];                                  // 시험용 기록(최근 것만)
function cue(c, at = 0) { cueLog.push(at ? `${c} ${at.toFixed(1)}` : c); if (cueLog.length > 40) cueLog.shift(); if (!set.sound || !ac) return;
  const ring = () => { if (c === "beat") { if (!beats) { beats = ac.createGain(); beats.connect(ac.destination); } const t = at - (performance.now() - t0) / 1000; if (t >= 0) tone(1000, t, .09, .5, beats); } else if (c === "start") { tone(880, 0, .11, .45); tone(1320, .13, .35, .5); } else if (c === "ready") { tone(660, 0, .12, .35); tone(660, .2, .12, .35); } else if (c === "go") for (const i of [0, 1, 2]) tone(880, i * .18, i < 2 ? .13 : .5, .45); else if (c) tone(c > 3 ? 1000 : 1400, 0, .09, .25); else { tone(1320, 0, .13, .4); tone(1760, .13, .45, .4); } }, t0 = performance.now();
  if (ac.state === "running") ring(); else if (waking) waking.then(() => { if (ac && ac.state === "running" && performance.now() - t0 < 500) ring(); });   // 막 켜는 중이면 켜지자마자. 늦은 소리는 여는 때를 속이므로 버린다
}

// ── 창 자리 ─────────────────────────────────────────────────
const screenOf = w => ({ l: w.screen.availLeft || 0, t: w.screen.availTop || 0, w: w.screen.availWidth, h: w.screen.availHeight });
const spotOf = w => ({ left: w.screenX, top: w.screenY, width: w.outerWidth, height: w.outerHeight, scr: screenOf(w) });
function track() {                                 // 끌어 둔 자리를 기억한다(최소화하면 자리가 −32000 이 된다)
  let ch = false;
  for (const [k, w] of [["helper", window], ["pip", pip]]) if (w && w.outerWidth && !(k === "pip" && moving)) { const s = spotOf(w); if (okBounds(s) && JSON.stringify(s) !== JSON.stringify(place[k])) { place = { ...place, [k]: s }; ch = true; } }
  if (ch) put({ place });
}
let moving = false;
// 작은 창은 이 확장이 만든 창이라 chrome.windows 로 옮길 수 있다(페이지의 moveTo 는 듣지 않는다)
async function movePip(game) {
  const at = placeFor("pip", game, place.pip, PIP_OUT);
  if (!pip || !at) return true;
  moving = true;
  try {
    for (let i = 0; i < 15 && pip; i++) {
      const d = w => Math.abs(w.left - pip.screenX) + Math.abs(w.top - pip.screenY) + Math.abs(w.width - pip.outerWidth);
      const w = (await chrome.windows.getAll({ windowTypes: ["normal", "popup", "app"] })).filter(w => w.alwaysOnTop && d(w) < 20).sort((a, b) => d(a) - d(b))[0];
      if (w) { await chrome.windows.update(w.id, at); return true; }
      await new Promise(r => setTimeout(r, 100));
    }
  } catch (e) { console.warn(e); } finally { moving = false; }
  say("작은 창이 다른 화면에 떴으면 끌어서 옮기세요", 12);
  return false;
}
async function openPip() {
  if (pip) { pip.close(); return; }
  if (!("documentPictureInPicture" in window)) return say("이 브라우저에는 작은 창 기능이 없습니다", 15);
  try {
    const game = await findGame(null), w = await documentPictureInPicture.requestWindow({ width: 340, height: 220 });
    const d = w.document, css = d.createElement("link");
    d.documentElement.lang = "ko"; d.title = "WOS 도우미"; css.rel = "stylesheet"; css.href = chrome.runtime.getURL("helper.css"); d.head.append(css); d.body.className = "pip";
    pip = w; listen(d); w.addEventListener("pagehide", () => { pip = null; down = false; fuelDone(); draw(); });
    draw();
    await movePip(game);
    if (!game) say("게임 앱 창을 못 찾아 지난번 자리에 띄웠습니다", 12);
  } catch (e) { say("작은 창을 열지 못했습니다 — 버튼을 한 번 더 누르세요", 12); console.warn(e); }
}
async function follow(game) {                      // 게임이 다른 화면에 있으면 그 화면으로 옮긴다
  if (!game) return say(NOGAME, 12);
  if (!onScreen(game, screenOf(window))) { const w = await chrome.windows.getCurrent(); await chrome.windows.update(w.id, placeFor("helper", game, null, { width: w.width, height: w.height })); }
  if (pip && !onScreen(game, screenOf(pip))) await movePip(game);
}
const NOGAME = "게임 앱 창을 못 찾아 지난번 화면에 열었습니다";

// ── 누르기 ──────────────────────────────────────────────────
async function copy(cid, w) {
  const o = orderOf(st, cid, clockNow());
  ui.ords[cid] = { ...o, fail: false };
  try { await w.navigator.clipboard.writeText(o.text); }
  catch (e) { if (ui.ords[cid]) ui.ords[cid].fail = true; say("복사가 막혔습니다 — 도우미 창의 오더 글을 직접 복사하세요", 12); }
  saveLive(); draw();
}
const outNote = out => out && out.length ? "뺀 리더: " + out.map(o => svsNm(svsCity(st, o.id)) + (o.why === "call" ? "(다른 콜)" : "(다른 집결 중)")).join(", ") : "";
function after(res, w) {                           // 콜이 섰으면 그 클릭 안에서 오더를 복사한다
  if (!res) return;
  const msg = [outNote(res.out)];
  if (res.moved && res.moved.length) msg.push(movedNote(res.moved));
  if (res.has) msg.push(svsGrpNm(svsGroup(st, res.has.grp)) + " 콜이 이 상대까지 함께 받습니다");
  if (msg.some(Boolean)) say(msg.filter(Boolean).join(" · "), 12);
  if (res.cl) copy(res.cl.cid, w);
}
const movedNote = cids => cids.map(c => svsGrpNm(svsGroup(st, svsCallOf(st, c).grp))).join(" · ") + " 여는 시각이 바뀌었습니다";
function freed(r) {
  if (!r || !r.names.length) return;
  say(r.names.join(" · ") + " — 다시 쓸 수 있습니다." + (r.moved.length ? " " + movedNote(r.moved) : ""), 12);
}
const DO = {
  tab: v => tab(v), pip: () => openPip(), wake: () => {}, sel: (v, now) => aimCall(st, ui, v, now), aim: (v, now) => aimFoe(st, ui, v, now), page: () => { page++; }, apply: () => apply(),
  foe: (v, now, w) => { page = 0; after(tapFoe(st, ui, v, now), w); },
  pick: (v, now, w) => { const [rid, gid] = v.split("|"); after(assign(st, ui, rid, gid, now), w); },
  late: (v, now, w) => { const [rid, mode] = v.split("|"), cl = goLate(st, ui, rid, mode, now); if (cl) after({ cl }, w); else say("그 사이 시간이 지났습니다 — 다시 고르세요"); },
  undo: (v, now) => { cancelFoe(st, ui, v, now); },
  free: (v, now) => freed(freeOwn(st, ui, v.split(","), now)),
  own: (v, now) => { const [by, a] = v.split("|"); freed(answerOwn(st, ui, +by, a === "free", now)); },
  open: (v, now) => { const [cid, id] = v.split("|"); markOpen(st, cid, id, now); },
  unopen: (v, now) => { const [cid, id] = v.split("|"); unOpen(st, cid, id, now); },
  push: v => { const [cid, d] = v.split("|"); svsCallNudge(st, +d, cid); },
  copy: (v, now, w) => { copy(v, w); },
  lu: v => { luSel = v; chatFail = null; adding = false; saveLu(); }, linkon: () => linkMode(true), linkoff: () => linkMode(false), linkadd: () => linkAdd(),
  ludel: v => {
    if (!arm("lu" + v)) return;
    const i = lineups.findIndex(x => luKey(x) === v); lineups = lineups.filter(x => luKey(x) !== v);
    const next = lineups[Math.min(i, lineups.length - 1)]; luSel = next ? luKey(next) : null; chatFail = null; saveLu();
  },
  chat: async (v, now, w) => {
    const text = answer().chat;
    try { await w.navigator.clipboard.writeText(text); chatFail = null; say("채팅용 글을 복사했습니다"); }
    catch (e) { chatFail = text; say("복사가 막힘 — 위의 글을 직접 복사하세요", 12); }
  },
  clock: (v, now) => { set.clock = st.clock = clockFrom(now); put({ set }); settings(); },
  ...REP_DO, ...FUEL_DO,
  fixaddr: () => fixAddr(),
  forget: () => { if (arm("icons")) { icons = []; if (rep.s === "done") matchTroops(); put({ icons: [] }); } settings(); },
  clock0: () => { set.clock = st.clock = 0; put({ set }); settings(); },
};
const KEEP = new Set(["foe", "aim", "sel", "pick", "late", "undo", "free", "own", "open", "unopen", "push"]);   // 진행 상태를 바꾸는 것 — 바로 저장한다
function listen(d) {
  d.addEventListener("pointerdown", () => { down = true; }, true);
  const up = () => setTimeout(() => { down = false; draw(); }, 0);
  for (const t of ["pointerup", "pointercancel"]) d.addEventListener(t, up, true);
  d.defaultView.addEventListener("blur", up);
  for (const t of ["input", "change", "focusout"]) d.addEventListener(t, e => { const k = e.target.dataset && e.target.dataset.my; if (k && !painting && (t === "input" || k in fuelWas)) fuelMy(k, e.target, t !== "input"); });   // 작은 창의 내 행군 시간
  d.addEventListener("click", e => {
    const now = clockNow(), b = e.target.closest("[data-a]");
    if (!b || b.disabled) return;
    // 두 번 누르기의 둘째 클릭은 버린다 — 첫 클릭에 화면이 바뀌어 같은 자리에 다른 버튼이 와 있다
    if (e.detail > 1 && b.dataset.a !== "push" && b.dataset.a !== "vpush") return;
    down = false;
    if (held.has(b) && now < held.get(b).until) return;
    cause = b.dataset.a;                           // 안내를 띄우며 먼저 그리는 동작도 있어서 앞에서 적는다
    if (b.dataset.a in FUEL_DO) fuelDone();
    try { DO[b.dataset.a](b.dataset.v, now, d.defaultView);
      if (KEEP.has(b.dataset.a)) { keepAim(st, ui, now); saveLive(); }
      if (b.dataset.a in FUEL_DO) saveFuel();
      fuelStep(now);
      draw(); } finally { cause = null; }
  });
}

function tick() {
  const now = clockNow();
  if (sweep(st, ui, now)) saveLive();
  for (const c of cuesOf(st, cueAt, now)) cue(c);
  cueAt = now;
  fuelStep(now, true);
  if (armed && !isArmed(armed.k)) { const k = armed.k; armed = null; if (k === "apply") preview(); if (k === "icons") settings(); }
  draw();
}
(async () => {
  const s = await chrome.storage.local.get(["plan", "live", "set", "place", "lineups", "luSel", "icons", "fuel"]);
  if (s.plan && readPlan(JSON.stringify(s.plan)).ok) plan = s.plan;
  set = { ...set, ...s.set }; place = s.place || {};
  lineups = cleanLineups(s.lineups); luSel = lineups.some(x => luKey(x) === s.luSel) ? s.luSel : lineups.length ? luKey(lineups[0]) : null;
  icons = rpUnpack(s.icons);
  rebuild(plan ? s.live : null); fuel = fuelClean(s.fuel);
  listen(document); fuelListen();
  $("planText").addEventListener("input", preview); $("linkText").addEventListener("input", linkPreview);
  document.addEventListener("paste", pasteImage);
  $("rep").addEventListener("input", e => { if (e.target.dataset.k) cellOf(e.target.dataset.k).draft = e.target.value; });
  $("rep").addEventListener("keydown", e => { const k = e.target.dataset.k; if (!k || e.isComposing) return; if (e.key === "Enter") { e.preventDefault(); confirmCell(k); } else if (e.key === "Escape") undoCell(k); });
  for (const k in ADDR) {
    $(k).addEventListener("input", () => { clearTimeout(addrWait[k]); addrWait[k] = setTimeout(() => saveAddr(k), 1000); addrFar(k); });
    $(k).addEventListener("change", () => saveAddr(k, true));
  }
  document.addEventListener("visibilitychange", () => { if (view === "s") for (const k in ADDR) saveAddr(k); });   // 창을 닫을 때도 온다(칸에 커서가 있으면 change 는 안 온다)
  $("sound").addEventListener("change", e => { set.sound = e.target.checked; put({ set }); draw(); });
  tab(set.mode === "f" ? "f" : "r");
  const tag = location.hash;
  if (tag) history.replaceState(null, "", location.pathname);
  if (tag.startsWith("#nogame")) say(NOGAME, 12);
  chrome.runtime.onMessage.addListener(m => { if (m.kind === "game") { follow(m.game); if (m.read) takeShot(m.read === "now"); } });
  takeShot(tag.endsWith("read"));
  // 안쪽 크기를 380×640 으로 — 창 틀 두께는 화면 배율과 운영체제마다 다르다
  const w = await chrome.windows.getCurrent();
  if (w.type === "popup" && (innerWidth !== 380 || innerHeight !== 640) && innerWidth) await chrome.windows.update(w.id, { width: w.width + 380 - innerWidth, height: w.height + 640 - innerHeight });
  setInterval(tick, 100); setInterval(track, 250);
  track(); tick();
})();
