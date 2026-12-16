import assert from "node:assert/strict";
import test from "node:test";
import { contentPath, isContentLink, readPlace, tasksPath, withoutContentLink } from "./task-address.ts";

const id = (n) => String(n).repeat(24), none = { q: "", people: [], priority: "", milestone: "", project: "", archived: false };
const back = (path) => readPlace(new URLSearchParams(path.split("?")[1] ?? ""));

test("a view survives the trip through the address", () => {
  const place = { view: "everyone", layout: "board", by: "priority", task: id(1), filters: { ...none, q: "cart & 50% off #1", people: [id(2), ""], priority: "high", project: id(3), archived: true } };
  assert.deepEqual(back(tasksPath(place)), place);
  assert.equal(tasksPath({ view: "mine", filters: none }), "/admin/tasks");
  assert.equal(tasksPath({ view: "mine", filters: none, task: id(1) }), `/admin/tasks?task=${id(1)}`);
});
test("an address cannot put anything unexpected on the page", () => {
  assert.deepEqual(back("/admin/tasks?view=x&layout=grid&by=owner&people=me,none,<b>&priority=now&project=..%2Fleads&task=1&archived=yes"), { view: "mine", layout: undefined, by: undefined, task: undefined, filters: { ...none, people: [""] } });
});
test("Content is told exactly where to return, and only within Tasks", () => {
  const task = { projectId: id(3), contentItemId: id(4) }, from = tasksPath({ view: "everyone", layout: "list", by: "assignee", filters: { ...none, q: "a#b&c=d" }, task: id(1) });
  const url = new URL(contentPath(task, from), "https://example.test");
  assert.equal(url.pathname, "/admin/content");
  assert.deepEqual(Object.fromEntries(url.searchParams), { view: "production", project: id(3), item: id(4), returnTo: from });
  // The rule Content applies before it follows a return path.
  assert.match(from, /^\/admin\/tasks(?:\?[^#\r\n]*)?$/);
  assert.equal(contentPath(task), `/admin/content?view=production&project=${id(3)}&item=${id(4)}`);
});
test("only the address of the same content piece is dropped", () => {
  const task = { projectId: id(3), contentItemId: id(4) }, link = `https://maplestudios.ai/admin/content?project=${id(3)}&item=${id(4)}`;
  assert.equal(isContentLink(link, task), true);
  for (const other of [link.replaceAll("4", "5"), "https://drive.example.test/file", "see /admin/content", "", "//"]) assert.equal(isContentLink(other, task), false);
  assert.equal(isContentLink(link, { projectId: id(3) }), false);
  assert.equal(withoutContentLink(`Create the carousel.\n${link}`, task), "Create the carousel.");
  assert.equal(withoutContentLink("Line one\n\nLine two", task), "Line one\n\nLine two");
});
