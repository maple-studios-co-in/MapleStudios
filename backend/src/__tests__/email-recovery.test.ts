import request from "supertest";
import { once } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import {
  setMailProvider,
  type MailMessage,
  type MailProvider,
} from "../lib/mail/provider.js";
import { AccessAudit } from "../modules/access/model.js";
import { AdminUser, hashPassword } from "../modules/auth/admin.model.js";
import { deliverRecovery } from "../modules/auth/email-recovery.js";
import { issuePasswordReset } from "../modules/auth/password-reset.js";
import { POST as proxy } from "../../../src/app/api/account/forgot/route";

const app = createApp();
const address = "owner@example.test";
const sender = "mail@example.test";
const original = "initial password for tests";
const next = "replacement password for tests";
const previousSender = env.MAIL_FROM_EMAIL;
const inbox: MailMessage[] = [];
const provider: MailProvider = {
  name: "resend",
  async send(m) {
    inbox.push(m);
    return { id: "test" };
  },
};
const ask = (email: string) =>
  request(app).post("/api/v1/auth/password-reset/request").send({ email });
const redeem = (token: string) =>
  request(app)
    .post("/api/v1/auth/password-reset")
    .send({ token, password: next });
const login = (password: string) =>
  request(app).post("/api/v1/auth/login").send({ email: address, password });
function token() {
  const url = new URL(inbox[0]!.text.split("\n\n")[1]!);
  expect(url.origin).toBe(new URL(env.PUBLIC_BASE_URL).origin);
  expect(url.pathname).toBe("/account/reset");
  expect(url.search).toBe("");
  expect(url.hash).toMatch(/^#[a-f0-9]{64}$/);
  return url.hash.slice(1);
}
let id: string;
beforeEach(async () => {
  Object.assign(env, { MAIL_FROM_EMAIL: sender });
  setMailProvider(provider);
  inbox.length = 0;
  id = (
    await AdminUser.create({
      name: "Owner",
      email: address,
      role: "owner",
      passwordHash: await hashPassword(original),
    })
  ).id;
});
afterEach(() => {
  setMailProvider(null);
  Object.assign(env, { MAIL_FROM_EMAIL: previousSender });
});

it("recovers a sole owner, protects the link, consumes it once and revokes both session tokens", async () => {
  const before = await login(original);
  const response = await ask("  OWNER@example.test ");
  expect(response.status).toBe(202);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body).toEqual({ ok: true });
  await vi.waitFor(() => expect(inbox).toHaveLength(1));
  expect(inbox[0]!.to).toBe(address);
  const key = token();
  const saved = await AdminUser.findById(id)
    .select("+recoveryTokenHash +recoveryExpiresAt")
    .lean();
  expect(saved?.recoveryTokenHash).toBeTruthy();
  expect(saved!.recoveryExpiresAt!.getTime() - Date.now()).toBeLessThanOrEqual(
    900000,
  );
  expect(JSON.stringify(saved)).not.toContain(key);
  expect((await login(original)).status).toBe(200);
  const used = await Promise.all([redeem(key), redeem(key)]);
  expect(used.map((x) => x.status).sort()).toEqual([200, 400]);
  expect((await login(original)).status).toBe(401);
  expect((await login(next)).status).toBe(200);
  expect(
    (
      await request(app)
        .get("/api/v1/auth/me")
        .auth(before.body.token, { type: "bearer" })
    ).status,
  ).toBe(401);
  expect(
    (
      await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: before.body.refreshToken })
    ).status,
  ).toBe(401);
  expect(JSON.stringify(await AccessAudit.find().lean())).not.toContain(key);
});
it("does not enumerate, email disabled or pending accounts, or let requests churn a working link", async () => {
  for (const flags of [{ active: false }, { setupPending: true }]) {
    const email =
      flags.active === false ? "disabled@example.test" : "new@example.test";
    await AdminUser.create({
      name: "Sample",
      email,
      role: "member",
      passwordHash: "unused",
      ...flags,
    });
    const response = await ask(email);
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ ok: true });
    await deliverRecovery(email, provider, sender);
  }
  const missing = await ask("missing@example.test");
  expect(missing.status).toBe(202);
  expect(missing.body).toEqual({ ok: true });
  await Promise.all(
    [1, 2, 3].map(() => deliverRecovery(address, provider, sender)),
  );
  expect(inbox.map((m) => m.to)).toEqual([address]);
  expect((await ask(address)).body).toEqual(missing.body);
  expect((await redeem(token())).status).toBe(200);
});
it("refuses expired links, changed recipients and disabled accounts", async () => {
  await deliverRecovery(address, provider, sender);
  const key = token();
  for (const changes of [
    { active: false },
    { active: true, email: "different@example.test" },
    { email: address, recoveryExpiresAt: new Date(0) },
  ]) {
    await AdminUser.updateOne({ _id: id }, { $set: changes });
    expect((await redeem(key)).status).toBe(400);
  }
});
it("keeps the owner fallback valid through a mail request and withdraws the email link on reset", async () => {
  const person = await AdminUser.create({
    name: "Sample",
    email: "member@example.test",
    role: "member",
    passwordHash: "unused",
  });
  const link = await issuePasswordReset(person.id, { id, email: address });
  await deliverRecovery(person.email, provider, sender);
  expect((await redeem(new URL(link.resetUrl).hash.slice(1))).status).toBe(200);
  expect((await redeem(token())).status).toBe(400);
});
it("rejects malformed input and never sends dry-run mail or retains a failed delivery link", async () => {
  expect((await ask("not-an-address")).status).toBe(400);
  expect(
    (
      await request(app)
        .post("/api/v1/auth/password-reset/request")
        .send({ email: address, redirect: "https://example.test" })
    ).status,
  ).toBe(400);
  setMailProvider({ ...provider, name: "dry-run" });
  expect((await ask(address)).status).toBe(503);
  expect(inbox).toHaveLength(0);
  await deliverRecovery(
    address,
    {
      name: "resend",
      async send(m) {
        inbox.push(m);
        throw new Error("simulated failure");
      },
    },
    sender,
  );
  expect((await redeem(token())).status).toBe(400);
  await deliverRecovery(address, provider, sender);
  expect(inbox).toHaveLength(1);
});
it("enforces same-origin, JSON and size limits at the login proxy", async () => {
  const send = (
    body: string,
    origin = "http://localhost",
    type = "application/json",
  ) =>
    proxy(
      new Request("http://localhost/api/account/forgot", {
        method: "POST",
        headers: { origin, "content-type": type },
        body,
      }),
    );
  expect((await send("{}", "https://foreign.example")).status).toBe(403);
  expect((await send("{}", "http://localhost", "text/plain")).status).toBe(415);
  expect((await send("x".repeat(4097))).status).toBe(413);
});

it("passes the work email through the public proxy without leaking the recovery URL", async () => {
  const previous = process.env.GROWTH_API_ORIGIN;
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const bound = server.address();
    if (!bound || typeof bound === "string")
      throw Error("Test listener is missing");
    process.env.GROWTH_API_ORIGIN = "http://127.0.0.1:" + bound.port;
    const response = await proxy(
      new Request("http://localhost/api/account/forgot", {
        method: "POST",
        headers: {
          origin: "http://localhost",
          "content-type": "application/json",
        },
        body: JSON.stringify({ email: address }),
      }),
    );
    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true });
    await vi.waitFor(() => expect(inbox).toHaveLength(1));
    expect((await redeem(token())).status).toBe(200);
  } finally {
    if (previous === undefined) delete process.env.GROWTH_API_ORIGIN;
    else process.env.GROWTH_API_ORIGIN = previous;
    server.close();
  }
});
