import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { createQueue, isAbort } = loadModule("./render-queue.ts", import.meta.url);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
/** A job that records when it starts and finishes when told to. */
function job(log, name) {
  const gate = deferred();
  return { name, gate, work: () => { log.push(name); return gate.promise; } };
}

test("no more than the allowed number of jobs run at once, and the rest start as slots free up", async () => {
  const queue = createQueue({ concurrency: 2 });
  const log = [], jobs = ["a", "b", "c", "d"].map((name) => job(log, name));
  const results = jobs.map((entry) => queue.run(entry.work));
  assert.deepEqual(log, ["a", "b"]);
  assert.equal(queue.active, 2);
  assert.equal(queue.size, 2);
  jobs[0].gate.resolve("A");
  await tick();
  assert.deepEqual(log, ["a", "b", "c"]);
  jobs[1].gate.resolve("B"); jobs[2].gate.resolve("C"); jobs[3].gate.resolve("D");
  assert.deepEqual(await Promise.all(results), ["A", "B", "C", "D"]);
  assert.equal(queue.active, 0);
});

test("waiting jobs start by priority, oldest first within a priority", async () => {
  const queue = createQueue({ concurrency: 1 });
  const log = [], first = job(log, "first");
  queue.run(first.work);
  const waiting = [["thumb-1", 0], ["rail-1", 2], ["thumb-2", 0], ["picker", 1], ["rail-2", 2]].map(([name, priority]) => { const entry = job(log, name); entry.gate.resolve(); queue.run(entry.work, { priority }); return entry; });
  first.gate.resolve();
  for (let n = 0; n < 12; n++) await tick();
  assert.deepEqual(log, ["first", "rail-1", "rail-2", "picker", "thumb-1", "thumb-2"]);
  assert.equal(waiting.length, 5);
});

test("the selected slide's render has a slot of its own and is never stuck behind stalled thumbnails", async () => {
  const queue = createQueue({ concurrency: 2, express: 1, expressPriority: 3 });
  const log = [], stalled = [job(log, "stalled-1"), job(log, "stalled-2")];
  stalled.forEach((entry) => queue.run(entry.work));
  const ordinary = job(log, "rail"), selected = job(log, "selected"), second = job(log, "selected-2");
  queue.run(ordinary.work, { priority: 2 });
  const main = queue.run(selected.work, { priority: 3 });
  queue.run(second.work, { priority: 3 });
  assert.deepEqual(log, ["stalled-1", "stalled-2", "selected"], "the selected slide starts although both ordinary slots are held");
  selected.gate.resolve("drawn");
  assert.equal(await main, "drawn");
  await tick();
  assert.deepEqual(log, ["stalled-1", "stalled-2", "selected", "selected-2"], "the express slot is reused; the rail still waits");
  stalled[0].gate.resolve();
  await tick();
  assert.equal(log.at(-1), "rail");
});

test("a job that never settles gives its slot back after the timeout", async () => {
  const queue = createQueue({ concurrency: 1, timeout: 20, timeoutMessage: "Too slow." });
  const log = [], hung = job(log, "hung"), next = job(log, "next");
  const first = queue.run(hung.work);
  const second = queue.run(next.work);
  next.gate.resolve("ok");
  await assert.rejects(first, /Too slow\./);
  assert.equal(await second, "ok");
  hung.gate.resolve("late");
  await tick();
  assert.equal(queue.active, 0, "a late result does not free a second slot");
});

test("an aborted job is dropped before it starts, or frees its slot if it had started", async () => {
  const queue = createQueue({ concurrency: 1 });
  const log = [], running = job(log, "running"), dropped = job(log, "dropped"), next = job(log, "next");
  const a = new AbortController(), b = new AbortController();
  const first = queue.run(running.work, { signal: a.signal });
  const second = queue.run(dropped.work, { signal: b.signal });
  const third = queue.run(next.work);
  b.abort();
  await assert.rejects(second, (error) => isAbort(error));
  a.abort();
  await assert.rejects(first, (error) => isAbort(error));
  next.gate.resolve("ran");
  assert.equal(await third, "ran");
  assert.deepEqual(log, ["running", "next"], "the dropped job never ran");
  const already = new AbortController(); already.abort();
  await assert.rejects(queue.run(() => Promise.resolve(1), { signal: already.signal }), (error) => isAbort(error));
});

test("clearing drops what is waiting and leaves running jobs alone; a failing job does not jam the queue", async () => {
  const queue = createQueue({ concurrency: 1 });
  const log = [], running = job(log, "running"), waiting = job(log, "waiting");
  const first = queue.run(running.work), second = queue.run(waiting.work);
  queue.clearWaiting();
  await assert.rejects(second, (error) => isAbort(error));
  running.gate.reject(new Error("render failed"));
  await assert.rejects(first, /render failed/);
  assert.equal(await queue.run(() => Promise.resolve("after")), "after");
  await assert.rejects(queue.run(() => { throw new Error("threw"); }), /threw/);
  assert.equal(queue.active, 0);
});
