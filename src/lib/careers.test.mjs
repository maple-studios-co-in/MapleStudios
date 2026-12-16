import assert from "node:assert/strict";
import test from "node:test";
import { applicationProblems, isRoleSlug, MAX_RESUME_BYTES, portfolioAddress } from "./careers.ts";

const good = { name: "Asha", email: "asha@example.test", phone: "+91 90000 00000", portfolioUrl: "", message: "", consent: true };
const pdf = { name: "CV.PDF", size: 1000 };

test("a complete application has no problems, with or without a portfolio", () => {
  assert.deepEqual(applicationProblems(good, pdf), {});
  assert.deepEqual(applicationProblems({ ...good, portfolioUrl: "behance.net/asha" }, pdf), {});
  assert.equal(portfolioAddress("behance.net/asha"), "https://behance.net/asha");
});
test("each missing or unusable field is named", () => {
  assert.deepEqual(Object.keys(applicationProblems({ ...good, name: " ", email: "x", phone: "12", consent: false }, null)), ["name", "email", "phone", "resume", "consent"]);
  for (const portfolioUrl of ["javascript:alert(1)", "data:text/html,x", "not a link"]) assert.ok(applicationProblems({ ...good, portfolioUrl }, pdf).portfolioUrl, portfolioUrl);
});
test("only a PDF within the limit is accepted", () => {
  assert.ok(applicationProblems(good, { name: "cv.docx", size: 10 }).resume);
  assert.ok(applicationProblems(good, { name: "cv.pdf", size: MAX_RESUME_BYTES + 1 }).resume);
  assert.ok(applicationProblems(good, { name: "cv.pdf", size: 0 }).resume);
});
test("page addresses are plain lowercase words", () => {
  assert.ok(isRoleSlug("ui-ux-designer"));
  for (const bad of ["", "UI-UX", "a/b", "-a", "a--b", "a b"]) assert.equal(isRoleSlug(bad), false, bad);
});
