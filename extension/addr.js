"use strict";
// 설정에 적는 두 주소 — 값을 보내는 시뮬레이터(sim)와 링크가 여는 계산기(site). 화면도 저장소도 모른다.
// first = 처음 값. 저장된 주소를 쓸 수 없을 때 이걸로 몰래 바꾸지 않는다
const SIM = "http://localhost:3001/ko", SITE = "https://alhena105.github.io/wos-calc/";
const ADDR = {
  sim: { first: SIM, name: "시뮬레이터 주소", stop: "안 보냅니다", go: to => to.far ? `값이 ${shortHost(to.host)} 로 갑니다` : `이 컴퓨터(${to.host})로 보냅니다`, warn: to => to.far },
  site: { first: SITE, name: "계산기 주소", stop: "안 엽니다", go: to => `${shortHost(to.host)} 로 열립니다`, warn: () => false },
};
// 적은 주소 → {host, far} · 못 쓰면 null. http 는 이 컴퓨터만, https 는 직접 적은 어디든. 이름 · 비밀번호(@)가 든 주소는 안 받는다
function addrAt(s) {
  if (typeof s !== "string" || !/^https?:\/\/[^\s\\]+$/i.test(s) || /^[^/]*\/\/[^/?#]*@/.test(s)) return null;
  let u; try { u = new URL(s); } catch (e) { return null; }
  const here = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  return here || u.protocol === "https:" ? { host: u.host, far: !here } : null;
}
// 계산기 주소 → 뒤에 ?… 를 붙일 앞부분. 붙여넣다 딸려 온 ?tab=svs · #… 는 떼고, 끝의 / 는 없으면 붙인다(…/index.html 은 그대로)
function siteBase(s) {
  if (!addrAt(s)) return null;
  const u = new URL(s);
  return u.origin + u.pathname + (/(\/|\.html?)$/i.test(u.pathname) ? "" : "/");
}
// 긴 이름은 가운데를 줄인다 — 어디의 주소인지는 끝에 적혀 있다
const shortHost = h => h.length > 30 ? h.slice(0, 9) + "…" + h.slice(-20) : h;
