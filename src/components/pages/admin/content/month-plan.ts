import type { Proposal } from "./CampaignProposal";

export function monthDays(start: string) {
  const date = new Date(start);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

export function nextMonth(today: string) {
  const date = new Date(today);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

export type PlanEdit = { title: string; hook: string; day: number; time: string };
export function draftSelection(plan: Proposal, edits: Record<number, PlanEdit>, selected: number[]) {
  const result = plan.result!;
  const used = new Set<string>();
  return [...new Set(selected)]
    .filter((i) => !plan.saved[i])
    .map((index) => {
      const idea = result.concepts.ideas[index],
        slot = result.strategy.slots[index];
      const entry = edits[index] ?? { title: idea.title, hook: idea.hook, day: slot.day, time: slot.time };
      const key = [slot.channel, entry.day, entry.time].join("/");
      if (!entry.title.trim() || !entry.hook.trim() || !entry.time)
        throw Error("Add a title, opening line and time to every selected post.");
      if (used.has(key)) throw Error("Two posts use the same platform and time. Adjust one before adding them.");
      used.add(key);
      return { index, ...entry };
    });
}

// An accepted slot has a stable server ID. Persist each result immediately, so
// a conflict on a later date never causes completed posts to be submitted again.
export async function addDrafts(
  plan: Proposal,
  edits: Record<number, PlanEdit>,
  selected: number[],
  create: (post: PlanEdit & { index: number }) => Promise<{ id: string }>,
  progress: (plan: Proposal, index: number) => void,
) {
  let saved = plan.saved;
  for (const post of draftSelection(plan, edits, selected)) {
    const { id } = await create(post);
    saved = saved.map((previous, i) => (i === post.index ? id : previous));
    progress({ ...plan, saved }, post.index);
  }
}
