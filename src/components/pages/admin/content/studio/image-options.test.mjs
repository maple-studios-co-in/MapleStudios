import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { imageSizes, imageQualities, maxIllustrations, fallbackImageChoice, defaultImageChoice, illustrationChoices, clampIllustrations, withImageChoice, imageRequest, imageQuery, imageEstimateStale, imageEstimateLines, describeChoice, automaticIllustrations, illustrationsUnavailable, illustrationRoom, illustrationRoomMessage, isIllustrationRoomRefusal } = loadModule("./image-options.ts", import.meta.url);
const money = (micros) => `$${(micros / 1_000_000).toFixed(2)}`;

test("the choices on offer are the ones the estimate route accepts", () => {
  assert.deepEqual(imageSizes.map((size) => size.id), ["square", "portrait"]);
  assert.deepEqual(imageQualities.map((quality) => quality.id), ["low", "medium", "high"]);
  assert.equal(maxIllustrations, 10);
});

test("the starting choice is the project's saved default, or the server's fallback", () => {
  assert.deepEqual(defaultImageChoice({ imageSize: "portrait", imageQuality: "high", slideCount: 6 }), { imageSize: "portrait", imageQuality: "high" });
  assert.deepEqual(defaultImageChoice({ slideCount: 6 }), fallbackImageChoice);
  assert.deepEqual(defaultImageChoice({ imageSize: "panorama", imageQuality: "ultra" }), fallbackImageChoice);
  assert.deepEqual(defaultImageChoice({ imageSize: "portrait" }), { imageSize: "portrait", imageQuality: "low" });
  for (const nothing of [undefined, null, "x", 3]) assert.deepEqual(defaultImageChoice(nothing), fallbackImageChoice);
});

test("illustrations run from none to one per slide, up to ten", () => {
  assert.deepEqual(illustrationChoices(2), [0, 1, 2]);
  assert.equal(illustrationChoices(10).at(-1), 10);
  assert.equal(illustrationChoices(10).length, 11);
  assert.deepEqual(illustrationChoices(0), [0]);
  assert.equal(clampIllustrations(8, 5), 5);
  assert.equal(clampIllustrations(12, 10), 10);
  assert.equal(clampIllustrations(-1, 6), 0);
  assert.equal(clampIllustrations(3, 6), 3);
});

test("a change keeps the other half of the choice and ignores values the route would refuse", () => {
  const start = { imageSize: "square", imageQuality: "low" };
  assert.deepEqual(withImageChoice(start, { imageSize: "portrait" }), { imageSize: "portrait", imageQuality: "low" });
  assert.deepEqual(withImageChoice(start, { imageQuality: "high" }), { imageSize: "square", imageQuality: "high" });
  assert.deepEqual(withImageChoice(start, { imageSize: "huge", imageQuality: "" }), start);
});

test("a single-image request carries exactly the size and quality, and an estimate for another choice is stale", () => {
  const choice = { imageSize: "portrait", imageQuality: "medium", extra: "ignored" };
  assert.deepEqual(imageRequest(choice), { imageSize: "portrait", imageQuality: "medium" });
  assert.equal(imageQuery(choice), "imageSize=portrait&imageQuality=medium");
  assert.equal(imageEstimateStale({ imageSize: "portrait", imageQuality: "medium" }, choice), false);
  assert.equal(imageEstimateStale({ imageSize: "square", imageQuality: "medium" }, choice), true);
  assert.equal(imageEstimateStale({ imageSize: "portrait", imageQuality: "low" }, choice), true);
  assert.equal(imageEstimateStale(undefined, choice), false, "nothing estimated yet is not stale");
});

test("the estimate's image block reads as what is generated, what is held and what is sent along", () => {
  const image = { size: "portrait", quality: "high", pixels: "1024x1536", count: 2, references: 1, referencesSkipped: 1, holdMicros: 820000, totalHoldMicros: 1640000 };
  assert.deepEqual(imageEstimateLines(image, money), [
    "2 illustrations: Portrait · 1024 × 1536 · high quality.",
    "Set aside for them: $0.82 each, $1.64 in total.",
    "1 style reference image is sent with each one.",
    "1 reference image was left out because it is not available to you in this project.",
  ]);
  assert.deepEqual(imageEstimateLines({ size: "square", quality: "low", pixels: "1024x1024", count: 1, holdMicros: 300000, totalHoldMicros: 300000 }, money), ["1 illustration: Square · 1024 × 1024 · low quality.", "Set aside for it: $0.30."]);
});

test("someone who may not see costs still sees the choice, and a run without images says nothing", () => {
  assert.deepEqual(imageEstimateLines({ size: "square", quality: "medium", pixels: "1024x1024", count: 3, references: 2 }, money), ["3 illustrations: Square · 1024 × 1024 · medium quality.", "2 style reference images are sent with each one."]);
  assert.deepEqual(imageEstimateLines({ size: "square", quality: "low", count: 0 }, money), []);
  assert.deepEqual(imageEstimateLines(undefined, money), []);
  assert.equal(describeChoice("wide", "ultra"), "wide · ultra quality", "an unknown value is shown as sent");
});

test("a chosen character travels with a single-image request and makes an estimate for another choice stale", () => {
  const choice = { imageSize: "square", imageQuality: "low" }, id = "0123456789abcdef01234567";
  assert.deepEqual(imageRequest(choice, id), { ...choice, characterId: id });
  assert.deepEqual(imageRequest(choice, ""), choice, "no character, no field");
  assert.equal(imageQuery(choice, id), `imageSize=square&imageQuality=low&characterId=${id}`);
  assert.equal(imageEstimateStale({ ...choice, characterId: id }, choice, id), false);
  assert.equal(imageEstimateStale({ ...choice, characterId: id }, choice, ""), true);
  assert.equal(imageEstimateStale(choice, choice, id), true);
  assert.equal(imageEstimateStale(choice, choice, undefined), false);
});

test("the estimate says how many reference images are the character's and that they are in the hold", () => {
  const lines = imageEstimateLines({ size: "portrait", quality: "medium", pixels: "1024x1536", count: 2, references: 3, characterReferences: 2, holdMicros: 815000, totalHoldMicros: 1630000 }, money);
  assert.equal(lines[2], "3 reference images are sent with each one (2 of the character and 1 of the style), and counted in what is set aside.");
  assert.equal(imageEstimateLines({ size: "square", quality: "low", count: 1, references: 3, characterReferences: 3 }, money).at(-1), "3 reference images are sent with each one (3 of the character).");
});

test("the estimate says when a character's references pushed out some of the style's", () => {
  const lines = imageEstimateLines({ size: "square", quality: "low", pixels: "1024x1024", count: 2, references: 3, characterReferences: 3, referencesDisplaced: 2, holdMicros: 540000, totalHoldMicros: 1080000 }, money);
  assert.equal(lines.at(-1), "2 of the style's reference images are left out to make room for the character's; the style's art direction still travels as text.");
  assert.equal(imageEstimateLines({ size: "square", quality: "low", count: 1, references: 3, characterReferences: 2, referencesDisplaced: 1 }, money).at(-1), "1 of the style's reference image is left out to make room for the character's; the style's art direction still travels as text.");
  assert.equal(imageEstimateLines({ size: "square", quality: "low", count: 1, references: 2, characterReferences: 1 }, money).some((line) => line.includes("left out")), false, "nothing is said when nothing was displaced");
});

// The server's rule (carouselSlots in the backend): a protected slide keeps its place and takes no new
// illustration; where the project reuses images first, an image slide that has one keeps it.
const plain = { type: "image" }, pictured = { type: "image", assetId: "a1" }, locked = { type: "image", locked: true }, video = { type: "video", assetId: "v1" };

test("room for new illustrations follows the server's rule for the saved deck", () => {
  assert.deepEqual(illustrationRoom([], 6, false), { free: 6, protectedSlides: 0, keptImages: 0 });
  // Without reuse-first an existing image is replaced, so only protected slides take room away.
  assert.deepEqual(illustrationRoom([plain, pictured, plain, locked, plain, plain], 6, false), { free: 5, protectedSlides: 1, keptImages: 0 });
  assert.deepEqual(illustrationRoom([plain, pictured, plain, locked, plain, plain], 6, true), { free: 4, protectedSlides: 1, keptImages: 1 });
  // A video is protected whether or not it is locked, and a locked slide with an image counts once.
  assert.deepEqual(illustrationRoom([video, { ...pictured, locked: true }], 4, true), { free: 2, protectedSlides: 2, keptImages: 0 });
  // Only positions inside the requested slide count matter; new positions past the saved deck are free.
  assert.deepEqual(illustrationRoom([plain, plain, locked], 2, true), { free: 2, protectedSlides: 0, keptImages: 0 });
  assert.deepEqual(illustrationRoom([locked], 5, false), { free: 4, protectedSlides: 1, keptImages: 0 });
});

test("too many illustrations is explained with the numbers and what to do, and enough room says nothing", () => {
  const room = illustrationRoom([plain, pictured, plain, locked, plain, plain], 6, true);
  assert.equal(illustrationRoomMessage(room, 6, 4), null);
  assert.equal(illustrationRoomMessage(room, 6, 5), "Only 4 of the 6 slides can take a new illustration: 1 is protected and 1 keeps the image it has. Choose 4 or fewer, or unprotect a slide or remove a slide's image and save first.");
  assert.equal(illustrationRoomMessage(illustrationRoom([locked, locked, plain], 3, false), 3, 2), "Only 1 of the 3 slides can take a new illustration: 2 are protected. Choose 1 or fewer, or unprotect a slide and save first.");
  assert.equal(illustrationRoomMessage(illustrationRoom([pictured, pictured], 2, true), 2, 1), "None of the 2 slides can take a new illustration: 2 keep the images they have. Choose no illustrations, or remove a slide's image and save first.");
});

test("the server's refusal for too many illustrations is recognised by its own words and nothing else is", () => {
  assert.equal(isIllustrationRoomRefusal("There are not enough empty, unprotected slides for new illustrations. Reduce the image count or remove an existing image."), true);
  // The refusal for a style that opens on a collage cover is about the same control.
  assert.equal(isIllustrationRoomRefusal("This style opens on a collage cover, which is made from the other slides' pictures and takes no illustration of its own, so this deck has room for 3 new illustrations. Reduce the image count or remove an existing image."), true);
  assert.equal(isIllustrationRoomRefusal("This style opens on a collage cover, which is made from the other slides' pictures and takes no illustration of its own, so this deck has room for 1 new illustration. Reduce the image count or remove an existing image."), true);
  assert.equal(isIllustrationRoomRefusal("The deck changed. Reload before starting generation."), false);
  assert.equal(isIllustrationRoomRefusal(undefined), false);
});

test("with no number chosen, a run asks for about half the slides and never more than the deck has room for", () => {
  // A fresh deck: every slide is free.
  assert.deepEqual([2, 3, 4, 5, 6, 8, 10].map((slides) => automaticIllustrations(slides, slides)), [1, 2, 2, 3, 3, 4, 5]);
  // One free slide is left over where it can be, so a style that opens on a cover made from the others is not refused.
  for (let slides = 2; slides <= 10; slides++) for (let free = 2; free <= slides; free++) assert.ok(automaticIllustrations(slides, free) <= free - 1, `${slides}/${free}`);
  assert.equal(automaticIllustrations(5, 2), 1);
  assert.equal(automaticIllustrations(5, 1), 1);
  // No room, no slides, or nonsense: none, so nothing is asked for that would be refused.
  for (const [slides, free] of [[5, 0], [0, 5], [5, -1], [NaN, 3], [5, NaN]]) assert.equal(automaticIllustrations(slides, free), 0);
  // Whatever it returns is a count the cost screen also offers by hand.
  for (let slides = 2; slides <= 10; slides++) assert.ok(illustrationChoices(slides).includes(automaticIllustrations(slides, slides)));
});

test("the editor starts a run on the automatic count, and a slide's image needs neither an approval nor a written direction", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const hook = read("./useCarouselStudio.ts");
  assert.ok(hook.includes("const [autoImages, setAutoImages] = useState(true);"));
  // A project that saved a number starts from it; a saved nought is the automatic choice.
  assert.ok(hook.includes("setAutoImages(!(saved.defaults.imageCount > 0));"));
  // Choosing a number, or none, by hand turns the automatic count off.
  assert.ok(hook.includes('setAutoImages(value === "auto");'));
  // Someone who would be refused any illustration is not asked for one by a count nobody chose.
  assert.ok(hook.includes("autoImages ? (canUpload && uploadsEnabled ? automaticIllustrations(chosenOptions.slideCount, room.free) : 0) : chosenOptions.imageCount"));
  // Only what this visit asked for goes onto the slides by itself; whether it may is decided once, by the rule tested in generate-flow.
  assert.ok(hook.includes("if (appliesItself(request.kind, studio?.deck.slides.length ?? 1)) autoApply.current.add(job.id);"));
  assert.ok(hook.indexOf("autoApply.current.delete(arrived._id);") < hook.indexOf("applyJob(arrived, true);"));
  assert.ok(hook.includes("arrivesApplied({"));
  // An illustration is not started beside any other running request.
  assert.ok(hook.includes('(kind === "image" || job.kind === kind));'));
  const part = read("./AssistedCreation.tsx") + read("./PictureStudio.tsx");
  for (const gone of ["storyboardApproved", "approveStoryboard", "Approve the copy", "visualPrompt.trim() ||"]) assert.ok(!part.includes(gone), gone);
  assert.ok(part.includes("Leave blank to use the brief and this slide’s text"));
  const panel = read("./ContextPanel.tsx");
  assert.equal(panel.split('s.openGenerate("part", "image")').length - 1, 2);
});

test("an automatic count steps back to none only on a refusal that is about the illustrations", () => {
  for (const about of [
    "There are not enough empty, unprotected slides for new illustrations. Reduce the image count or remove an existing image.",
    "This style opens on a collage cover, which is made from the other slides' pictures and takes no illustration of its own, so this deck has room for 0 new illustrations. Reduce the image count or remove an existing image.",
    "AI pictures are not switched on here. Use your own pictures, or ask an owner to connect the image service in Settings.", "Private media recovery must be ready first.",
  ]) assert.equal(illustrationsUnavailable(about), true, about);
  for (const other of [undefined, "", "Enable content generation in Settings first.", "This could cost more than the project allows for one AI run. Choose fewer pictures or a quick draft, or ask the project’s owner to raise the limit.", "Forbidden", "Save or reload the latest deck first."]) assert.equal(illustrationsUnavailable(other), false, String(other));
});

test("the cost of one picture says where it will sit: on the slide with the text over it, or in a box when the copy is too long", () => {
  const base = { size: "square", quality: "low", pixels: "1024x1024", count: 1, references: 0, holdMicros: 300000, totalHoldMicros: 300000 };
  assert.ok(imageEstimateLines({ ...base, layout: "panel-bottom" }, money).includes("The picture fills the slide and the slide's text moves onto it."));
  const boxed = imageEstimateLines({ ...base, boxed: "copy" }, money);
  assert.ok(boxed.some((line) => /too long to sit on a picture/.test(line) && /Shorten the copy first/.test(line)));
  assert.ok(imageEstimateLines({ ...base, boxed: "layout" }, money).some((line) => /list, columns or a figure/.test(line) && /Choose a text-on-picture layout first/.test(line)));
  // A slide that already fills with its picture says neither.
  for (const line of imageEstimateLines(base, money)) assert.ok(!/fills the slide|not fill the slide/.test(line), line);
});

test("batch estimates bind mode, ordered slide IDs and uploads, and never include free text", () => {
  const choice = { imageSize: "square", imageQuality: "low" };
  const picture = { mode: "reference", slideIds: ["one", "three"], referenceIds: ["a".repeat(24)] };
  const query = new URLSearchParams(imageQuery(choice, undefined, picture));
  assert.equal(query.get("slideIds"), "one,three");
  assert.equal(query.get("pictureMode"), "reference");
  assert.equal(query.get("referenceIds"), picture.referenceIds[0]);
  const saved = imageRequest(choice, undefined, picture);
  assert.deepEqual(saved.picture, picture);
  assert.equal(imageEstimateStale(saved, choice, undefined, picture), false);
  for (const change of [{ mode: "edit" }, { referenceIds: [] }, { slideIds: ["one"] }]) {
    assert.equal(imageEstimateStale(saved, choice, undefined, { ...picture, ...change }), true);
  }
  assert.equal(imageEstimateStale(saved, choice), true);
});

test("an area estimate binds the ordered selection files to their slides", () => {
  const choice = { imageSize: "portrait", imageQuality: "medium" };
  const maskIds = ["a".repeat(24), "b".repeat(24)];
  const plan = { mode: "mask", slideIds: ["left", "right"], referenceIds: [], maskIds };
  const query = new URLSearchParams(imageQuery(choice, undefined, plan));
  assert.equal(query.get("maskIds"), maskIds.join(","));
  assert.equal(query.get("pictureMode"), "mask");
  const approved = imageRequest(choice, undefined, plan);
  assert.equal(imageEstimateStale(approved, choice, undefined, { ...plan, maskIds: [...maskIds].reverse() }), true);
});
test("the first photo is billed once and the later references are included in the total",()=>{
 const summary=imageEstimateLines({count:2,continuity:true,holdMicros:300000,totalHoldMicros:680000},m=>"$"+(m/1e6).toFixed(2));
 assert.ok(summary.some(line=>line.includes("$0.68")));
 assert.ok(summary.some(line=>line.includes("first as a visual reference")));
 assert.ok(!summary.some(line=>line.includes("each")));
});
