"use strict";
// wos-calc 의 계산 파일이 부르는 이름. 확장은 한국어만 쓴다.
const LANG = "ko";
function L(ko) { return ko; }
function HN(h) { return h.kr; }
function i18nFill(target, build) { const v = build(); if (Array.isArray(target)) target.push(...v); else Object.assign(target, v); return target; }
