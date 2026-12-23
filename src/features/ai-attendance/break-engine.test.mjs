import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
function load(file, env = {}) {
  const exports = {}; const require=createRequire(import.meta.url);
  runInNewContext(ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:(name)=>name==="server-only"?{}:require(name),Buffer,process:{env}});
  return exports;
}
const {emptyDeskState,observeDesk,openBreakSeconds,totalBreakSeconds}=load("src/features/ai-attendance/break-engine.ts");
const tick=(s,occupied,t)=>observeDesk(s,occupied,1_000_000+t);
test("short desk departures do not create a break",()=>{let s=tick(emptyDeskState(),true,0);s=tick(s,false,5000);s=tick(s,false,35000);s=tick(s,true,60000);assert.equal(s.events.length,0);assert.equal(s.breakSeconds,0);});
test("continuous absence and return create one automatic break",()=>{let s=tick(emptyDeskState(),true,0);for(const t of [5000,35000,65000,95000])s=tick(s,false,t);assert.equal(s.events[0].type,"BREAK_START");assert.equal(s.breakStartedAt,1_005_000);s=tick(s,true,100000);s=tick(s,true,115000);assert.equal(s.breakStartedAt,null);assert.equal(s.breakSeconds,95);assert.equal(s.events.length,2);s=tick(s,true,120000);assert.equal(s.events.length,2);});
test("unknown or initially empty desk never establishes a departure",()=>{let s=emptyDeskState();for(let t=0;t<200000;t+=10000)s=tick(s,false,t);assert.equal(s.breakStartedAt,null);s=tick(s,true,200000);s=tick(s,null,205000);for(let t=210000;t<330000;t+=10000)s=tick(s,false,t);assert.equal(s.breakStartedAt,null);});
test("camera gaps do not count offline time as break",()=>{let s=tick(emptyDeskState(),true,0);s=tick(s,false,10000);s=tick(s,false,90000);assert.equal(s.requiresReview,true);assert.equal(s.breakStartedAt,null);assert.equal(s.breakSeconds,0);});
test("uncertainty during a break requires review; old observations are ignored",()=>{let s=tick(emptyDeskState(),true,0);for(const t of [5000,35000,65000,95000])s=tick(s,false,t);const same=tick(s,true,90000);assert.equal(same,s);s=tick(s,null,100000);assert.equal(s.requiresReview,true);s=tick(s,true,110000);assert.equal(s.breakSeconds,0);});
test("office QR rejects tampering and expires after ninety seconds",()=>{const {createOfficeQr,verifyOfficeQr}=load("src/features/ai-attendance/qr.ts",{AI_ATTENDANCE_QR_SECRET:"a".repeat(64)});const token=createOfficeQr(1000000);assert.equal(verifyOfficeQr(token,1000001),true);assert.equal(verifyOfficeQr(token,1090000),false);assert.equal(verifyOfficeQr(token+"x",1000001),false);assert.equal(verifyOfficeQr(token,900000),false);});
test("the break total includes a live open break and stops at the last observation",()=>{let s=tick(emptyDeskState(),true,0);for(let t=5000;t<=3_605_000;t+=10000)s=tick(s,false,t);assert.equal(s.breakSeconds,0);assert.equal(totalBreakSeconds(s),3600);s=tick(s,true,3_610_000);assert.equal(openBreakSeconds(s),3605);s=tick(s,true,3_625_000);assert.equal(openBreakSeconds(s),0);assert.equal(totalBreakSeconds(s),3605);});
test("a short break that turns uncertain never grows into the daily limit",()=>{let s=tick(emptyDeskState(),true,0);for(const t of [5000,35000,65000,95000])s=tick(s,false,t);assert.equal(totalBreakSeconds(s),90);s=tick(s,null,100000);for(let t=110000;t<7_200_000;t+=10000)s=tick(s,true,t);assert.equal(s.requiresReview,true);assert.notEqual(s.breakStartedAt,null);assert.equal(totalBreakSeconds(s),0);});
