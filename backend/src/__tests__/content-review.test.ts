import { describe, it, expect } from "vitest";
import {
  createItem,
  editVariant,
  review,
  editShared,
  submissionIssues,
  type Item,
} from "../modules/content/workflow.js";
describe("editorial review", () => {
  it("preserves the reviewed script when a new draft invalidates approval", () => {
    const item = createItem("p", { title: "Reel", channels: ["instagram", "linkedin"] }, "editor");
    const variant = item.variants[0]!;
    editVariant(variant, { script: "Hook\nScene one\nCall to action", caption: "Public caption" });
    review(item, variant, "submit", "editor", false, {});
    expect(variant.snapshot?.script).toBe("Hook\nScene one\nCall to action");
    review(item, variant, "approve", "reviewer", false, {});
    review(item, variant, "publish", "reviewer", false, { publishedUrl: "https://example.org/reel" });
    editVariant(variant, { script: "A revised scene" });
    expect(variant.status).toBe("in_production");
    expect(variant.approvedBy).toBeNull();
    expect(variant.snapshot).toBeNull();
    expect(variant.publications[0]?.snapshot.script).toBe("Hook\nScene one\nCall to action");
    expect(item.variants[1]?.script).toBe("");
  });

  it("submits older saved variants without a script as an empty script", () => {
    const item = createItem("p", { title: "Existing post", channels: ["instagram"] }, "editor");
    const variant = item.variants[0]!;
    Reflect.deleteProperty(variant, "script");
    review(item, variant, "submit", "editor", false, {});
    expect(variant.snapshot?.script).toBe("");
  });
  it("binds approval to a submission and requires an explicit owner self-review reason", () => {
    const item = createItem(
      "p",
      { title: "Launch", channels: ["instagram", "x"] },
      "a",
    );
    const variant = item.variants[0]!;
    review(item, variant, "submit", "a", false, {});
    expect(() =>
      review(item, variant, "approve", "a", false, { reason: "required" }),
    ).toThrow();
    expect(() => review(item, variant, "approve", "a", true, {})).toThrow();
    review(item, variant, "approve", "a", true, {
      reason: "Sole editor on duty",
    });
    review(item, variant, "publish", "a", true, {
      publishedUrl: "https://example.org/post",
    });
    const history = JSON.stringify(variant.publications);
    editShared(item, { brief: "Revised brief" });
    expect(variant.status).toBe("published");
    editVariant(variant, { caption: "New working copy" });
    expect(variant.status).toBe("in_production");
    expect(JSON.stringify(variant.publications)).toBe(history);
  });
  it("invalidates only changed channels until a shared edit", () => {
    const item = createItem(
      "p",
      { title: "Release", channels: ["linkedin", "x"] },
      "a",
    );
    for (const v of item.variants) {
      review(item, v, "submit", "a", false, {});
      review(item, v, "approve", "b", false, {});
    }
    editVariant(item.variants[0]!, { caption: "New" });
    expect(item.variants[1]!.status).toBe("approved");
    editShared(item, { audience: "Other" });
    expect(item.variants.every((v) => v.approvedBy === null)).toBe(true);
  });
});

describe("carousel submission compatibility", () => {
  const draft = (channel: "instagram" | "linkedin", mimes: string[]) => {
    const item: Item = createItem("p", { title: "Deck", format: "carousel", channels: [channel] }, "maker");
    item.productionTaskId = "task";
    const variant = item.variants[0]!;
    variant.script = "Approved storyboard";
    variant.assets = mimes.map((mime, i) => ({ id: String(i), mime, size: 100, sha256: `hash-${i}` }));
    return { item, variant };
  };

  it("submits an ordered JPEG and MP4 Instagram carousel without losing the video", () => {
    const { item, variant } = draft("instagram", ["image/jpeg", "video/mp4"]);
    expect(submissionIssues(item, variant)).toEqual([]);
    review(item, variant, "submit", "maker", false, {});
    expect(variant.status).toBe("in_review");
    expect(variant.snapshot?.assets.map(a => a.mime)).toEqual(["image/jpeg", "video/mp4"]);
  });

  it.each(["image/png", "image/webp", "image/gif", "video/quicktime", "application/pdf"])("rejects unsupported Instagram carousel media %s", mime => {
    const { item, variant } = draft("instagram", ["image/jpeg", mime]);
    expect(() => review(item, variant, "submit", "maker", false, {})).toThrow(/carousel/i);
    expect(variant.snapshot).toBeNull();
  });

  it.each([0, 1, 11])("rejects a carousel with %i clips", count => {
    const { item, variant } = draft("instagram", Array<string>(count).fill("video/mp4"));
    expect(() => review(item, variant, "submit", "maker", false, {})).toThrow(/carousel/i);
  });

  it("accepts ten Instagram slots but does not extend mixed media to LinkedIn", () => {
    const instagram = draft("instagram", Array<string>(10).fill("video/mp4"));
    expect(submissionIssues(instagram.item, instagram.variant)).toEqual([]);
    const linkedin = draft("linkedin", ["image/jpeg", "video/mp4"]);
    expect(submissionIssues(linkedin.item, linkedin.variant).join(" ")).toMatch(/carousel/i);
    const stills = draft("linkedin", ["image/png", "image/jpeg"]);
    expect(submissionIssues(stills.item, stills.variant)).toEqual([]);
    const tooMany = draft("linkedin", Array<string>(11).fill("image/jpeg"));
    expect(submissionIssues(tooMany.item, tooMany.variant).join(" ")).toMatch(/carousel/i);
  });
});

it('requires final media matching the format for assigned production work',()=>{
 const item=createItem('a'.repeat(24),{title:'Reel',format:'reel',channels:['instagram']},'owner') as ReturnType<typeof createItem> & {productionTaskId:string};item.productionTaskId='b'.repeat(24);
 const v=item.variants[0]!;v.script='Narration';
 expect(()=>review(item,v,'submit','maker',false,{})).toThrow();
 v.assets=[{id:'c'.repeat(24),mime:'video/mp4',size:123,sha256:'hash'}];
 review(item,v,'submit','maker',false,{});expect(v.status).toBe('in_review');
});
