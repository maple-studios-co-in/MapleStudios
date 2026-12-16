import type { Filters } from "./leadFilter";
import type { LeadFilter } from "./types";

export type Queue = NonNullable<LeadFilter["followUp"]> | "";
/** What each queue says when it has nothing, as an answer rather than an absence. */
export const queues: { id: Queue; label: string; empty: string }[] = [
  { id: "today", label: "Today", empty: "No follow-ups due today" },
  { id: "overdue", label: "Overdue", empty: "Nothing is overdue" },
  { id: "upcoming", label: "Upcoming", empty: "No follow-ups planned after today" },
  { id: "waiting", label: "Waiting for client", empty: "Nobody is waiting to reply" },
  { id: "unassigned", label: "Unassigned", empty: "Every open lead has an owner" },
  { id: "", label: "All leads", empty: "No leads yet" },
];

const count = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "lead" : "leads"}`;
export type Empty = { title: string; body: string; act: "all" | "clear" | "new" | null; label?: string; also?: "clear" };
/**
 * Why a list is empty, and the way on. `total` is every lead this person may see; `matching` is how many of those fit the
 * filters in any queue. Either may still be on its way.
 */
export function whyEmpty({ queue, filtered, total, matching }: { queue: Queue; filtered: boolean; total?: number; matching?: number }): Empty {
  if (total === 0) return { title: "No leads yet", body: "Leads you add, import or are given appear here.", act: "new" };
  if (filtered) {
    if (queue && matching) return { title: "No matches in this list", body: `${count(matching)} elsewhere ${matching === 1 ? "fits" : "fit"} your search and filters.`, act: "all", label: `Show ${matching === 1 ? "it" : `all ${matching.toLocaleString("en-IN")}`} in All leads`, also: "clear" };
    return { title: "No leads match", body: "Search finds whole words, such as a full name or company. Check the spelling, or clear the filters.", act: "clear", label: "Clear search and filters" };
  }
  const { empty } = queues.find((q) => q.id === queue)!;
  if (!queue || total === undefined) return { title: empty, body: "", act: queue ? "all" : null, label: "Show all leads" };
  return { title: empty, body: `You can see ${count(total)} in all.`, act: "all", label: total === 1 ? "Show the lead" : `Show all ${count(total)}` };
}

export type Chip = { key: string; label: string; without: Partial<Filters> | "owner" };
const list = (s: string) => s.split(",").map((t) => t.trim()).filter(Boolean);
/** Every filter in force, one by one, so a closed filter panel never hides why a list is short. Search shows itself. */
export function chips(f: Filters, owner: string, stageLabel: (s: string) => string, offer: (tag: string) => string | undefined = () => undefined): Chip[] {
  return [
    ...f.stage.map((s) => ({ key: `stage:${s}`, label: stageLabel(s), without: { stage: f.stage.filter((x) => x !== s) } })),
    ...(owner ? [{ key: "owner", label: `Owner: ${owner}`, without: "owner" as const }] : []),
    ...(f.owner.trim() ? [{ key: "legacy-owner", label: `Earlier owner: ${f.owner.trim()}`, without: { owner: "" } }] : []),
    ...list(f.tags).map((t) => ({ key: `tag:${t}`, label: offer(t) ?? `Tag: ${t}`, without: { tags: list(f.tags).filter((x) => x !== t).join(", ") } })),
    ...(f.industry.trim() ? [{ key: "industry", label: `Industry: ${f.industry.trim()}`, without: { industry: "" } }] : []),
    ...(f.city.trim() ? [{ key: "city", label: `City: ${f.city.trim()}`, without: { city: "" } }] : []),
    ...(f.hasEmail ? [{ key: "email", label: "Has email", without: { hasEmail: false } }] : []),
    ...(f.hasPhone ? [{ key: "phone", label: "Has phone", without: { hasPhone: false } }] : []),
  ];
}
