import { statusLabel } from "./task-logic";

export type Entry = { at: string; actor: string; actorId?: string; actorName?: string; action: string; status?: string; comment?: string; changed?: string[] };
export type Line = { key: string; at: string; who: { id: string; name: string }; text?: string; comment?: string };

const details: Record<string, string> = { title: "title", description: "description", dueDate: "due date", assigneeId: "assignee", reviewerId: "reviewer", milestoneId: "milestone", priority: "priority", reference: "link", blockedReason: "reason" };
const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
function says(e: Entry): string {
  if (e.action === "commented") return "";
  if (e.action === "created") return "created this task";
  if (e.action === "accepted") return "approved this";
  if (e.action === "changes-requested") return "sent this back for changes";
  if (e.action === "content_assigned") return "created this from a content topic";
  if (e.action === "content_status" || e.changed?.includes("status")) return `moved this to ${statusLabel(e.status ?? "")}`;
  const words = (e.changed ?? []).map((k) => details[k]).filter(Boolean);
  return words.length ? `changed the ${listed(words)}` : "";
}
/** Oldest first, like a conversation. Small edits made one after another by the same person become one line. */
export function conversation(newestFirst: Entry[]): Line[] {
  const out: (Line & { edits?: Set<string> })[] = [];
  [...newestFirst].reverse().forEach((e, i) => {
    const who = { id: e.actorId || e.actor, name: e.actorName || (e.actor === "content-workflow" ? "Content" : "Former teammate") };
    const text = says(e), edits = text.startsWith("changed the ") ? (e.changed ?? []).map((k) => details[k]).filter(Boolean) : [];
    const last = out.at(-1);
    if (edits.length && last?.edits && !e.comment && last.who.id === who.id && Date.parse(e.at) - Date.parse(last.at) < 30 * 60_000) {
      edits.forEach((w) => last.edits!.add(w));
      Object.assign(last, { at: e.at, text: `changed the ${listed([...last.edits])}` });
    } else if (text || e.comment) out.push({ key: `${e.at}:${i}`, at: e.at, who, ...(text ? { text } : {}), ...(e.comment ? { comment: e.comment } : {}), ...(edits.length && !e.comment ? { edits: new Set(edits) } : {}) });
  });
  return out;
}
export function ago(at: string, now = Date.now()): string {
  const minutes = Math.round((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}
