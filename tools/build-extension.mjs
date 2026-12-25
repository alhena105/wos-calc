// 확장(extension/)이 쓰는 계산 파일을 src/ 에서 복사한다. src/ 가 원본이고 extension/calc/ 는 산출물이다.
//   node tools/build-extension.mjs          복사
//   node tools/build-extension.mjs --check  같은지만 확인(다르면 exit 1)
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), OUT = join(ROOT, "extension", "calc");
export const CALC = ["svs-data.js", "svs-engine.js", "svs-order.js", "data.js", "engine.js", "share.js"];
export function stale() {
  return CALC.filter(f => { try { return readFileSync(join(ROOT, "src", f), "utf8") !== readFileSync(join(OUT, f), "utf8"); } catch { return true; } });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  if (process.argv.includes("--check")) {
    const s = stale();
    if (s.length) { console.error("❌ extension/calc 가 src/ 와 다릅니다: " + s.join(", ") + " — node tools/build-extension.mjs"); process.exit(1); }
    console.log("✅ extension/calc 최신");
  } else {
    mkdirSync(OUT, {recursive: true});
    for (const f of CALC) writeFileSync(join(OUT, f), readFileSync(join(ROOT, "src", f), "utf8"));
    console.log("extension/calc ← " + CALC.join(" + "));
  }
}
