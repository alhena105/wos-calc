"use strict";
// wos-calc 의 계산 파일이 부르는 두 함수. 확장은 한국어만 쓴다.
function L(ko) { return ko; }
function i18nFill(target, build) { const v = build(); if (Array.isArray(target)) target.push(...v); else Object.assign(target, v); return target; }
