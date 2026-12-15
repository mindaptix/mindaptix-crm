/**
 * Pure helpers for "voice task": turning a spoken Super Admin command
 * ("Vishal ke liye task banao, ABC project par login page fix karna hai, kal shaam 6 baje tak")
 * into a task draft. The model only proposes ids from the lists we send; everything is re-checked here.
 */

export type VoicePerson = { id: string; fullName: string };
export type VoiceProject = { id: string; name: string; clientName: string };
export type VoicePriority = "LOW" | "MEDIUM" | "HIGH";

export type VoiceTaskDraft = {
  transcript: string;
  employee: VoicePerson | null;
  project: { id: string; name: string } | null;
  title: string;
  description: string;
  dueDate: string;
  dueTime: string;
  priority: VoicePriority;
  labels: string[];
  warnings: string[];
};

const LABELS = ["SEO", "DESIGN", "DEV", "ADS", "CONTENT", "SALES"];
const PRIORITIES: VoicePriority[] = ["LOW", "MEDIUM", "HIGH"];

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, " ").trim();

/** Adds days to a YYYY-MM-DD key (calendar math in UTC so the machine timezone does not matter). */
export function addDaysToKey(key: string, days: number) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Name match without the model: full name first, then a unique first name. */
export function matchPerson(text: string, people: VoicePerson[]): VoicePerson | null {
  const haystack = ` ${normalize(text)} `;
  const full = people.filter((person) => normalize(person.fullName).length >= 3 && haystack.includes(` ${normalize(person.fullName)} `));
  if (full.length === 1) return full[0];
  const first = people.filter((person) => {
    const name = normalize(person.fullName).split(" ")[0] ?? "";
    return name.length >= 3 && haystack.includes(` ${name} `);
  });
  return first.length === 1 ? first[0] : null;
}

/** Longest project (or client) name that appears in the text. */
export function matchProject(text: string, projects: VoiceProject[]): VoiceProject | null {
  const haystack = ` ${normalize(text)} `;
  let best: { project: VoiceProject; length: number } | null = null;
  for (const project of projects) {
    for (const candidate of [project.name, project.clientName]) {
      const needle = normalize(candidate ?? "");
      if (needle.length < 3) continue;
      if (haystack.includes(` ${needle} `) && (!best || needle.length > best.length)) best = { project, length: needle.length };
    }
  }
  return best?.project ?? null;
}

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Validates the model's JSON (or an empty object when the model is unavailable) into a safe draft.
 * now = current time; today/nowTime are the IST date key and HH:MM.
 */
export function buildDraft(
  transcript: string,
  model: Record<string, unknown>,
  people: VoicePerson[],
  projects: VoiceProject[],
  clock: { today: string; nowTime: string },
): VoiceTaskDraft {
  const warnings: string[] = [];
  const byId = <T extends { id: string }>(list: T[], id: unknown) => (typeof id === "string" ? list.find((item) => item.id === id) ?? null : null);

  const employee = byId(people, model.employeeId) ?? matchPerson(transcript, people);
  if (!employee) warnings.push("Could not tell who the task is for. Pick the employee.");

  const projectMatch = byId(projects, model.projectId) ?? matchProject(transcript, projects);
  const project = projectMatch ? { id: projectMatch.id, name: projectMatch.name } : null;

  let title = clean(model.title, 160);
  if (title.length < 3) title = clean(transcript, 120);
  if (project && !normalize(title).includes(normalize(project.name))) {
    // Tasks are linked to projects by name, so keep the project name in the title.
    title = `${project.name}: ${title}`.slice(0, 160);
  }
  let description = clean(model.description, 4000);
  if (description.length < 6) description = title;
  if (!normalize(description).includes(normalize(transcript).slice(0, 40))) description = `${description}\n\nVoice command: "${transcript.trim()}"`;

  const tomorrow = addDaysToKey(clock.today, 1);
  let dueDate = typeof model.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(model.dueDate) ? model.dueDate : tomorrow;
  let dueTime = typeof model.dueTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(model.dueTime) ? model.dueTime : "19:00";
  if (dueDate < clock.today || (dueDate === clock.today && dueTime <= clock.nowTime)) {
    warnings.push("The deadline was in the past, so it was moved to tomorrow.");
    dueDate = tomorrow;
    if (dueTime <= "00:00") dueTime = "19:00";
  }

  const priority = PRIORITIES.includes(String(model.priority).toUpperCase() as VoicePriority) ? (String(model.priority).toUpperCase() as VoicePriority) : "MEDIUM";
  const labels = Array.isArray(model.labels) ? [...new Set(model.labels.map((label) => String(label).toUpperCase()).filter((label) => LABELS.includes(label)))] : [];

  return { transcript: transcript.trim(), employee, project, title, description, dueDate, dueTime, priority, labels, warnings };
}
