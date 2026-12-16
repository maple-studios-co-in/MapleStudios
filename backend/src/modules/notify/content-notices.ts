import type { PolicyRequest } from "../access/policy.js";
import { logger } from "../../lib/logger.js";
import { Project } from "../business/business.model.js";
import { projectMemberships } from "../business/business.access.js";
import type { Item } from "../content/workflow.js";
import { actorOf, notify, peopleWho, settle } from "./notify.js";

export type ContentState = { ownerId: string | null; variants: { channel: string; status: string }[] };
export const contentState = (item: Pick<Item, "ownerId" | "variants">): ContentState => ({ ownerId: item.ownerId, variants: item.variants.map((v) => ({ channel: v.channel, status: v.status })) });
const names: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", x: "X" };

/** Who hears about a content piece: its maker, and the people on the project who may review content. */
export async function contentNotices(req: PolicyRequest, before: ContentState | null, item: Item, id: string, reason?: string) {
  try {
    const actor = await actorOf(req), who = actor.name || "Someone", about = `content:${id}`;
    const base = { area: "content" as const, projectId: item.projectId, about, href: `/admin/content?project=${item.projectId}&item=${id}` };
    if (item.ownerId && item.ownerId !== before?.ownerId) {
      if (before?.ownerId) await settle(about, ["assigned", "returned"], before.ownerId);
      await notify([item.ownerId], actor, { ...base, kind: "assigned", title: `${who} gave you “${item.title}”`, body: "Content piece" });
    }
    for (const v of item.variants) {
      const was = before?.variants.find((x) => x.channel === v.channel)?.status;
      if (was === v.status) continue;
      const maker = [v.snapshot?.submittedBy, item.ownerId], where = names[v.channel] ?? v.channel;
      if (v.status === "in_review") {
        const project = await Project.findById(item.projectId);
        const team = project ? projectMemberships(project).map((m) => m.userId) : [];
        const able = (await peopleWho("content", "review", item.projectId, team)).filter((u) => u !== v.snapshot?.submittedBy);
        await notify(able, actor, { ...base, kind: "review", title: `“${item.title}” is ready for your review`, body: `${who} · ${where}` });
      } else if (was === "in_review") {
        if (!item.variants.some((x) => x.status === "in_review")) await settle(about, ["review"]);
        if (v.status === "approved") await notify(maker, actor, { ...base, kind: "approved", title: `${who} approved “${item.title}”`, body: where });
        if (v.status === "changes_requested") await notify(maker, actor, { ...base, kind: "returned", title: `${who} asked for changes on “${item.title}”`, body: reason ?? where });
      }
    }
  } catch (err) {
    logger.error({ err, item: id }, "notify: content");
  }
}
