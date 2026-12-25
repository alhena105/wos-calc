// 편성 하나의 값 정리 · 편성 링크 · 채팅용 글. DOM 도 저장소도 모르는 함수만 있다 — 사이트(render.js)와 브라우저 확장이 같이 쓴다.
//   편성 = {m 모드, l 리더 3, w 전무 3, r 내 병비 3, e 상대 병비 3, g 서버 세대, sk 토글, b · fc 일반공격, t 시각} · 값은 입력칸의 문자열 그대로
const LU_CLS=["infantry","lancer","marksman"];
function luClean(x){
 if(!x||typeof x!=="object")return null;
 const a3=a=>Array.isArray(a)&&a.length===3;
 if(!a3(x.l)||!a3(x.w)||!a3(x.r)||!a3(x.e))return null;
 const num=(v,max)=>{const t=String(v==null?"":v).trim();if(t==="")return "";const n=+t;return isFinite(n)?String(Math.max(0,Math.min(max,n))):"";};
 const g=String(x.g),maxGen=Math.max.apply(null,HEROES.map(h=>h.gen||0));
 return {m:x.m==="defender"||x.m==="solo"?x.m:"rally",
  l:x.l.map((id,i)=>{const h=byId[id];return h&&h.cls===LU_CLS[i]?h.id:"";}),   // 없어진 영웅 · 병종이 안 맞는 id 는 빈 칸으로
  w:x.w.map(v=>num(v,10)),r:x.r.map(v=>num(v,9999)),e:x.e.map(v=>num(v,9999)),
  g:g==="99"||(/^\d+$/.test(g)&&+g>=1&&+g<=maxGen)?String(+g):"99",sk:x.sk?1:0,t:+x.t||0,   // String(+g) — "007" 같은 값이 select 에 없는 옵션으로 들어가 칸이 비지 않게
  b:SOLO_BASES.indexOf(+x.b)>=0&&String(x.b).trim()!==""?String(+x.b):String(SOLO_BASE_DEF),   // 일반공격의 계정 기본 스탯 — 옛 저장값(필드 없음)은 기본값
  // 일반공격의 병영 불의 수정 — 문자열 · 숫자만 받는다(배열 [5] 도 +[5]===5 라 걸러야 한다) · 목록 밖이거나 옛 저장값(필드 없음)이면 0
  fc:(typeof x.fc==="string"||typeof x.fc==="number")&&String(x.fc).trim()!==""&&SOLO_FCS.indexOf(+x.fc)>=0?String(+x.fc):String(SOLO_FC_DEF)};
}
function luKey(s){return [s.m,s.l.join(","),s.r.map(v=>+v||0).join("/"),s.g].join("|");}
// 편성 링크 — 편성 값 그대로(?m=모드&l=보,창,궁&w=전무&r=병비&g=세대 …). base = 계산기 주소
function luUrl(s,base){
 const enc=a=>a.map(v=>encodeURIComponent(v)).join(",");
 const q=["m="+s.m,"l="+enc(s.l),"w="+enc(s.w),"r="+enc(s.r)];
 if(s.m!=="solo"&&s.e.some(v=>v!==""))q.push("e="+enc(s.e));   // 일반공격은 상대 병비를 안 쓴다
 q.push("g="+s.g);
 if(s.m!=="solo"&&s.sk)q.push("sk=1");
 if(s.m==="solo")q.push("b="+s.b,"fc="+s.fc);
 return base+"?"+q.join("&");
}
// 링크의 값(URLSearchParams) → 편성. 없는 칸은 화면 기본값으로 채우고 전부 luClean 을 거친다.
function luFromQuery(q){
 const a3=(k,def)=>{if(!q.has(k))return def.slice();const v=String(q.get(k)).split(",");while(v.length<3)v.push("");return v.slice(0,3);};
 return luClean({m:q.get("m")||"rally",l:a3("l",["","",""]),w:a3("w",["10","10","10"]),r:a3("r",["48","4","48"]),e:a3("e",["","",""]),
  g:q.get("g")||"99",sk:q.get("sk")==="1"?1:0,b:q.get("b")||"",fc:q.get("fc")||""});
}
// 채팅용 글(링크 줄은 부르는 쪽이 붙인다) — 화면의 카드와 **같은 값**(joinerGuide 의 답 J)에서 만든다.
// 시트 줄과 계산 줄을 섞지 않는다(라벨로 가른다 · 배율은 계산 줄에만).
function joinerChat(mode,heroes,r,gcap,J){
 const {sheetRows,near,rec,recV,ownRes}=J,uniq=a=>a.filter((x,i)=>a.indexOf(x)===i);
 const nmCell=cell=>cell.map(id=>HN(byId[id])).join("/");
 const shareLines=[(mode==="rally"?"⚔️ "+L("공성","Rally"):"🛡️ "+L("수성","Garrison"))+" · "+heroes.map(HN).join(" / ")+
   " · "+L("병비 ","ratio ")+[r.inf,r.lan,r.mar].map(v=>v.toFixed(0)).join("/")+" · "+(gcap<99?L("Gen "+gcap+" 이하","Gen "+gcap+" and below"):L("세대 전체","all generations"))];
 if(sheetRows.length)sheetRows.forEach((c,i)=>{
  const seq=c.ao||(c.alt||[]).map((_,j)=>j);
  shareLines.push("📋 "+L("시트 조합(원문)","Sheet set (as written)")+(sheetRows.length>1?" "+(i+1):"")+": "+c.j.map(nmCell).join(" · ")+
   (c.j.length<4?" · "+L("빈칸 ","blank ")+(4-c.j.length):"")+
   (seq.length?" — "+L("대안 ","alternatives ")+seq.map(a=>typeof a==="number"?nmCell(c.alt[a]):"“"+a+"”").join(" · "):""));});   // 자유 문구 칸(or 25% 등)은 원문 그대로 따옴표 안에
 else shareLines.push("📋 "+L("시트: 이 편성의 행 없음","Sheet: no row for this lineup")+
   (near&&near.length?" ("+L("같은 리더가 다른 병비로 있음: ","same leaders at other ratios: ")+uniq(near.map(c=>c.rs.map(v=>v.join("/")).join(", "))).join(" · ")+")":""));
 shareLines.push("🧮 "+L("계산 추천(우리 공식 · 시트 등재만)","Calculated pick (our formula · sheet-listed only)")+": "+rec.map(x=>HN(x.h)).join(" · ")+" — "+L("전투 배율 ×","combat multiplier ×")+recV.toFixed(3));
 if(mode==="defender")shareLines.push("🛡️ "+L("주둔 조이너도 같은 공식 — 위 계산 추천이 그대로입니다(수성용 조이너는 따로 없음)","Garrison joiners use the same formula — the calculated pick above stands (no separate defensive joiners)"));
 if(ownRes)shareLines.push("🎒 "+L("보유 영웅으로(담은 영웅 안에서 · 한 영웅 한 장)","With your heroes (from your picks · one copy each)")+": "+
  (ownRes.ids.length?ownRes.ids.map(id=>HN(byId[id])).join(" · ")+" — "+L("전투 배율 ×","combat multiplier ×")+ownRes.v.toFixed(3):L("이 편성에서 값이 있는 영웅 없음","none adds anything here")));
 return shareLines;
}
