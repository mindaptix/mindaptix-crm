export type MatchableProject = { id: string; name: string; clientName: string };

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Tasks are not linked to projects in the schema, so match a task to one of the
 * employee's own projects when the project or client name appears in its text.
 * Longest name wins so "Acme Store" beats "Acme". Names under 3 chars are ignored.
 */
export function matchTaskToProject<T extends MatchableProject>(task: { title: string; description?: string }, projects: T[]): T | null {
  const haystack = ` ${normalize(`${task.title} ${task.description ?? ""}`)} `;
  let best: { project: T; length: number } | null = null;
  for (const project of projects) {
    for (const candidate of [project.clientName, project.name]) {
      const needle = normalize(candidate ?? "");
      if (needle.length < 3) continue;
      if (haystack.includes(` ${needle} `) && (!best || needle.length > best.length)) {
        best = { project, length: needle.length };
      }
    }
  }
  return best?.project ?? null;
}
