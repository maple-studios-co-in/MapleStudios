import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { loadModule } from "../../components/pages/admin/content/studio/load-module.mjs";

const require = createRequire(import.meta.url);
const { NextRequest } = require("next/server");
const { unstable_doesMiddlewareMatch: matches } = require("next/experimental/testing/server");
const host = "content.maplestudios.ai";
const redirects = [];
const contentHost = loadModule("../../lib/content-host.ts", import.meta.url, require);
const { config, middleware } = loadModule("../../middleware.ts", import.meta.url, name => {
  if (name === "@/lib/content-host") return contentHost;
  if (name === "@/lib/admin/cms/redirects") return { findRedirect: async path => {
    redirects.push(path);
    return path === "/old" ? { to: "/new", code: 301 } : null;
  } };
  return require(name);
});
const { sameOriginMutation } = loadModule("../../lib/admin/access-policy.ts", import.meta.url, name => name === "@/lib/content-host" ? contentHost : {});

function check(path, method = "GET", domain = host) {
  const headers = { host: domain };
  const url = "http://localhost:3006" + path;
  assert.equal(matches({ config, url, headers }), true, path);
  return middleware(new NextRequest(url, { method, headers }));
}

test("the landing page and its form answer on the content host only", async () => {
  for (const domain of [host, "CONTENT.MAPLESTUDIOS.AI:443", host + "."]) {
    for (const [path, method] of [["/", "GET"], ["/", "HEAD"], ["/api/waitlist", "POST"]]) {
      const result = await check(path, method, domain);
      assert.equal(result.headers.get("x-middleware-next"), "1");
      // Never from the middleware: behind nginx that makes Next call itself over TLS and fail.
      assert.equal(result.headers.get("x-middleware-rewrite"), null);
    }
  }
  assert.deepEqual(redirects, []);
  const { beforeFiles } = await loadModule("../../../next.config.ts", import.meta.url, require).default.rewrites();
  assert.deepEqual(beforeFiles.map(({ source, destination }) => [source, destination]), [["/", "/content-site"], ["/api/waitlist", "/content-site/join"]]);
  for (const { has } of beforeFiles) {
    assert.equal(has[0].type, "host");
    const only = new RegExp("^" + has[0].value + "$");
    assert.ok(only.test(host));
    for (const other of ["maplestudios.ai", "www.maplestudios.ai", "contentXmaplestudios.ai", "content.localhost"]) assert.ok(!only.test(other));
  }
});

test("the product host refuses the rest of the console, its APIs, internal destinations and unrelated pages", async () => {
  for (const path of ["/old", "/work", "/about", "/admin/clients", "/admin/leads", "/admin/tasks", "/admin/team", "/admin/payroll", "/admin/settings", "/admin/contentious",
    "/api/admin", "/api/admin/summary", "/api/admin/cms/doc/settings", "/api/admin/session/extra", "/api/v2/admin/leads", "/api/v2/team/self/offers",
    "/api/v2/business/clients", "/api/v2/business/projects/not-an-id", "/api/v2/access/roles", "/api/v2/Content/config", "/api/v2/team/notifications/%2e%2e%2fself",
    "/api/connect/instagram/callback", "/api/waitlist", "/api/inquiries", "/content-site", "/content-site/join", "/content-site/extra.svg",
    "/_next/image", "/robots.txt", "/favicon.ico"]) {
    assert.equal((await check(path)).status, 404, path);
  }
  for (const path of ["/", "/admin", "/admin/content", "/api/admin", "/api/v2/waitlist", "/api/v2/business/projects", "/api/v2/admin/social/accounts", "/privacy", "/terms", "/content-site/join"]) {
    assert.equal((await check(path, "POST")).status, 404, path);
  }
});

test("an invited person's workspace, legal pages and the product's assets pass through", async () => {
  for (const path of ["/admin/content", "/admin/content/settings", "/admin/content/connectors/figma", "/admin/connections", "/admin/invites", "/api/v2/waitlist", "/api/admin/session",
    "/api/v2/team/notifications", "/api/v2/business/projects", "/api/v2/business/projects/6b0edcdd63642319d8242c9b", "/privacy", "/terms", "/content-site/slide-03.svg",
    "/content-site/icon.svg", "/content-site/share.png", "/downloads/maple-content-figma.zip", "/fonts/geist-sans.woff2", "/_next/static/chunks/common.js"]) {
    assert.equal((await check(path)).headers.get("x-middleware-next"), "1", path);
  }
  for (const path of ["/api/admin/session", "/api/account/forgot", "/api/v2/team/notifications/read"]) {
    assert.equal((await check(path, "POST")).headers.get("x-middleware-next"), "1", path);
  }
  for (const path of ["/admin", "/admin/my-workspace"]) {
    assert.equal((await check(path)).headers.get("location"), "http://" + host + "/admin/content");
  }
});

test("Content's own API does not pass through the middleware, which would cut large uploads", () => {
  assert.equal(matches({ config, url: "https://" + host + "/api/v2/content/projects/a/items/b/assets", headers: { host } }), false);
});

test("each address accepts changes from its own pages only", () => {
  const before = process.env.MAPLE_PUBLIC_ORIGIN;
  process.env.MAPLE_PUBLIC_ORIGIN = "https://maplestudios.ai";
  const accepts = (domain, origin) => sameOriginMutation(new Request("http://localhost:3006/api/v2/content/x", { method: "POST", headers: { host: domain, ...(origin && { origin }) } }));
  try {
    assert.equal(accepts(host, "https://" + host), true);
    assert.equal(accepts("maplestudios.ai", "https://maplestudios.ai"), true);
    for (const [domain, origin] of [["maplestudios.ai", "https://" + host], [host, "https://maplestudios.ai"], [host, "http://" + host], [host, "https://" + host + ".example.test"],
      [host, undefined], ["content.localhost:3006", "http://content.localhost:3006"], [host + ".example.test", "https://" + host]]) assert.equal(accepts(domain, origin), false, domain + " " + origin);
  } finally {
    if (before === undefined) delete process.env.MAPLE_PUBLIC_ORIGIN; else process.env.MAPLE_PUBLIC_ORIGIN = before;
  }
});

test("agency CMS redirects still work and agency admin/API requests skip middleware", async () => {
  for (const domain of ["maplestudios.ai", "www.maplestudios.ai", host + ".example.test"]) {
    assert.equal((await check("/", "GET", domain)).headers.get("x-middleware-next"), "1");
    assert.equal((await check("/old?keep=1", "GET", domain)).headers.get("location"), "http://" + domain + "/new?keep=1");
    assert.equal((await check("/content-site", "GET", domain)).status, 404);
    assert.equal((await check("/api/v2/other", "GET", domain)).headers.get("x-middleware-next"), "1");
    assert.equal((await check("/api/v2/Waitlist", "POST", domain)).status, 403);
    assert.equal((await check("/api/v2/%77aitlist", "POST", domain)).status, 403);
    assert.equal((await check("/api/v2/waitlist", "POST", domain)).status, 403);
    // Reading the list is the server's decision: owners only.
    assert.equal((await check("/api/v2/waitlist", "GET", domain)).headers.get("x-middleware-next"), "1");
    for (const path of ["/admin", "/api/admin", "/_next/static/chunks/private.js"]) {
      assert.equal(matches({ config, url: "https://" + domain + path, headers: { host: domain } }), false);
    }
  }
});

test("the form proxy bounds streamed input and never forwards credentials or backend messages", async () => {
  class GrowthError extends Error { status = 429; }
  const calls = [];
  const { POST } = loadModule("./join/route.ts", import.meta.url, () => ({
    GrowthError,
    growthRequest: async (...args) => { calls.push(args); throw new GrowthError("internal detail"); },
  }));
  const post = (body, type = "application/json") => POST(new Request("http://localhost/api/waitlist", {
    method: "POST", headers: { "content-type": type }, body,
  }));
  assert.equal((await post("x".repeat(2049))).status, 413);
  assert.equal((await post("{}", "text/plain")).status, 415);
  assert.equal(calls.length, 0);
  const response = await post("{}");
  assert.deepEqual(calls, [["/waitlist", { method: "POST", body: "{}" }, false]]);
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { ok: false });
});
