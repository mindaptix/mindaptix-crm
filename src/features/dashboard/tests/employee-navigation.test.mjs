import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function loadConfig() {
  const source = readFileSync("src/features/dashboard/config.ts", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require() { throw new Error("Unexpected runtime dependency"); } });
  return exports;
}

test("employee navigation contains only personal work and self-service areas", () => {
  const { getDashboardNavItemsForRole } = loadConfig();
  const keys = getDashboardNavItemsForRole("EMPLOYEE").map((item) => item.key);

  for (const key of ["dashboard", "projects", "attendance", "tasks", "dsr", "salary"]) {
    assert.equal(keys.includes(key), true, `${key} must be available to employees`);
  }
  for (const key of ["employees", "portfolio", "reports", "payments", "assets", "alldocs"]) {
    assert.equal(keys.includes(key), false, `${key} must not be available to employees`);
  }
});

test("client and finance pages are visible to the Super Admin only", () => {
  const { getDashboardNavItemsForRole } = loadConfig();
  for (const key of ["clients", "finance", "payments", "payroll"]) {
    assert.equal(getDashboardNavItemsForRole("SUPER_ADMIN").some((i) => i.key === key), true, `${key} must be available to the Super Admin`);
    for (const role of ["MANAGER", "EMPLOYEE", "SALES"]) {
      assert.equal(getDashboardNavItemsForRole(role).some((i) => i.key === key), false, `${key} must not be available to ${role}`);
    }
  }
});
