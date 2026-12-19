#!/usr/bin/env node
/**
 * Seed Andy's 4-week project tasks into the CRM.
 *
 * Usage:
 *   MONGO_URI="mongodb+srv://..." ADMIN_USER_ID="<admin-id>" node scripts/seed-andy-tasks.mjs
 *
 * The script reads the updated CSV, maps each assignee name to a CRM user,
 * and creates PENDING tasks assigned to each person (including Jyoti).
 *
 * It will print a summary and ask for confirmation before writing.
 */

import mongoose from "mongoose";
import { readFileSync } from "fs";
import { createInterface } from "readline";

const MONGO_URI = process.env.MONGO_URI;
const ADMIN_USER_ID = process.env.ADMIN_USER_ID; // The super-admin creating the tasks (Kartik)

if (!MONGO_URI) { console.error("Set MONGO_URI"); process.exit(1); }
if (!ADMIN_USER_ID) { console.error("Set ADMIN_USER_ID"); process.exit(1); }

// ── CSV parser (simple, no deps) ─────────────────────────────────
function parseCSV(text) {
  const lines = text.split("\n");
  const headers = parseLine(lines[0]);
  return lines.slice(1).filter(l => l.trim()).map(l => {
    const vals = parseLine(l);
    const obj = {};
    headers.forEach((h, i) => obj[h] = vals[i] ?? "");
    return obj;
  });
}
function parseLine(line) {
  const result = []; let cur = ""; let inQuote = false;
  for (const ch of line) {
    if (ch === '"') { inQuote = !inQuote; continue; }
    if (ch === ',' && !inQuote) { result.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  result.push(cur.trim());
  return result;
}

// ── Map priority ─────────────────────────────────────────────────
function mapPriority(p) {
  const u = (p || "").toUpperCase();
  if (u === "HIGH") return "HIGH";
  if (u === "LOW") return "LOW";
  return "MEDIUM";
}

// ── Map labels from project name ─────────────────────────────────
function mapLabels(role, title) {
  const labels = [];
  const r = (role || "").toLowerCase();
  const t = (title || "").toLowerCase();
  if (r.includes("seo") || t.includes("seo") || t.includes("keyword") || t.includes("search console")) labels.push("SEO");
  if (r.includes("design") || t.includes("design") || t.includes("figma")) labels.push("DESIGN");
  if (r.includes("developer") || t.includes("repo") || t.includes("next.js") || t.includes("code") || t.includes("build") || t.includes("sanity") || t.includes("deploy")) labels.push("DEV");
  if (t.includes("content") || t.includes("copy") || t.includes("blog")) labels.push("CONTENT");
  return [...new Set(labels)];
}

// ── Main ─────────────────────────────────────────────────────────
await mongoose.connect(MONGO_URI);
console.log("Connected to MongoDB");

// Get all users to map names → IDs
const User = mongoose.connection.collection("users");
const users = await User.find({}, { projection: { fullName: 1, email: 1, role: 1 } }).toArray();

console.log("\nCRM Users:");
users.forEach(u => console.log(`  ${u._id} — ${u.fullName} (${u.role})`));

// Try to match assignee names
const nameMap = {};
for (const u of users) {
  const lower = u.fullName.toLowerCase();
  nameMap[lower] = u._id.toString();
  // Also map first name
  const first = lower.split(" ")[0];
  nameMap[first] = u._id.toString();
}

// Read CSV
const csv = readFileSync("/mnt/project-files/Andy_projects_4week_CRM_tasks_updated.csv", "utf-8");
const rows = parseCSV(csv);

console.log(`\nCSV has ${rows.length} tasks`);

// Map and prepare tasks
const tasks = [];
const unmapped = new Set();

for (const row of rows) {
  const assigneeName = (row.Assignee || "").trim().toLowerCase();
  const userId = nameMap[assigneeName];
  if (!userId) {
    unmapped.add(row.Assignee);
    continue;
  }

  // Parse deadline from Due field (e.g. "2026-12-21 18:30 IST")
  const dueParts = (row.Due || "").split(" ");
  const dueDate = dueParts[0] || row.Date;
  const dueTime = dueParts[1] || "18:30";
  // Convert IST to UTC: subtract 5:30
  const [hh, mm] = dueTime.split(":").map(Number);
  const deadlineLocal = new Date(`${dueDate}T${dueTime}:00+05:30`);

  const title = (row["Task title"] || "").slice(0, 160);
  let desc = (row.Description || "").slice(0, 5000);
  if (row.Notes) desc += `\n\nNote: ${row.Notes}`;
  if (desc.length < 6) desc = title + " — see plan for details.";

  tasks.push({
    title,
    description: desc,
    assignedUserId: userId,
    assignedByUserId: ADMIN_USER_ID,
    workDate: row.Date || "",
    dueDate,
    deadlineAt: deadlineLocal,
    status: "PENDING",
    priority: mapPriority(row.Priority),
    labels: mapLabels(row.Role, row["Task title"]),
    attachments: [],
    comments: [],
    checklist: [],
    delayExplanations: [],
    completedAt: null,
    completionNote: "",
    proofUrls: [],
    aiVerification: null,
    reviewedAt: null,
  });
}

if (unmapped.size) {
  console.log(`\n⚠️  Could not map these assignees (no matching CRM user):`);
  for (const name of unmapped) console.log(`  - "${name}"`);
  console.log("Their tasks will be skipped. Add them as CRM users first, then re-run.");
}

console.log(`\nReady to create ${tasks.length} tasks in the CRM.`);
console.log("Breakdown by assignee:");
const byUser = {};
for (const t of tasks) {
  const name = users.find(u => u._id.toString() === t.assignedUserId)?.fullName || t.assignedUserId;
  byUser[name] = (byUser[name] || 0) + 1;
}
for (const [name, count] of Object.entries(byUser)) console.log(`  ${name}: ${count} tasks`);

// Confirm
const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await new Promise(resolve => rl.question("\nProceed? (yes/no): ", resolve));
rl.close();

if (answer.toLowerCase() !== "yes") {
  console.log("Aborted.");
  await mongoose.disconnect();
  process.exit(0);
}

// Insert
const Task = mongoose.connection.collection("tasks");
const result = await Task.insertMany(tasks);
console.log(`\n✅ Created ${result.insertedCount} tasks in the CRM.`);

await mongoose.disconnect();
