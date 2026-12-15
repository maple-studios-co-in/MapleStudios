import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { loadModule } from "../../components/pages/admin/content/studio/load-module.mjs";

const require = createRequire(import.meta.url);
const { NextRequest } = require("next/server");
const { unstable_doesMiddlewareMatch: matches } = require("next/experimental/testing/server");
const host = "content.maplestudios.ai";
const redirects = [];
const { config, middleware } = loadModule("../../middleware.ts", import.meta.url, name => {
  if (name === "@/lib/admin/cms/redirects") return { findRedirect: async path => {
    redirects.push(path);
    return path === "/old" ? { to: "/new", code: 301 } : null;
  } };
  if (name === "node:fs/promises") return { readFile: async () => JSON.stringify({ pages: {
    "/layout": ["static/chunks/common.js"],
    "/content-site/page": ["static/css/site.css"],
    "/admin/page": ["static/chunks/private.js"],
  } }) };
  return require(name);
});

function check(path, method = "GET", domain = host) {
  const headers = { host: domain };
  const url = "http://localhost:3006" + path;
  assert.equal(matches({ config, url, headers }), true, path);
  return middleware(new NextRequest(url, { method, headers }));
}

test("only the content host rewrites its root and signup POST, without query parameters", async () => {
  for (const domain of [host, "CONTENT.MAPLESTUDIOS.AI:443", host + "."]) {
    for (const [path, method, destination] of [["/", "GET", "/content-site"], ["/", "HEAD", "/content-site"], ["/api/waitlist", "POST", "/content-site/join"]]) {
      const result = await check(path + "?ignored=1", method, domain);
      assert.equal(result.headers.get("x-middleware-rewrite"), "http://localhost:3006" + destination);
    }
  }
  assert.deepEqual(redirects, []);
});

test("the product host refuses unrelated pages, APIs, internal destinations, fonts and assets", async () => {
  for (const path of ["/old", "/work", "/admin", "/admin/users", "/api/admin", "/api/v2/waitlist",
    "/api/waitlist", "/api/inquiries", "/content-site", "/content-site/join", "/content-site/extra.svg",
    "/fonts/catilde-regular.woff2", "/_next/image", "/_next/static/chunks/private.js", "/robots.txt", "/favicon.ico"]) {
    assert.equal((await check(path)).status, 404, path);
  }
  for (const path of ["/", "/admin", "/api/admin", "/privacy", "/terms", "/content-site/join"]) {
    assert.equal((await check(path, "POST")).status, 404);
  }
});

test("legal pages and only the product's assets pass through", async () => {
  for (const path of ["/privacy", "/terms", "/content-site/slide-03.svg", "/content-site/icon.svg",
    "/content-site/share.png", "/fonts/geist-sans.woff2", "/_next/static/chunks/common.js", "/_next/static/css/site.css"]) {
    assert.equal((await check(path)).headers.get("x-middleware-next"), "1", path);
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
    for (const method of ["GET", "POST"]) {
      assert.equal((await check("/api/v2/waitlist", method, domain)).status, 403);
    }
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
