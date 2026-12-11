import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ExcelJS from "exceljs";

const require = createRequire(import.meta.url);

test("patched ExcelJS streaming writer/reader remain compatible", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crm-xlsx-security-"));
  try {
    const filename = join(dir, "report.xlsx");
    const book = new ExcelJS.stream.xlsx.WorkbookWriter({ filename, useSharedStrings: true });
    const sheet = book.addWorksheet("Report");
    sheet.addRow(["Employee", "Amount"]).commit();
    sheet.addRow(["Example", 4000]).commit();
    await book.commit();
    const normal = new ExcelJS.Workbook();
    await normal.xlsx.load(await readFile(filename));
    assert.equal(normal.getWorksheet("Report").getCell("B2").value, 4000);
    const rows = [];
    for await (const worksheet of new ExcelJS.stream.xlsx.WorkbookReader(filename, { sharedStrings: "cache" })) {
      for await (const row of worksheet) rows.push(row.values.slice(1));
    }
    assert.deepEqual(rows, [["Employee", "Amount"], ["Example", 4000]]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("patched glob and uuid keep the interfaces consumed by ExcelJS dependencies", () => {
  const utils = require("archiver-utils");
  assert.ok(utils.file.expand({ cwd: process.cwd() }, ["package.json"]).includes("package.json"));
  const fromExcel = createRequire(require.resolve("exceljs"));
  assert.match(fromExcel("uuid").v4(), /^[a-f0-9-]{36}$/);
});
