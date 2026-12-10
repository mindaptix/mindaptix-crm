// Tasks that only ask the employee to share information or give a status update.
// Their written reply is the deliverable, so no proof link or commit is needed.
const INFO_REQUEST_PATTERNS = [
  /\b(share|send|give|provide|tell|inform|confirm|report|collect)\b[^.\n]{0,40}\b(update|status|info|information|details?|report|progress|numbers?|count|list|feedback|eta|availability|contacts?|requirements?)\b/i,
  /\b(status|progress) (update|report|check)\b/i,
  /\bupdate (me|us|on|about|regarding|kartik|sir|the team|in (the )?(group|chat))\b/i,
  /\b(let (me|us) know|keep (me|us) (posted|updated)|reply with|revert with|get back (to|with))\b/i,
  /^\s*(info|information|status|details?)\b[\s:-]/i,
  /\b(batao|btao|bata ?do|bta ?do|bataye|bataiye|update ?(do|de|dena|dedo|dijiye|chahiye)|info ?(do|de|dena|dedo|dijiye|chahiye)|status ?(do|de|dena|dedo)|jankari|jaankari)\b/i,
  /\b(details?|info|status|update|report|list|numbers?|contacts?) ?(bhejo|bhej ?do|bhejna|send karo|share karo)\b/i,
];

/** True when the task only asks for information or a status update, not for code, design or content work. */
export function isInfoRequestTask(task: { title: string; description?: string }) {
  const text = `${task.title}\n${task.description ?? ""}`;
  return INFO_REQUEST_PATTERNS.some((pattern) => pattern.test(text));
}
