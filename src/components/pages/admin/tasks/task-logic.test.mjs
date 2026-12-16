import assert from "node:assert/strict";
import test from "node:test";
import { dueBucket, dueChoices, dueLabel, filterTasks, groupTasks, isOverdue, moveTo, nextStep, noFilters, statuses } from "./task-logic.ts";

const maker = { update: true, assign: false, review: false }, reviewer = { update: false, assign: false, review: true }, lead = { update: true, assign: true, review: true };
const t = (over = {}) => ({ id: "1", projectId: "p", title: "Task", status: "ready", priority: "normal", dueDate: "", assigneeId: "a", reviewerId: "", milestoneId: "", blockedReason: "", revision: 0, comments: 0, capabilities: maker, ...over });
const today = "2026-12-16"; // a Wednesday

test("a maker can move work up to review but never accept it", () => {
  assert.equal(moveTo(t(), "in-progress"), "yes");
  assert.equal(moveTo(t({ status: "in-progress" }), "in-review"), "yes");
  assert.equal(moveTo(t({ status: "in-review" }), "done"), "no");
  assert.equal(moveTo(t(), "blocked"), "reason");
  assert.equal(moveTo(t(), "ready"), "no");
  assert.equal(moveTo(t({ status: "done" }), "in-progress"), "no");
});
test("a reviewer accepts submitted work, or returns it with a comment, and nothing else", () => {
  const sent = t({ status: "in-review", capabilities: reviewer });
  assert.equal(moveTo(sent, "done"), "yes");
  assert.equal(moveTo(sent, "in-progress"), "comment");
  assert.equal(moveTo(sent, "ready"), "no");
  assert.equal(moveTo(t({ status: "in-progress", capabilities: lead }), "done"), "no");
  assert.equal(moveTo(t({ status: "done", capabilities: lead }), "in-progress"), "yes");
});
test("content, archived and closed work cannot be moved from here", () => {
  for (const over of [{ contentItemId: "c" }, { archived: true }]) for (const s of statuses) assert.equal(moveTo(t({ capabilities: lead, ...over }), s.id), "no");
  assert.equal(moveTo(t({ capabilities: lead }), "in-progress", true), "no");
});
test("each status offers one next step, only to someone who may take it", () => {
  assert.equal(nextStep(t())?.label, "Start work");
  assert.equal(nextStep(t({ status: "in-progress" }))?.label, "Send for review");
  assert.equal(nextStep(t({ status: "in-review" })), null);
  assert.equal(nextStep(t({ status: "in-review", capabilities: reviewer }))?.label, "Approve");
  assert.equal(nextStep(t({ capabilities: reviewer })), null);
});
test("dates read the way people say them", () => {
  assert.deepEqual(["2026-12-15", today, "2026-12-17", "2026-12-19", "2026-12-28", "2027-01-04"].map((d) => dueLabel(d, today)), ["Yesterday", "Today", "Tomorrow", "Saturday", "28 Dec", "4 Jan 2027"]);
  assert.deepEqual(dueChoices(today).map((c) => c.date), ["2026-12-16", "2026-12-17", "2026-12-19", "2026-12-21"]);
  assert.deepEqual(dueChoices("2026-12-20").map((c) => c.date), ["2026-12-20", "2026-12-21"]);
  assert.equal(isOverdue(t({ dueDate: "2026-12-15" }), today), true);
  assert.equal(isOverdue(t({ dueDate: "2026-12-15", status: "done" }), today), false);
  assert.deepEqual(["2026-12-01", today, "2026-12-23", "2026-12-24", ""].map((dueDate) => dueBucket(t({ dueDate }), today)), ["overdue", "today", "week", "later", "none"]);
});
test("groups keep every column, sort by urgency and never lose a task", () => {
  const rows = [t({ id: "1", dueDate: "2026-12-20" }), t({ id: "2", dueDate: "2026-12-17" }), t({ id: "3", priority: "urgent" }), t({ id: "4", assigneeId: "gone" }), t({ id: "5", assigneeId: "" })];
  const columns = groupTasks(rows, "status", today, { people: [] });
  assert.equal(columns.length, 6);
  assert.deepEqual(columns.find((c) => c.key === "ready").tasks.map((x) => x.id), ["2", "1", "3", "4", "5"]);
  assert.deepEqual(groupTasks(rows, "assignee", today, { people: [{ id: "a", name: "Asha" }] }).map((g) => g.label), ["Asha", "Former teammate", "Unassigned"]);
});
test("filters combine, and archived work stays out unless asked for", () => {
  const rows = [t({ id: "1", title: "Sign in" }), t({ id: "2", title: "Sign out", assigneeId: "" }), t({ id: "3", title: "Sign up", archived: true })];
  assert.deepEqual(filterTasks(rows, { ...noFilters, q: "sign" }).map((x) => x.id), ["1", "2"]);
  assert.deepEqual(filterTasks(rows, { ...noFilters, people: [""] }).map((x) => x.id), ["2"]);
  assert.equal(filterTasks(rows, { ...noFilters, archived: true }).length, 3);
});
