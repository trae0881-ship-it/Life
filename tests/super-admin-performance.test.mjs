import test from "node:test";
import assert from "node:assert/strict";
import { handleSuperAdminPerformance } from "../src/server/super-admin-performance-handler.ts";

const request = new Request("https://life.test/api/super-admin/performance");

test("performance endpoint denies non-Super-Admins before sampling runtime metrics", async () => {
  let samples = 0;
  const response = await handleSuperAdminPerformance(request, {
    authorize: async (_request, allowed) => {
      assert.deepEqual(allowed, ["SUPER_ADMIN"]);
      return { status: 403, user: { id: "ordinary-user" } };
    },
    sample: () => {
      samples++;
      throw new Error("Must not collect before authorization.");
    },
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).code, "FORBIDDEN");
  assert.equal(samples, 0);
});

test("performance endpoint returns only the authorized process sample without caching", async () => {
  const sample = {
    rssBytes: 100,
    heapUsedBytes: 40,
    heapTotalBytes: 80,
    externalBytes: 20,
    cpuUserMicroseconds: 5,
    cpuSystemMicroseconds: 3,
    uptimeSeconds: 60,
  };
  const response = await handleSuperAdminPerformance(request, {
    authorize: async (_request, allowed) => {
      assert.deepEqual(allowed, ["SUPER_ADMIN"]);
      return { status: 200, user: { id: "super-admin" } };
    },
    sample: () => sample,
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(Number.isFinite(Date.parse(body.sampledAt)));
  assert.deepEqual(body.server, { ...sample, requestDurationMs: body.server.requestDurationMs });
  assert.ok(Number.isFinite(body.server.requestDurationMs));
  assert.deepEqual(Object.keys(body), ["sampledAt", "server"]);
});
