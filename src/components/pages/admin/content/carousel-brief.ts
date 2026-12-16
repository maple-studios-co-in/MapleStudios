import type {Channel} from "./api";
/** The brief a carousel is generated from, as the estimate resolves it and as the requester may edit it. */
export type CarouselBrief = { audience?: string; goal?: string; takeaway?: string; callToAction?: string };
export type BriefField = { value: string; source: "request" | "item" | "project" | "assumed" | "missing" };
export type BriefQuestion = { field: "audience" | "takeaway"; question: string; required: boolean };
export type ResolvedBrief = { fields: Record<"audience" | "takeaway" | "goal" | "callToAction" | "platform" | "proof", BriefField>; gaps: string[]; questions?: BriefQuestion[] };
export type SkillUse = { id: string; name: string; version: number; shortened?: boolean };
export type SkillChoice = { automatic: boolean; selected: string[] };
export type ImageSize = "square" | "portrait";
export type ImageQuality = "low" | "medium" | "high";
/** The size and quality of generated illustrations. Sent only for a run that generates at least one. */
export type ImageChoice = { imageSize: ImageSize; imageQuality: ImageQuality };
export type Direction = "field-guide" | "photo-essay" | "bold-type";
export type ShootOptions = { finish?: "directed" | "premium"; takes?: 2 | 3; pitchId?: string; productId?: string; productMode?: "place" | "match" };
export type CarouselRequestOptions = ShootOptions & { agentChannel?: Channel; direction?: Direction; slideCount: number; imageCount: number; styleId: string; brief?: CarouselBrief; skillIds?: string[]; /** An approved character to keep recognisable across the run's illustrations. */ characterId?: string } & Partial<ImageChoice>;
export type Guidance = { brandVoice: boolean; preferences: number; references: number; learnedRules: number; skillsReadable: boolean; style?: { id: string; name: string; revision: number } };

export const editableBrief: [keyof CarouselBrief, string, string][] = [
  ["audience", "Who is it for?", "For example: owners of small D2C stores"],
  ["takeaway", "The one thing they should take away", "For example: fix the checkout before redesigning the homepage"],
  ["goal", "What is the post for?", "For example: teach, show finished work, start conversations"],
  ["callToAction", "Next step for the reader", "For example: book a 30-minute call"],
];
export const briefSourceLabel: Record<BriefField["source"], string> = { request: "you set this", item: "from this item", project: "from the project settings", assumed: "assumed", missing: "not set" };

export function cleanBrief(brief: CarouselBrief): CarouselBrief | undefined {
  const entries = Object.entries(brief).filter(([, value]) => value?.trim());
  return entries.length ? Object.fromEntries(entries.map(([key, value]) => [key, value!.trim()])) : undefined;
}

/** Exactly what an estimate and the generation that follows it are asked for. Automatic skill selection sends no list. */
export function carouselRequest(options: ShootOptions & { agentChannel?: Channel; direction?: Direction; slideCount: number; imageCount: number; styleId: string; characterId?: string } & Partial<ImageChoice>, draft: CarouselBrief, skills: SkillChoice): CarouselRequestOptions {
  const brief = cleanBrief(draft);
  // A typography-only run names no image size or quality: nothing is generated, so nothing is held for it.
  const image = options.imageCount > 0 && options.imageSize && options.imageQuality ? { imageSize: options.imageSize, imageQuality: options.imageQuality } : {};
  // A character only appears in illustrations, so a run without any names none; and no choice sends no field at all.
  const character = options.imageCount > 0 && options.characterId ? { characterId: options.characterId } : {};
  const concept=options.agentChannel&&options.direction&&options.pitchId ? {pitchId:options.pitchId}:{};
  const product=options.agentChannel&&options.imageCount>0&&options.productId&&options.productMode ? {productId:options.productId,productMode:options.productMode}:{};
  const art=options.agentChannel&&options.imageCount>0&&options.finish?{finish:options.finish,...(options.takes?{takes:options.takes}:{})}:{};
  return { ...art,...concept,...product,...(options.agentChannel ? { agentChannel: options.agentChannel, ...(options.direction ? {direction: options.direction} : {}) } : {}), slideCount: options.slideCount, imageCount: options.imageCount, styleId: options.styleId, ...image, ...character, ...(brief ? { brief } : {}), ...(skills.automatic ? {} : { skillIds: [...skills.selected] }) };
}

export function estimateQuery(request: CarouselRequestOptions) {
  return new URLSearchParams({
    ...(request.finish?{finish:request.finish,...(request.takes?{takes:String(request.takes)}:{})}:{}),
    ...(request.pitchId?{pitchId:request.pitchId}:{}),
    ...(request.productId&&request.productMode?{productId:request.productId,productMode:request.productMode}:{}),
    ...(request.agentChannel ? { agentChannel: request.agentChannel, ...(request.direction ? {direction: request.direction} : {}) } : {}),
    slideCount: String(request.slideCount), imageCount: String(request.imageCount), styleId: request.styleId,
    ...(request.imageSize && request.imageQuality ? { imageSize: request.imageSize, imageQuality: request.imageQuality } : {}),
    ...(request.characterId ? { characterId: request.characterId } : {}),
    ...(request.brief ?? {}),
    // An explicit empty choice must stay distinguishable from automatic selection.
    ...(request.skillIds ? { skillIds: request.skillIds.length ? request.skillIds.join(",") : "none" } : {}),
  }).toString();
}

/** True when the estimate on screen still describes what would be generated. */
export function sameRequest(estimated: CarouselRequestOptions | undefined, current: CarouselRequestOptions) {
  const key = (r: CarouselRequestOptions) => JSON.stringify([r.agentChannel ?? null, r.direction ?? null, r.finish??null,r.takes??null,r.pitchId??null, r.productId??null,r.productMode??null, r.slideCount, r.imageCount, r.styleId, r.imageSize ?? null, r.imageQuality ?? null, r.characterId ?? null, Object.entries(r.brief ?? {}).sort(([a], [b]) => a.localeCompare(b)), r.skillIds ?? null]);
  return !!estimated && key(estimated) === key(current);
}

/** What an editable brief field shows: the requester's own text once they have typed, otherwise what was resolved. */
export function briefFieldValue(draft: CarouselBrief, key: keyof CarouselBrief, resolved?: BriefField) {
  return key in draft ? draft[key] ?? "" : resolved && resolved.source !== "missing" ? resolved.value : "";
}

export function skillSummary(skills: SkillUse[] | undefined, guidance?: Guidance) {
  if (skills?.length) return `Writing skills: ${skills.map(skill => skill.name + (skill.shortened ? " (shortened to fit the size limit)" : "")).join(", ")}.`;
  if (guidance && !guidance.skillsReadable) return "Your access does not include the skills library, so no writing skills are used.";
  return "No approved writing skills are in use, so only the style profile and brand settings guide the copy.";
}

/** The other things shaping the copy, by name and count only. Their text is never sent to the browser. */
export function guidanceSummary(guidance?: Guidance) {
  if (!guidance) return "";
  const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
  const parts = [
    ...(guidance.style ? [`the ${guidance.style.name} style`] : []),
    ...(guidance.brandVoice ? ["the brand voice in creative settings"] : []),
    ...(guidance.references ? [count(guidance.references, "brand reference", "brand references")] : []),
    ...(guidance.learnedRules ? [count(guidance.learnedRules, "learned editorial rule", "learned editorial rules")] : []),
    ...(guidance.preferences ? [count(guidance.preferences, "approved preference", "approved preferences")] : []),
  ];
  return parts.length ? `Also shaping the copy: ${parts.join(", ")}.` : "";
}
