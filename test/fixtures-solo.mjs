// 일반공격(솔로 행군) — Ton 솔로 규칙을 **구조화한 사실**(영웅 id 와 관계만). 손으로 쓰는 정답지다.
// 출처는 Ton 영상 하나(TON_SOLO_VIDEO). 문장은 싣지 않는다(사용자 결정 2026-11-17) — unit.mjs 가 이 파일에 문장 꼴의 문자열이 없는지 본다.
// must:true 는 테스트가 성립을 요구하고, must:false 는 값을 찍거나 측정값을 박아 둔다(TF7 — 지금 모델은 못 맞힌다).
// slot: 0 보병 · 1 창병 · 2 궁병 칸. gcap 이 [a,b] 면 그 범위의 세대 각각에서.
export const TON_SOLO_VIDEO = "https://youtu.be/08Ba4gf5MZw";
export const SOLO_FACTS = [
  {id: "TF1", r: [60, 40, 0], gcap: [7, 17], slot: 2, first: "bradley", must: true},
  {id: "TF2", r: [60, 40, 0], gcap: 10, slot: 2, above: [["alonso", "gwen"], ["greg", "gwen"], ["lynn", "gwen"], ["alonso", "blanchette"], ["greg", "blanchette"], ["lynn", "blanchette"]], must: true},
  {id: "TF3", r: [60, 40, 0], gcap: 10, slot: 2, above: [["bradley", "blanchette"]], must: true},
  {id: "TF4", r: [60, 40, 0], gcap: 10, slot: 2, above: [["alonso", "greg"]], must: true},
  {id: "TF5", r: [60, 40, 0], gcap: 10, slot: 2, near: ["alonso", "greg", "lynn"], must: false},
  {id: "TF6", r: [60, 40, 0], dead: {blanchette: 2, gwen: 1}, must: true},
  {id: "TF7", r: [60, 40, 0], gcap: 6, slot: 1, first: "renee", must: false, known: "unscored"},
  {id: "TF8", r: [50, 20, 30], gcap: [1, 17], newest: true, must: false},
];
