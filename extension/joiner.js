"use strict";
// 조이너 탭의 계산. 화면도 저장소도 모르는 함수만 있다. 고르는 규칙 · 시트 행 · 채팅용 글은 전부 calc/ (wos-calc 편성 계산기)가 한다.
// 편성 하나 = calc/share.js 의 luClean 이 돌려주는 값 그대로
const LU_KEEP = "넣어 둔 편성은 그대로 있습니다.";

// 편성 계산기 「링크 복사」 글 읽기 — {ok, lu} 또는 {ok:false, err, hint}. 「채팅용 복사」 글을 통째로 넣어도 그 안의 링크를 찾는다
// 어느 주소의 계산기든 읽는다(주소가 아니라 편성 값을 본다). base = 설정의 계산기 주소 — 편성 없는 주소를 넣었을 때 알아보려고만 쓴다
// 사이트는 못 읽는 값을 빈 칸이나 기본값으로 바꿔 연다. 여기서는 다른 편성이 조용히 들어가지 않게 이유를 알리고 넣지 않는다
function readLink(text, base) {
  const bad = (err, hint) => ({ ok: false, err, hint: (hint || "편성 계산기의 「🔗 링크 복사」 글을 처음부터 끝까지 붙여넣으세요.") + " " + LU_KEEP });
  const s = String(text == null ? "" : text).replace(/^\uFEFF/, "").trim();
  if (!s) return bad("붙여넣은 글이 없습니다");
  if (s[0] === "{") return bad("플래너 글입니다", "플래너의 「JSON 내보내기」 글은 「설정」 탭에 넣으세요.");
  const all = (s.replace(/&amp;/g, "&").match(/[^\s<>"']*\?[^\s<>"']+/g) || []).map(u => new URLSearchParams(u.slice(u.indexOf("?") + 1).split("#")[0]));
  const found = all.filter(q => q.has("l"));
  if (!found.length) return all.some(q => q.get("tab") === "svs") ? bad("플래너 주소입니다", "편성 계산기에서 리더와 병비를 고른 뒤 「🔗 링크 복사」를 누르세요.")
    : /wos-calc/.test(s) || (base && s.includes(base.replace(/\/$/, ""))) ? bad("주소에 편성이 들어 있지 않습니다", "주소창이 아니라 결과 위의 「🔗 링크 복사」로 복사하세요.") : bad("편성 링크가 아닙니다");
  if (found.length > 1) return bad(`링크가 ${found.length}개 들어 있습니다`, "한 번에 하나씩 넣으세요.");
  const q = found[0], three = k => String(q.get(k)).split(",");
  if (["m", "w", "r", "g"].some(k => !q.has(k))) return bad("링크가 중간에 끊겼습니다");
  if (["l", "w", "r"].some(k => three(k).length !== 3)) return bad("링크의 일부가 깨졌습니다");
  if (q.get("m") === "solo") return bad("일반공격 편성에는 조이너가 없습니다", "공성이나 수성 편성의 링크를 넣으세요.");
  const lu = luFromQuery(q), NEW = "사이트에 새로 생긴 것이면 도우미를 업데이트하세요(README 6번).";
  if (lu.m !== q.get("m")) return bad("도우미가 모르는 모드입니다", NEW);
  const odd = three("l").filter((id, i) => id && !lu.l[i]);
  if (odd.length) return byId[odd[0]] ? bad(`${byId[odd[0]].kr} — 다른 병종 칸에 들어 있습니다`) : bad("도우미가 모르는 영웅이 있습니다: " + odd.join(", ").slice(0, 40), NEW);
  if (!lu.l.some(Boolean)) return bad("리더가 없는 편성입니다", "편성 계산기에서 리더를 고른 뒤 다시 복사하세요.");
  if (lu.g !== String(+q.get("g"))) return bad("도우미가 모르는 세대입니다: " + q.get("g").slice(0, 10), NEW);
  const r = three("r");
  if (r.some(v => !(+v >= 0)) || !(r.reduce((a, v) => a + +v, 0) > 0)) return bad("병비를 읽을 수 없습니다", "편성 계산기에서 병비를 넣은 뒤 다시 복사하세요.");
  return { ok: true, lu };
}

// 같은 편성(모드 · 리더 · 병비 · 세대)이면 그 자리에서 새 링크로 바꾸고, 아니면 맨 뒤에 넣는다
function addLineup(list, lu) {
  const k = luKey(lu), old = list.some(x => luKey(x) === k);
  return { list: old ? list.map(x => luKey(x) === k ? lu : x) : list.concat([lu]), key: k, old };
}
const cleanLineups = a => (Array.isArray(a) ? a : []).map(luClean).filter((x, i, all) => x && x.m !== "solo" && x.l.some(Boolean) && all.findIndex(y => y && luKey(y) === luKey(x)) === i);

const leadersOf = lu => lu.l.filter(Boolean).map(id => byId[id]);
const ratioOf = lu => { const r = norm(...lu.r.map(v => +v || 0)); return { r, text: [r.inf, r.lan, r.mar].map(v => v.toFixed(0)).join("/") }; };
// 화면과 채팅용 글이 같이 읽는 답. base = 설정의 계산기 주소(siteBase) — 아래 링크만 쓴다 · 못 쓰는 주소면 null
// 채팅용 글의 링크는 언제나 공개 주소다: 받는 사람이 열 수 있어야 하고, 설정에 적은 개인 주소가 퍼지면 안 된다
function solveLineup(lu, base) {
  const { r } = ratioOf(lu), g = +lu.g, J = joinerGuide(lu.l, r, g), link = base ? luUrl(lu, base) : null;
  const sheet = J.sheetRows.map(c => {
    const got = J.sheetPick(c).filter(Boolean);
    return { g: c.g, label: c.lb, cells: c.j, blank: 4 - c.j.length, mul: J.comboAll(got), un: [...new Set(got.filter(z => !J.scored(z)).map(z => HN(z.h)))], note: c.c ? SHEET_NOTE_KO[c.c] || c.c : "",
      alt: (c.ao || (c.alt || []).map((_, i) => i)).map(a => typeof a === "number" ? c.alt[a].map(id => HN(byId[id])).join("/") : "“" + a + "”") };
  });
  return { sheet, near: [...new Set(J.near.flatMap(c => c.rs.map(v => v.join("/"))))], pick: J.rec.map(x => x.h.id), mul: J.recV, link, chat: joinerChat(lu.m, leadersOf(lu), r, g, J).concat(["🔗 " + luUrl(lu, ADDR.site.first)]).join("\n") };
}
