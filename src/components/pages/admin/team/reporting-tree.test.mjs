import assert from "node:assert/strict";
import test from "node:test";
import { belowOf, reportingTree } from "./reporting-tree.ts";

const e = (id, managerId = "", left = false) => ({ id, name: id, managerId, left });
const shape = (nodes) => nodes.map((n) => (n.reports.length ? { [n.person.id]: shape(n.reports) } : n.person.id));

test("nests people under their managers and lists the rest apart", () => {
  const { trees, alone } = reportingTree([e("c", "b"), e("b", "a"), e("a"), e("d", "a"), e("z")]);
  assert.deepEqual(shape(trees), [{ a: [{ b: ["c"] }, "d"] }]);
  assert.deepEqual(alone.map((p) => p.id), ["z"]);
});
test("someone who has left stays only while people still report to them", () => {
  assert.deepEqual(shape(reportingTree([e("a"), e("gone", "a", true), e("b", "gone")]).trees), [{ a: [{ gone: ["b"] }] }]);
  const { trees, alone } = reportingTree([e("a"), e("b", "a"), e("gone", "a", true), e("x", "", true)]);
  assert.deepEqual(shape(trees), [{ a: ["b"] }]);
  assert.deepEqual(alone, []);
});
test("an unknown manager or a circle never loses or repeats anyone", () => {
  assert.deepEqual(reportingTree([e("a", "missing")]).alone.map((p) => p.id), ["a"]);
  assert.deepEqual(shape(reportingTree([e("a", "b"), e("b", "a")]).trees), [{ a: ["b"] }]);
});
test("nobody below a person can become their manager", () => {
  assert.deepEqual([...belowOf("a", [e("a"), e("b", "a"), e("c", "b"), e("d")])].sort(), ["b", "c"]);
});
