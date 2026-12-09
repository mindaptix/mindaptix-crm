import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const mod = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("./private-performance-notice.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { module: mod, exports: mod.exports, require: (name) => { assert.equal(name, "server-only"); return {}; } });
const notice = mod.exports.getPrivatePerformanceNotice;
const vishal = "6a9a5cc81345de4f91b0f3a9";
test("private warning is delivered only to Vishal's employee session during its active dates", () => {
  assert.match(notice(vishal, "EMPLOYEE", "2026-12-09").body, /15 December 2026/);
  assert.match(notice(vishal, "EMPLOYEE", "2026-12-30").body, /30 December 2026/);
  for (const id of ["6a190e277f1138940b93cffb", "6a4b6a3dfdb4981c9f9d6518", "other"]) assert.equal(notice(id, "EMPLOYEE", "2026-12-10"), null);
  for (const role of ["SUPER_ADMIN", "MANAGER", "SALES"]) assert.equal(notice(vishal, role, "2026-12-10"), null);
  assert.equal(notice(vishal, "EMPLOYEE", "2026-12-08"), null);
  assert.equal(notice(vishal, "EMPLOYEE", "2026-12-31"), null);
});
