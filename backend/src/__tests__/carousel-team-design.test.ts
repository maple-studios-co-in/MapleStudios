import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { PNG } from "pngjs";
import { composeSlide } from "../../../shared/carousel-layout.mjs";
import { startComposition } from "../../../shared/carousel-layers.mjs";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Project } from "../modules/business/business.model.js";
import type { PolicyRequest } from "../modules/access/policy.js";
import { marketingProject, settings } from "../modules/content/automation.js";
import { accentsOf, critique, setTone } from "../modules/content/carousel-critic.js";
import { calmType } from "../modules/content/carousel-contrast.js";
import { directLayout } from "../modules/content/carousel-direction.js";
import { openingLine } from "../modules/content/carousel-review.js";
import { db, items } from "../modules/content/storage.js";
import type { Slide } from "../modules/content/studio.js";
import { applyStudioJob, processStudioJob, queueStudio, studioEstimate, studioJobs } from "../modules/content/studio-jobs.js";
import { createItem } from "../modules/content/workflow.js";

const cream = "#FFF3D3", maroon = "#3A0D0A", pink = "#E77B74";
const photo = (r: number, g: number, b: number) => {
  const p = new PNG({ width: 200, height: 300 });
  for (let i = 0; i < p.data.length; i += 4) { p.data[i] = r; p.data[i + 1] = g; p.data[i + 2] = b; p.data[i + 3] = 255; }
  return PNG.sync.write(p);
};
const dark = photo(28, 18, 14), light = photo(246, 240, 230);

describe("the script's own first line", () => {
  it.each([
    ["1.\n10:15 am. One question in mind.\nSomeone opens your home page.\n\n2.\nThey meet a slogan", "10:15 am. One question in mind."],
    ["1\n9:40 pm. Someone wants to buy.\nThey write.", "9:40 pm. Someone wants to buy."],
    ["Slide 1: Your website answers the wrong question\nSlide 2: More", "Your website answers the wrong question"],
    ["Slide 1\nHook: Nobody reads your menu\nBody: They scan it.", "Nobody reads your menu"],
    ["**“Fast to ship. Built to last.”**\nMore.", "Fast to ship. Built to last."],
    ["1. Ask before you print\n2. Check the proof", "Ask before you print"],
    ["1 See it small\n2 See it in one colour", "See it small"],
    ["3 questions to answer first\nWhat do you do?", "3 questions to answer first"],
    ["Carousel draft for Instagram: five tips\nFirst tip", ""],
    ["A customer writes late. Nobody sees it. Set up one place for every enquiry.", ""],
    ["", ""],
  ])("reads %j", (script, line) => expect(openingLine(script)).toBe(line));
});

const card = (more: object = {}): Slide => ({
  id: "a", type: "image", heading: "Someone asks: can you help?", body: "", visualPrompt: "", background: cream, textColor: maroon, accent: pink, locked: false, sourceIds: [],
  layout: "overlay-left", layers: { ...startComposition({ assetId: "x" } as never), treatment: "folio", headingWeight: 700, shade: "left" }, ...more,
}) as Slide;
describe("type over a photograph", () => {
  const ready = async () => ({ summary: "Ready.", changes: [] });
  it("is set light on a dark photograph, so no pale wash hides it, for every deck of the team", async () => {
    const { slides } = await critique([card({ assetId: "x" }), card({ id: "b", layout: "closing", body: "Ask us." })], new Map([["x", { bytes: dark, mime: "image/png" }]]), "photo-essay", ready);
    expect(slides[0]).toMatchObject({ background: maroon, textColor: cream });
    expect(slides[0]!.layers!.photo.opacity).toBeLessThan(40);
    expect(slides[1]).toMatchObject({ background: cream, textColor: maroon });
  });
  it("stays dark on a light photograph", async () => {
    const { slides } = await critique([card({ assetId: "x" }), card({ id: "b", layout: "closing", body: "Ask us." })], new Map([["x", { bytes: light, mime: "image/png" }]]), "photo-essay", ready);
    expect(slides[0]).toMatchObject({ background: cream, textColor: maroon });
  });
  it("is measured again after the critic's last change when a second look cannot be paid", async () => {
    const send = async () => ({ summary: "Swap.", changes: [{ position: 1, layout: "overlay-left", tone: "reverse", reason: "Vary the colours." }] });
    const { slides } = await critique([card({ assetId: "x" }), card({ id: "b", layout: "closing", body: "Ask us." })], new Map([["x", { bytes: dark, mime: "image/png" }]]), "photo-essay", send, undefined, async () => false);
    expect(slides[0]).toMatchObject({ background: maroon, textColor: cream });
  });
  it("keeps the slide and asks for a look when the picture cannot be read", async () => {
    const broken = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(40)]);
    const result = await critique([card({ assetId: "x" }), card({ id: "b", layout: "closing", body: "Ask us." })], new Map([["x", { bytes: broken, mime: "image/png" }]]), "photo-essay", ready);
    expect(result.slides).toHaveLength(2);
    expect(result.outstanding?.join(" ")).toMatch(/Slide 1 .*contrast/);
  });
});
describe("where the type sits on a photograph", () => {
  // Dark and even, but for a busy patch across the upper left: the subject.
  const subject = (x1: number, y1: number) => {
    const p = PNG.sync.read(dark);
    for (let y = 30; y < y1; y++) for (let x = 0; x < x1; x++) { const v = (x >> 2) + (y >> 2) & 1 ? 215 : 60, i = 4 * (y * p.width + x); p.data[i] = p.data[i + 1] = p.data[i + 2] = v; }
    return PNG.sync.write(p);
  };
  const over = (slide: Slide) => [{ role: "heading" as const, part: 0, source: slide.heading, lines: [slide.heading], x: slide.layers!.heading.x * 10.8, y: slide.layers!.heading.y * 13.5, width: 480, height: 240 }];
  const placed = (more: object = {}) => { const s = card({ assetId: "x" }); return { ...s, layers: { ...s.layers!, heading: { x: 8, y: 22, width: 46, size: 100 }, ...more } } as Slide; };
  it("moves off a busy subject to a calm part, keeping the size, width and words", () => {
    const slide = placed(), { slide: next, boxes } = calmType(slide, subject(130, 160), over(slide));
    const { heading } = next.layers!;
    expect(heading).toMatchObject({ width: 46, size: 100 });
    expect(heading.y * 13.5 > 700 || heading.x * 10.8 > 600).toBe(true);
    expect(heading.x + heading.width).toBeLessThanOrEqual(98);
    expect(boxes[0]!.y).toBeCloseTo(heading.y * 13.5);
    expect(next.heading).toBe(slide.heading);
  });
  it("stays where the designer set it when that is calm, when nowhere is calmer, and on slides with a drawing, a band or a placed product", () => {
    for (const [slide, shot] of [
      [placed({ heading: { x: 8, y: 66, width: 46, size: 100 } }), subject(130, 160)], [placed(), dark], [placed(), subject(200, 300)],
      [placed({ strokes: [[[6, 56], [20, 60]]] }), subject(130, 160)], [placed({ captionBand: true }), subject(130, 160)], [placed({ treatment: "product" }), subject(130, 160)],
    ] as const) expect(calmType(slide, shot, over(slide)).slide).toBe(slide);
    const locked = { ...placed(), locked: true };
    expect(calmType(locked, subject(130, 160), over(locked)).slide).toBe(locked);
  });
});
describe("the accent colour", () => {
  const swap = async () => ({ summary: "Accent.", changes: [{ position: 2, layout: "closing", tone: "accent", reason: "Vary." }] });
  it("fills a slide only in a bold type deck, whoever asks for it", async () => {
    const deck = () => [card({ layout: "headline" }), card({ id: "b", layout: "closing", body: "Ask us." })];
    expect((await critique(deck(), new Map(), "photo-essay", swap)).slides[1]!.background).toBe(cream);
    expect((await critique(deck(), new Map(), "field-guide", swap)).slides[1]!.background).toBe(cream);
    expect((await critique(deck(), new Map(), "bold-type", swap)).slides[1]!.background).toBe(pink);
  });
  it("is the brand's saved one when it fills a slide, and its lightened version only marks dark slides", async () => {
    const saved = "#741A14", accents = accentsOf(saved, [card({ accent: pink })]);
    const deep = card({ background: maroon, textColor: cream, accent: pink });
    expect(accents).toEqual([saved, pink]);
    expect(setTone(deep, "accent", accents)).toMatchObject({ background: saved, textColor: cream });
    const pale = setTone(deep, "reverse", accents);
    expect(pale).toMatchObject({ background: cream, textColor: maroon, accent: saved });
    expect(setTone(pale, "reverse", accents)).toMatchObject({ background: maroon, accent: pink });
    expect(setTone(card({ accent: saved }), "reverse", [saved])).toMatchObject({ background: maroon, accent: cream });
    const { slides } = await critique([pale, card({ id: "b", layout: "closing", body: "Ask us." })].map((s, i) => (i ? s : { ...s, assetId: "x" })), new Map([["x", { bytes: dark, mime: "image/png" }]]), "photo-essay", async () => ({ summary: "Ready.", changes: [] }), undefined, undefined, accents);
    expect(slides[0]).toMatchObject({ background: maroon, accent: pink });
  });
  it("is refused from the visual designer too, who may not set type on a photograph in the thin weight", async () => {
    const frame = { heading: { x: 6, y: 16, width: 80, size: 110 }, body: { x: 6, y: 70, width: 80, size: 48 }, shade: "left", align: "left", opacity: 20, leading: 104, headingWeight: 400, tone: "accent" };
    const send = async () => ({ decision: "Quiet.", slides: [{ position: 1, ...frame }, { position: 2, ...frame }] });
    const { slides } = await directLayout([card({ assetId: "x" }), card({ id: "b", layout: "closing", body: "Ask us." })], new Map([["x", { bytes: dark, mime: "image/png" }]]), "Help", send, "photo-essay");
    expect(slides.map((s) => s.background)).toEqual([cream, cream]);
    expect(slides.map((s) => s.layers!.headingWeight)).toEqual([700, 400]);
  });
});
describe("Maple's mark", () => {
  const measure = { wrap: (text: string) => [text], width: (text: string, size: number) => text.length * size * 0.5 };
  const ops = (slide: Slide, media = false) => composeSlide(slide as never, 0, 2, media, measure as never)!.ops;
  const signed = (more: object = {}) => { const s = card(); return { ...s, ...more, layers: { ...s.layers!, mark: true } } as Slide; };
  it("signs Maple's own slides, with and without a photograph and under a masthead", () => {
    for (const s of [signed(), signed({ assetId: "x" })]) {
      expect(ops(s, !!s.assetId).filter((o) => o.op === "logo")).toHaveLength(1);
      expect(JSON.stringify(ops(s, !!s.assetId))).toContain("Maple Studios");
    }
    const s = signed();
    expect(ops({ ...s, layers: { ...s.layers!, masthead: true } }).filter((o) => o.op === "logo")).toHaveLength(1);
    expect(ops({ ...s, layers: { ...s.layers!, showBrand: false } }).filter((o) => o.op === "logo")).toHaveLength(0);
  });
  it("is never drawn on a brand's slide, nor on a deck saved before", () => {
    for (const s of [signed({ brand: "Juniper" }), signed({ brand: "" }), card()]) expect(JSON.stringify(ops(s))).not.toMatch(/maple|"logo"/i);
  });
});

const actor = "100000000000000000000001", req: PolicyRequest = { admin: { id: actor, email: "owner@test.com", role: "owner", tokenVersion: 0 } };
const script = "1.\n10:15 am. One question in mind.\nSomeone opens your home page.\n\n2.\nThey meet a slogan and an award\nNone of it answers.\n\n3.\nSend us your home page\nWe'll read it as your visitor would.";
const words = "Your home page has one job at 10:15 am.\n\nSend us yours and we will read it as a visitor would.";
let itemId = "";
async function setup(text = script, caption = "") {
  const item = createItem(marketingProject, { title: "The wrong question", format: "carousel", channels: ["instagram"] }, actor);
  item.variants[0]!.script = text; item.variants[0]!.caption = caption;
  itemId = (await items().insertOne(item)).insertedId.toHexString();
}
/** A team whose answers pass, with the last word on the first slide's heading, the caption and what the reviewer says about a row. */
function team(more: { heading?: string; captions?: (string | undefined)[]; review?: (id: string, text: string) => string | undefined; skipCaption?: boolean; tone?: string } = {}) {
  let ids: string[] = [], writes = 0;
  return vi.fn(async (_provider: unknown, prompt: string) => {
    const role = prompt.split(".")[0]!, data = JSON.parse(prompt.split("INPUT_DATA\n")[1]!);
    let output: unknown;
    if (role === "Fact checker") output = { approved: [], decision: "No figures." };
    else if (role === "Editorial director") output = { concepts: ["A visitor asks", "The slogan wall", "Who is it for"], selected: 1, angle: "One visitor.", closing: "Send a page.", decision: "Stay with one visitor." };
    else if (role === "Copywriter") {
      ids = data.sequence.map((s: { id: string }) => s.id);
      const caption = (more.captions ?? [words])[Math.min(writes++, (more.captions ?? [words]).length - 1)];
      output = { takeaway: "Answer first", decision: "In order.", ...(caption === undefined ? {} : { caption }), slides: ids.map((id, i) => ({ id, heading: [more.heading ?? "A visitor asks: can you help?", "They meet a slogan", "An honest read"][i], body: i === 2 ? "Send us your home page." : i ? "None of it answers." : "", facts: [] })) };
    } else if (role === "Evidence review") output = { onBrief: true, direction: "Follows the script.", checks: data.slides.filter((s: { id: string }) => !(more.skipCaption && s.id === "post-caption")).map((s: { id: string; text: string }) => { const bad = more.review?.(s.id, s.text); return { id: s.id, status: bad ? "unsupported" : "no-claim", reason: bad ?? "No claim." }; }) };
    else if (role === "Art director") output = { scene: "A desk by a window.", decision: "Morning light.", pictures: [] };
    else if (role === "Designer") output = { decision: "Large type.", slides: ids.map((id, i) => ({ id, layout: i === 2 ? "closing" : "headline", tone: i === 1 ? more.tone ?? "accent" : "base", design: { heading: { x: 6, y: 18, width: 86, size: 106 }, body: { x: 6, y: 60, width: 85, size: 45 }, align: "left", shade: "none", strokes: [] } })) };
    else output = { summary: "Ready.", changes: [] };
    return { output, model: "test", usage: { input_tokens: 1, output_tokens: 1 }, costMicros: 100 };
  });
}
async function run(generate: ReturnType<typeof team>, direction = "photo-essay") {
  const options = { styleId: "maple-editorial", slideCount: 3, imageCount: 0, direction, agentChannel: "instagram" } as never;
  const e = await studioEstimate(req, marketingProject, itemId, "carousel", undefined, options);
  const job = await queueStudio(req, marketingProject, itemId, { revision: e.revision, eventId: crypto.randomUUID(), kind: "carousel", options, contextToken: e.contextToken });
  await processStudioJob(job._id, { generate: generate as never, generateImage: vi.fn() as never });
  return (await studioJobs().findOne({ _id: job._id }))!;
}
const asked = (t: ReturnType<typeof team>, role: string) => t.mock.calls.filter(([, p]) => p.startsWith(role)).map(([, p]) => p);
describe("a run of the creative team", () => {
  beforeEach(async () => {
    for (const c of await mongoose.connection.db!.collections()) await c.deleteMany({});
    vi.stubEnv("ANTHROPIC_API_KEY", "unit-test");
    await AdminUser.create({ _id: actor, name: "Owner", email: "owner@test.com", role: "owner", passwordHash: "unused" });
    await Project.create({ _id: marketingProject, title: "Marketing", kind: "internal", status: "draft" });
    await settings().insertOne({ _id: marketingProject, revision: 1, enabled: true, provider: "anthropic", time: "09:00", count: 1, monthlyUsd: 50, managerId: actor, brief: "Brief", generation: { perRunUsd: 5, dailyUsd: 50, scriptModel: "claude-opus-5-5", maxOutputTokens: 10000 } } as never);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("opens on the script's first line whatever the writer returns, in a bold weight, signed, in the brand's two main colours", async () => {
    await setup();
    const t = team(), job = await run(t);
    expect(job.state, job.error).toBe("generated");
    expect(job.result![0]).toMatchObject({ heading: "10:15 am. One question in mind." });
    for (const slide of job.result!) expect(slide.layers).toMatchObject({ headingWeight: 700, mark: true });
    const { background, textColor, accent } = job.result![0]!;
    expect(job.result!.map((s) => s.background)).toEqual([background, textColor, background]);
    expect(accent).not.toBe(background);
    expect(asked(t, "Copywriter")).toHaveLength(1);
    expect(asked(t, "Evidence review")[0]).toContain("is kept");
  });
  it("lets the writer open the deck when no source supports what the script's line says", async () => {
    await setup();
    const t = team({ review: (_id, text) => (text.startsWith("10:15 am") ? "Nobody can show this." : undefined) }), job = await run(t);
    expect(job.state, job.error).toBe("generated");
    expect(job.result![0]!.heading).toBe("A visitor asks: can you help?");
    expect(asked(t, "Copywriter")[1]).toContain("Do not use the line in opening");
    expect(job.quality!.warnings!.join(" ")).toMatch(/first line was replaced/);
  });
  it("does not hold a line that makes a claim of its own or breaks a rule", async () => {
    for (const line of ["73% of visitors leave", "Guaranteed enquiries in a week"]) {
      await setup(script.replace("10:15 am. One question in mind.", line));
      const t = team(), job = await run(t);
      expect(job.state, job.error).toBe("generated");
      expect(job.result![0]!.heading).toBe("A visitor asks: can you help?");
      expect(asked(t, "Copywriter")[0]).not.toContain("word for word");
    }
  });
  it("writes the caption with the slides and fills the empty one when the result is used", async () => {
    await setup();
    const job = await run(team());
    expect(job.caption).toBe(words);
    await applyStudioJob(req, marketingProject, itemId, job._id, { revision: job.revision });
    expect((await items().findOne({ _id: new mongoose.mongo.ObjectId(itemId) }))!.variants[0]!.caption).toBe(words);
  });
  it("asks for no caption when the post has one", async () => {
    await setup(script, "Mine.");
    const t = team(), job = await run(t);
    expect(job.state, job.error).toBe("generated");
    expect(job.caption).toBeUndefined();
    expect(asked(t, "Copywriter")[0]).not.toContain("Also return caption");
    expect(asked(t, "Evidence review")[0]!.split("INPUT_DATA\n")[1]).not.toContain("post-caption");
  });
  it("keeps the slides and leaves out a caption that is missing, unread, refused or claims a number, with the reason", async () => {
    for (const [more, reason] of [
      [{ captions: [undefined] }, /none was returned/], [{ skipCaption: true }, /not checked/], [{ review: (id: string) => (id === "post-caption" ? "It promises a reply." : undefined) }, /promises a reply/],
      [{ captions: ["We lifted enquiries by 40% for you."] }, /number no fact gives/], [{ captions: ["Read more, link in bio."] }, /destination/],
    ] as const) {
      await setup();
      const t = team(more as never), job = await run(t);
      expect(job.state, job.error).toBe("generated");
      expect(job.caption).toBeUndefined();
      expect(job.quality!.warnings!.join(" ")).toMatch(reason);
      expect(asked(t, "Copywriter")).toHaveLength(1);
    }
  });
  it("tells the writer what was wrong with the caption when the slides go back anyway, and takes the new one", async () => {
    await setup();
    let flagged = false;
    const t = team({ captions: ["Most pages lose people.", words], review: (id, text) => (id === "post-caption" ? (text.startsWith("Most") ? "No source for most pages." : undefined) : text.startsWith("They meet") && !flagged ? ((flagged = true), "Nobody can show this.") : undefined) }), job = await run(t);
    expect(job.state, job.error).toBe("generated");
    expect(asked(t, "Copywriter")[1]).toContain("No source for most pages.");
    expect(job.caption).toBe(words);
    expect(job.quality!.warnings!.join(" ")).not.toMatch(/caption/i);
  });
  it("does not lose a paid run over a reviewer's long remark", async () => {
    await setup();
    const job = await run(team({ review: (id) => (id === "post-caption" ? "It claims too much. ".repeat(30) : undefined) }));
    expect(job.state, job.error).toBe("generated");
    expect(job.quality!.warnings!.join(" ")).toMatch(/claims too much/);
  });
  it("still alternates the brand's colours in a bold type deck", async () => {
    await setup();
    const job = await run(team(), "bold-type");
    expect(job.state, job.error).toBe("generated");
    expect([job.result![0]!.background, job.result![0]!.textColor]).not.toContain(job.result![1]!.background);
  });
});
