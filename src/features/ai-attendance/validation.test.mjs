import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(file) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(code, { exports });
  return exports;
}
const { parseOccupancy, isOccupancyFresh } = load("src/features/ai-attendance/validation.ts");
test("occupancy rejects invalid and impossible counts", () => {
  for (const value of [null, {}, {personCount: -1, occupiedDesks: 0, totalDesks: 5}, {personCount: 2.5, occupiedDesks: 1, totalDesks: 5}, {personCount: 2, occupiedDesks: 3, totalDesks: 5}, {personCount: 4, occupiedDesks: 3, totalDesks: 2}, {personCount: "3", occupiedDesks: 1, totalDesks: 5}]) assert.equal(parseOccupancy(value), null);
});
test("zero occupancy is valid and identity fields are discarded", () => {
  const result = parseOccupancy({ personCount: 0, occupiedDesks: 0, totalDesks: 5, employeeId: "private" });
  assert.equal(JSON.stringify(result), '{"personCount":0,"occupiedDesks":0,"totalDesks":5}');
});
test("missing, future and stale detections cannot imply a live connection", () => {
  const now = Date.now();
  assert.equal(isOccupancyFresh(new Date(now - 120000), now), true);
  assert.equal(isOccupancyFresh(new Date(now - 120001), now), false);
  assert.equal(isOccupancyFresh(new Date(now + 1), now), false);
  assert.equal(isOccupancyFresh(new Date("invalid"), now), false);
});
test("office monitoring navigation is restricted to leadership", () => {
  const { getDashboardNavItemsForRole } = load("src/features/dashboard/config.ts");
  for (const role of ["EMPLOYEE", "SALES"]) assert.equal(getDashboardNavItemsForRole(role).some(t => t.key === "ai-attendance"), false);
  for (const role of ["MANAGER", "SUPER_ADMIN"]) assert.equal(getDashboardNavItemsForRole(role).some(t => t.key === "ai-attendance"), true);
});
