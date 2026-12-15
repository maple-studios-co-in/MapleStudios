import { createApp } from "../app.js";
import mongoose from "mongoose";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { AdminUser } from "../modules/auth/admin.model.js";
import { signAccessToken } from "../middleware/auth.js";
import consent from "../modules/waitlist/consent.json" with { type: "json" };

const app = createApp();
const url = "/api/v1/waitlist";
const submit = (ip: number, body: object | string) => request(app).post(url)
  .set("X-Forwarded-For", "192.0.2." + ip).type("json").send(body);
const entries = () => mongoose.connection.collection("maple_waitlist");
const email = "sample@example.test";

it("keeps the first date, exact visible consent and answer on a repeat", async () => {
  const first = await submit(1, { email: " Sample@EXAMPLE.test ", makes: " Posters " }).expect(202);
  const saved = await entries().findOne({});
  expect(saved).toMatchObject({ email, makes: "Posters", joinedAt: expect.any(Date), consent: consent.wording });
  const repeat = await submit(1, { email, makes: "Overwrite" }).expect(202);
  expect(repeat.body).toEqual(first.body);
  expect(repeat.body).toEqual({ ok: true });
  expect(await entries().find().toArray()).toEqual([saved]);
});

it("deduplicates concurrent submissions without requiring a secondary index", async () => {
  await Promise.all([email, email.toUpperCase(), email].map(value => submit(2, { email: value }).expect(202)));
  expect(await entries().countDocuments()).toBe(1);
});

it("accepts a trap silently and never stores it", async () => {
  const result = await submit(3, { email, website: "example.test" }).expect(202);
  expect(result.body).toEqual({ ok: true });
  expect(await entries().countDocuments()).toBe(0);
});

it("rejects invalid, oversized and non-JSON input without echoing personal data", async () => {
  for (const body of [{}, { email: "no-domain" }, { email, makes: "a".repeat(161) }, { email, consent: "changed" }]) {
    const result = await submit(4, body).expect(400);
    expect(result.text).not.toContain(email);
  }
  await submit(4, JSON.stringify({ email }) + " ".repeat(2048)).expect(413);
  await request(app).post(url).type("form").send({ email }).expect(415);
  expect(await entries().countDocuments()).toBe(0);
});

it("limits attempts per IP, including invalid requests", async () => {
  for (let n = 0; n < 5; n++) await submit(5, {}).expect(400);
  await submit(5, { email }).expect(429);
  await submit(6, { email }).expect(202);
});

it("handles database errors without handing a submitted record to the error logger", async () => {
  const failed = vi.spyOn(entries(), "updateOne").mockRejectedValueOnce(new Error(email));
  try {
    const response = await submit(7, { email }).expect(503);
    expect(response.text).not.toContain(email);
    expect(failed).toHaveBeenCalledOnce();
  } finally {
    failed.mockRestore();
  }
});

it("requires a current, active owner account to read signups", async () => {
  await submit(8, { email }).expect(202);
  await request(app).get(url).expect(401);
  const account = await AdminUser.create({ role: "owner", email: "owner@example.test", name: "Owner", passwordHash: "unused" });
  const token = signAccessToken({ sub: account.id, email: account.email, role: "owner", ver: 0 });
  const read = () => request(app).get(url).auth(token, { type: "bearer" });
  const response = await read().expect(200);
  expect(response.headers["cache-control"]).toContain("no-store");
  expect(response.body.signups).toEqual([{ email, joinedAt: expect.any(String), consent: consent.wording }]);
  await AdminUser.updateOne({ _id: account.id }, { setupPending: true });
  await read().expect(403);
  await AdminUser.updateOne({ _id: account.id }, { setupPending: false, role: "admin" });
  await read().expect(403);
  await AdminUser.updateOne({ _id: account.id }, { role: "owner", tokenVersion: 1 });
  await read().expect(401);
});
