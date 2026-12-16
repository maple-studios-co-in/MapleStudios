import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

// activity.ts imports its neighbour without an extension, as the app does, so it is joined to it here.
const read = async (f) => ts.transpileModule(await readFile(new URL(f, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { ago, conversation } = await import("data:text/javascript," + encodeURIComponent((await read("./task-logic.ts")) + (await read("./activity.ts")).replace(/^import .*$/m, "")));

const e = (minute, over) => ({ at: new Date(Date.UTC(2026, 11, 16, 10, minute)).toISOString(), actor: "a@x", actorId: "a", actorName: "Asha", action: "updated", ...over });
test("reads oldest first, in plain words, with comments kept whole", () => {
  const lines = conversation([e(30, { action: "changes-requested", changed: ["status"], status: "in-progress", comment: "Add a test" }), e(20, { changed: ["status"], status: "in-review" }), e(5, { action: "commented", comment: "Hi" }), e(0, { action: "created" })]);
  assert.deepEqual(lines.map((l) => [l.text, l.comment]), [["created this task", undefined], [undefined, "Hi"], ["moved this to In review", undefined], ["sent this back for changes", "Add a test"]]);
});
test("joins one person's quick edits, not another's and not after a pause", () => {
  const lines = conversation([e(50, { changed: ["title"] }), e(12, { changed: ["title"], actorId: "b" }), e(11, { changed: ["priority"] }), e(10, { changed: ["dueDate"] })]);
  assert.deepEqual(lines.map((l) => l.text), ["changed the due date and priority", "changed the title", "changed the title"]);
});
test("says how long ago", () => {
  const now = Date.parse(e(59).at);
  assert.deepEqual([ago(e(59).at, now), ago(e(29).at, now), ago("2026-12-16T07:59:00Z", now), ago("2026-12-01T07:59:00Z", now)], ["just now", "30 min ago", "3 h ago", "1 Dec"]);
});
