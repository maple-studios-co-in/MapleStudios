import assert from "node:assert/strict";
import test from "node:test";
import { columns, countsFor, stageLabel } from "./applicants.ts";

const a = (id, over = {}) => ({ id, jobId: "j1", name: "Asha Rao", email: `${id}@x.test`, phone: "900", status: "new", appliedAt: `2026-12-1${id}`, ...over });
test("every stage has a column, newest first, filtered by role and words", () => {
  const list = [a("1"), a("2"), a("3", { status: "hired", name: "Dev" }), a("4", { jobId: "j2" })];
  const all = columns(list, { job: "", q: "" });
  assert.deepEqual(all.map((c) => c.id), ["new", "reviewing", "shortlisted", "interview", "hired", "rejected"]);
  assert.deepEqual(all[0].items.map((x) => x.id), ["4", "2", "1"]);
  assert.deepEqual(columns(list, { job: "j1", q: "" })[0].items.map((x) => x.id), ["2", "1"]);
  assert.equal(columns(list, { job: "", q: " DEV " }).flatMap((c) => c.items).length, 1);
});
test("counts belong to one role", () => {
  assert.deepEqual(countsFor([a("1"), a("2", { status: "hired" }), a("3", { jobId: "j2" })], "j1"), { total: 2, fresh: 1 });
  assert.equal(stageLabel("rejected"), "Not selected");
});
