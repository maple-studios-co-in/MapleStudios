import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./studio/load-module.mjs";

const { needsFreshEvidence, canInlineRetryDraft, dailyBatchNotice } =
  loadModule("./idea-recovery.ts", import.meta.url);

test("recognizes both legacy and updated fresh-evidence draft refusals", () => {
  assert.equal(
    needsFreshEvidence(
      "This topic needs fresh verified evidence. Generate a new topic batch and select a current topic before retrying.",
    ),
    true,
  );
  assert.equal(
    needsFreshEvidence(
      "This topic needs fresh verified evidence within the freshness window. Retrying this draft cannot refresh expired topics; dismiss it and select a current topic from Discover or generate a new batch in Settings.",
    ),
    true,
  );
  assert.equal(
    needsFreshEvidence("Generation provider returned HTTP 503."),
    false,
  );
  assert.equal(needsFreshEvidence(undefined), false);
});

test("blocks inline retry for fresh-evidence refusals while keeping retry for transient and unapplied drafts", () => {
  assert.equal(
    canInlineRetryDraft({
      state: "failed",
      error: "This topic needs fresh verified evidence within the freshness window.",
    }),
    false,
  );
  assert.equal(
    canInlineRetryDraft({
      state: "failed",
      error: "Interrupted call; budget reservation retained. No automatic retry.",
    }),
    true,
  );
  assert.equal(
    canInlineRetryDraft({
      state: "generated",
      error: "Draft is saved but task creation needs attention.",
    }),
    true,
  );
  assert.equal(canInlineRetryDraft({ state: "complete" }), false);
  assert.equal(canInlineRetryDraft(undefined), false);
});

test("describes daily batch run responses honestly when a batch already exists", () => {
  assert.match(dailyBatchNotice({ queued: true, state: "queued" }), /queued/i);
  assert.match(
    dailyBatchNotice({ queued: false, state: "failed" }),
    /stopped earlier/i,
  );
  assert.match(
    dailyBatchNotice({ queued: false, state: "running" }),
    /already in progress/i,
  );
  assert.match(
    dailyBatchNotice({ queued: false, state: "complete" }),
    /already ran/i,
  );
});
