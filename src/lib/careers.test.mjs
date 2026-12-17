import assert from "node:assert/strict";
import test from "node:test";
import { answerProblems, applicationProblems, isRoleSlug, MAX_QUESTIONS, MAX_RESUME_BYTES, questionsFault, tidyAnswer, webLink } from "./careers.ts";

const good = { name: "Asha", email: "asha@example.test", phone: "+91 90000 00000", portfolioUrl: "", message: "", consent: true };
const pdf = { name: "CV.PDF", size: 1000 };

test("a complete application has no problems, with or without a portfolio", () => {
  assert.deepEqual(applicationProblems(good, pdf), {});
  assert.deepEqual(applicationProblems({ ...good, portfolioUrl: "behance.net/asha" }, pdf), {});
  assert.equal(webLink("behance.net/asha"), "https://behance.net/asha");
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

const asks = [
  { id: "based", label: "Where are you based?", kind: "short", required: true },
  { id: "linkedin", label: "LinkedIn profile", kind: "link" },
  { id: "office", label: "Can you come to the office?", kind: "choice", options: ["Yes", "No"], required: true, group: "Availability" },
  { id: "start", label: "Earliest start date", kind: "date", required: true, group: "Availability" },
  { id: "why", label: "Why this role?", kind: "long" },
];
test("a role's own questions are answered, or the person is told which is not", () => {
  const full = { based: " Delhi ", linkedin: "linkedin.com/in/asha", office: "Yes", start: "2027-01-04" };
  assert.deepEqual(answerProblems(asks, full), {});
  assert.equal(tidyAnswer(asks[0], full.based), "Delhi");
  assert.equal(tidyAnswer(asks[1], full.linkedin), "https://linkedin.com/in/asha");
  assert.deepEqual(Object.keys(answerProblems(asks, {})), ["based", "office", "start"]);
  for (const bad of [{ office: "Maybe" }, { start: "2027-02-31" }, { start: "soon" }, { linkedin: "javascript:alert(1)" }, { based: "x".repeat(301) }, { why: "x".repeat(2001) }]) assert.deepEqual(Object.keys(answerProblems(asks, { ...full, ...bad })), Object.keys(bad));
});
test("questions that could not be asked are refused when a role is saved", () => {
  assert.equal(questionsFault(undefined), null);
  assert.equal(questionsFault([]), null);
  assert.equal(questionsFault(asks), null);
  const q = asks[0];
  for (const bad of ["text", [null], [{ ...q, id: "A b" }], [q, q], [{ ...q, label: " " }], [{ ...q, kind: "file" }], [{ ...q, kind: "choice" }], [{ ...q, kind: "choice", options: ["Yes", "Yes"] }], [{ ...q, group: "x".repeat(61) }], Array.from({ length: MAX_QUESTIONS + 1 }, (_, i) => ({ ...q, id: `q${i}` }))]) assert.ok(questionsFault(bad), JSON.stringify(bad).slice(0, 80));
});
