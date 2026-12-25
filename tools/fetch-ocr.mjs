// 확장의 리포트 읽기가 쓰는 글자 인식 파일을 공식 배포처에서 받아 extension/ocr/ 에 놓는다(약 28MB · 저장소에 안 올린다).
//   node tools/fetch-ocr.mjs          없거나 다른 파일만 받는다
//   node tools/fetch-ocr.mjs --check  다 있고 고정한 값과 같은지만 확인(아니면 exit 1)
// 버전과 해시는 여기 고정돼 있다. 하나라도 다르면 아무것도 쓰지 않고 멈춘다.
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "ocr");
const RAPID = "https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.8.0/onnx/", GH = "https://raw.githubusercontent.com/";
const NPM = {url: "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz", sha512: "5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw=="};
export const FILES = {
  "det.onnx": {url: RAPID + "PP-OCRv4/det/ch_PP-OCRv4_det_mobile.onnx", sha: "d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9"},
  "rec.onnx": {url: RAPID + "PP-OCRv5/rec/en_PP-OCRv5_rec_mobile.onnx", sha: "c3461add59bb4323ecba96a492ab75e06dda42467c9e3d0c18db5d1d21924be8"},
  "ort.wasm.min.js": {npm: "package/dist/ort.wasm.min.js", sha: "b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443"},
  "ort-wasm-simd-threaded.mjs": {npm: "package/dist/ort-wasm-simd-threaded.mjs", sha: "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3"},
  "ort-wasm-simd-threaded.wasm": {npm: "package/dist/ort-wasm-simd-threaded.wasm", sha: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d"},
  "LICENSE-onnxruntime.txt": {url: GH + "microsoft/onnxruntime/v1.31.1/LICENSE", sha: "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c"},
  "NOTICES-onnxruntime.txt": {url: GH + "microsoft/onnxruntime/v1.31.1/ThirdPartyNotices.txt", sha: "143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3"},
  "LICENSE-PaddleOCR.txt": {url: GH + "PaddlePaddle/PaddleOCR/v3.0.0/LICENSE", sha: "3840c5c0c61c294264d2dd77b8777be6ddd90121ef4e0e64abcd22edea581d6e"},
  "LICENSE-RapidOCR.txt": {url: GH + "RapidAI/RapidOCR/v3.8.0/LICENSE", sha: "3e0af25fdd06aa9586ae97adb00ea927ebe5a3805ac77d2d3a81ce5f55693333"},
};
const hash = (b, a = "sha256", e = "hex") => createHash(a).update(b).digest(e);
export function missing() {
  return Object.keys(FILES).filter(f => { try { return hash(readFileSync(join(OUT, f))) !== FILES[f].sha; } catch { return true; } });
}
const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return Buffer.from(await r.arrayBuffer()); };
// npm 꾸러미(tar.gz)에서 필요한 파일만 꺼낸다
function untar(buf, want) {
  const out = {};
  for (let p = 0; p + 512 <= buf.length && buf[p];) {
    const s = (a, n) => buf.toString("utf8", p + a, p + a + n).replace(/\0.*$/s, ""), size = parseInt(s(124, 12), 8) || 0, name = (s(345, 155) ? s(345, 155) + "/" : "") + s(0, 100);
    if (want.includes(name)) out[name] = buf.subarray(p + 512, p + 512 + size);
    p += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  const need = missing();
  if (process.argv.includes("--check")) {
    if (need.length) { console.error("❌ extension/ocr 에 없거나 다른 파일: " + need.join(", ") + " — node tools/fetch-ocr.mjs"); process.exit(1); }
    console.log("✅ extension/ocr 완전함");
  } else if (!need.length) console.log("✅ 이미 다 있습니다");
  else {
    const got = {}, npm = need.filter(f => FILES[f].npm);
    await Promise.all([
      ...need.filter(f => FILES[f].url).map(async f => { got[f] = await get(FILES[f].url); }),
      npm.length && (async () => {
        const tgz = await get(NPM.url);
        if (hash(tgz, "sha512", "base64") !== NPM.sha512) throw new Error("onnxruntime-web 꾸러미의 해시가 다릅니다");
        const files = untar(gunzipSync(tgz, {maxOutputLength: 1 << 30}), npm.map(f => FILES[f].npm));
        for (const f of npm) got[f] = files[FILES[f].npm];
      })(),
    ]);
    const bad = need.filter(f => !got[f] || hash(got[f]) !== FILES[f].sha);
    if (bad.length) { console.error("❌ 해시가 다릅니다 — 아무것도 쓰지 않았습니다: " + bad.map(f => f + " " + (got[f] ? hash(got[f]) : "없음")).join(", ")); process.exit(1); }
    mkdirSync(OUT, {recursive: true});
    for (const f of need) writeFileSync(join(OUT, f), got[f]);
    console.log("extension/ocr ← " + need.map(f => `${f} (${(got[f].length / 1048576).toFixed(1)}MB)`).join(" · "));
  }
}
