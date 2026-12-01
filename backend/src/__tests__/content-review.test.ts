import { describe, it, expect } from "vitest";
import {
  createItem,
  editVariant,
  review,
  editShared,
} from "../modules/content/workflow.js";
describe("editorial review", () => {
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
