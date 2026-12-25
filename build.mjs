// src/* 를 순서대로 이어붙여 index.html 을 만든다. 번들러 없음 — 순수 연결이다.
// 순수 연결을 고집하는 이유: 배너 한 줄만 넣어도 산출물이 바뀌어서
// "분해 전후 바이트 동일" 이라는 검증 수단을 잃는다.
//
// 조립 순서가 곧 의존 순서다.
//   part1.html  마크업 + CSS + <script> 여는 태그
//   i18n.js     LANG 결정 · L(ko,en) · HN() · STR      ← engine 이 최상위에서 L() 을 부르므로 data 보다 앞
//   data.js     영웅 61명 데이터베이스
//   gear-data.js   홍색 장비 상수 (L() 을 쓰므로 i18n 뒤)
//   svs-data.js    SvS 지도 · 랠리 트래커 상수 (L() 을 쓰므로 i18n 뒤)
//   engine.js   계산 로직 + calc() (DOM 읽기)
//   gear-engine.js 장비 계산 (순수 함수, DOM 접근 없음)
//   svs-engine.js  SvS 격자 · 도착/카운터/동시 도착 계산 (순수 함수, DOM 접근 없음)
//   svs-order.js   콜 이름 · 오더 글 (순수 함수 — 브라우저 확장과 같이 쓴다)
//   share.js    편성 값 정리 · 편성 링크 · 채팅용 글 (순수 함수 — 브라우저 확장과 같이 쓴다)
//   render.js   출력 HTML 생성 + 프리셋/합계 경고 + init IIFE
//   svs-render.js  SvS 탭 렌더 + 틱 + init IIFE
//   gear-render.js 장비 탭 렌더 + 탭 전환 + 닫는 태그 — 반드시 맨 뒤(탭 전환이 svsShow 를 부른다)
//
// 사용법:  node build.mjs          src → index.html
//          node build.mjs --check  산출물이 최신인지만 확인 (쓰지 않음, 다르면 exit 1)
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";

const ROOT = dirname(fileURLToPath(import.meta.url));
export const PARTS = ["part1.html", "i18n.js", "data.js", "gear-data.js", "svs-data.js",
                      "engine.js", "gear-engine.js", "svs-engine.js", "svs-order.js",
                      "share.js", "render.js", "svs-render.js", "gear-render.js"];
export const OUT = "index.html";

export function bundle() {
  return PARTS.map(p => readFileSync(join(ROOT, "src", p), "utf8")).join("");
}

// import 로 불릴 때(테스트)는 아무것도 쓰지 않는다. 직접 실행할 때만 동작한다.
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1]);
const check = process.argv.includes("--check");
const built = bundle();
const outPath = join(ROOT, OUT);

if (!isMain) { /* 모듈로 import 됨 — bundle()/PARTS 만 제공 */ }
else if (check) {
  let cur = "";
  try { cur = readFileSync(outPath, "utf8"); } catch { /* 산출물 없음 */ }
  if (cur === built) { console.log(`✅ ${OUT} 최신 (${Buffer.byteLength(built)}B)`); }
  else {
    console.error(`❌ ${OUT} 가 src/ 와 다릅니다. node build.mjs 를 돌리고 커밋하세요.`);
    process.exit(1);
  }
} else {
  writeFileSync(outPath, built);
  console.log(`${OUT} ← ${PARTS.join(" + ")}  (${Buffer.byteLength(built)}B, ${built.split("\n").length - 1}줄)`);
}
