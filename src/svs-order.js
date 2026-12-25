/* =============================================================================
   svs-order.js — 랠리 콜 이름과 오더 글 (순수 함수 · DOM 접근 없음)
   -----------------------------------------------------------------------------
   svs-render.js 에 있던 것을 그대로 옮겼다. 사이트의 SvS 탭과 브라우저 확장(extension/)이
   같은 오더 글을 내도록 한 곳에 둔다. 상태는 인자 st 로 받는다.
============================================================================= */
function svsNm(c){return c.name||("#"+String(c.id||"").slice(1));}
function svsRallyNm(r){return r.name||L("이름 없는 랠리","Unnamed rally");}
function svsGrpNm(g){return g&&g.name?g.name:L("이름 없는 조","Unnamed group");}
function svsKindNm(k){
 return {now:L("지금 콜","Now call"),at:L("시각 지정 콜","Timed call"),counter:L("카운터 콜","Counter call")}[k]||L("동시 도착","Sync landing");
}
function svsSgn(sec){var v=Math.round(sec*10)/10;return (v<0?"−":"+")+String(Math.abs(v));}
/* 조에 내릴 오더 한 줄 — 「[1조 카렐 → Rex] Ace 15:31:05 열기 · Bolt 15:31:07 · Cyan 15:31:09 · 도착 Rex+2초」.
   시각은 집결을 여는 시각(게임 시각 · 시계 보정 반영)이고 착탄 순서다. 이미 연 리더는 실제로 연 시각이고, 정한 시각과 SVS_OPEN_TOL 넘게 다르면 몇 초 일찍 · 늦게인지 붙인다.
   조에 있는데 이 콜에 안 든 리더는 끝에 「제외」로 적는다. 오더 글은 이 함수 하나에서만 만든다. */
function svsOrderLine(st,now,cid){
 var cl=svsCallOf(st,cid); if(!cl)return "";
 var at=function(ms){return svsUtc(ms+(st.clock||0)*SVS_MS);};   // 게임 시각 = 이 기기의 시계 + 시계 보정
 var rows=svsSyncRows(st,now,cl.cid), en=cl.vs?svsRally(st,cl.vs):null, g=cl.grp?svsGroup(st,cl.grp):null;
 var who=g?svsGrpNm(g):L("콜 "+cl.cid,"Call "+cl.cid);
 var head="["+who+" "+(cl.kind==="counter"?L("카렐","counter"):svsKindNm(cl.kind))+(en?" → "+svsRallyNm(en):"")+"]";
 var parts=rows.map(function(w,i){
  var r=w.done?svsRally(st,w.done):null, t=r?r.t0:w.start, dv=r?(r.t0-w.start)/SVS_MS:0;
  var off=r&&Math.abs(dv)>SVS_OPEN_TOL?L(" ("+svsSgn(dv)+"초)"," ("+svsSgn(dv)+"s)"):"";
  return svsNm(w)+" "+(r?L(at(t)+" 열었음"+off,"opened "+at(t)+off):i?at(t):L(at(t)+" 열기","open "+at(t)));
 });
 var land=en?L("도착 "+svsRallyNm(en)+svsSgn((cl.land-svsLand(en))/SVS_MS)+"초","land "+svsRallyNm(en)+svsSgn((cl.land-svsLand(en))/SVS_MS)+"s"):L("도착 "+at(cl.land),"land "+at(cl.land));
 var ids=cl.items.map(function(it){return it.id;}), left=g?g.ids.filter(function(id){return ids.indexOf(id)<0;}).map(function(id){var c=svsCity(st,id);return c?svsNm(c):id;}):[];
 return head+" "+parts.concat([land]).join(" · ")+(left.length?L(" · 제외 "," · left out ")+left.join(", "):"");
}
