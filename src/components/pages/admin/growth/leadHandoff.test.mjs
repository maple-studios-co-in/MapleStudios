import assert from "node:assert/strict";
import test from "node:test";
import { prepareLeadHandoffInput, toNextActionInput } from "./leadHandoff.ts";

test("clearing a saved follow-up sends explicit null across the JSON request boundary", () => {
  const patch = JSON.parse(JSON.stringify({ nextAction: toNextActionInput("", "", true) }));
  assert.deepEqual(patch, { nextAction: null });
});

test("creating a lead without a follow-up omits the optional field", () => {
  const body = JSON.parse(JSON.stringify({ nextAction: toNextActionInput("", "", false) }));
  assert.deepEqual(body, {});
});

test("saving a scheduled follow-up retains its instant and trims the next step", () => {
  assert.deepEqual(toNextActionInput("2026-12-03T04:30:00.000Z", "  Review the website before calling  ", true), {
    at: "2026-12-03T04:30:00.000Z",
    note: "Review the website before calling",
  });
});

const toWire = (value) => JSON.parse(JSON.stringify(value));

test("an update-only salesperson can edit research on an assigned unsubscribed lead without privileged fields", () => {
  const input = {
    owner: "Salesperson",
    stage: "unsubscribed",
    custom: { service_fit: "Observed outdated service page; redesign fit is inferred." },
    nextAction: { at: "2026-12-03T04:30:00.000Z", note: "Review research" },
  };
  const body = toWire(prepareLeadHandoffInput(input, { owner: "Salesperson", stage: "unsubscribed" }, {
    canAssign: false, canConsent: false,
  }));
  assert.deepEqual(body, { custom: input.custom, nextAction: input.nextAction });
  assert.equal(input.owner, "Salesperson", "preparing a request must not mutate form state");
});

test("unchanged owner and stage are omitted even for an authorized owner account", () => {
  assert.deepEqual(toWire(prepareLeadHandoffInput({ owner: "Salesperson", stage: "unsubscribed", city: "Delhi" },
    { owner: "Salesperson", stage: "unsubscribed" }, { canAssign: true, canConsent: true })), { city: "Delhi" });
});

test("blank unchanged ownership does not require assignment permission", () => {
  assert.deepEqual(toWire(prepareLeadHandoffInput({ owner: "", stage: "new", company: "Company" },
    { stage: "new" }, { canAssign: false, canConsent: false })), { company: "Company" });
});

test("ordinary sales stage updates remain available without consent or assignment permissions", () => {
  assert.deepEqual(toWire(prepareLeadHandoffInput({ owner: "Someone else", stage: "contacted" },
    { owner: "Salesperson", stage: "new" }, { canAssign: false, canConsent: false })), { stage: "contacted" });
});

test("unauthorized unsubscribe changes are omitted while authorized assignment and consent changes remain explicit", () => {
  const input = { owner: "", stage: "unsubscribed" };
  const previous = { owner: "Salesperson", stage: "contacted" };
  assert.deepEqual(prepareLeadHandoffInput(input, previous, { canAssign: false, canConsent: false }), {});
  assert.deepEqual(prepareLeadHandoffInput(input, previous, { canAssign: true, canConsent: true }), input);
  assert.deepEqual(prepareLeadHandoffInput({ stage: "new" }, { stage: "unsubscribed" }, { canAssign: false, canConsent: false }), {});
});

test("account assignment is omitted for update-only salespeople and unchanged assignments", () => {
  const previous = { ownerId: "account-a", stage: "new" };
  assert.deepEqual(prepareLeadHandoffInput({ ownerId: "account-b", company: "Changed" }, previous, { canAssign: false, canConsent: false }), { company: "Changed" });
  assert.deepEqual(prepareLeadHandoffInput({ ownerId: "account-a", company: "Changed" }, previous, { canAssign: true, canConsent: false }), { company: "Changed" });
  assert.deepEqual(prepareLeadHandoffInput({ ownerId: null }, previous, { canAssign: true, canConsent: false }), { ownerId: null });
});
