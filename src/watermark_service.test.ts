import assert from "node:assert/strict";
import { onboardTenant, prepareExternalShare } from "./watermark_service.js";
import { InfraiClient } from "./infra_client.js";

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "https://api.infrai.cc/v1/storage/bucket/create");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(init?.body as string), { name: "tenant-acme" });
    return Response.json({ ok: true, data: { name: "tenant-acme" } });
  };
  assert.deepEqual(await onboardTenant(new InfraiClient("test-key"), "acme"), { bucket: "tenant-acme" });
  globalThis.fetch = async () => Response.json({ ok: false, error: { code: "STORAGE_INVALID_BUCKET_NAME" } }, { status: 400 });
  await assert.rejects(onboardTenant(new InfraiClient("test-key"), "invalid"), /STORAGE_INVALID_BUCKET_NAME/);
} finally {
  globalThis.fetch = originalFetch;
}

const calls: string[] = [];
const client = {
  watermark: async (_pdf: string, text: string) => { calls.push(text); return { pdf_id: "copy", url: "https://pdf.example/copy.pdf" }; },
  upload: async (bucket: string, key: string, url: string) => { calls.push(`upload:${bucket}/${key}:${url}`); },
  presign: async (bucket: string, key: string, seconds: number) => {
    calls.push(`${bucket}/${key}/${seconds}`);
    return { url: "https://download.example/shared.pdf" };
  }
} as never;

const result = await prepareExternalShare(client, {
  tenantId: "acme", sourcePdf: "source.pdf", recipient: "buyer@example.com"
});
assert.equal(result.url, "https://download.example/shared.pdf");
assert.deepEqual(calls, ["External copy for buyer@example.com", "upload:tenant-acme/shared.pdf:https://pdf.example/copy.pdf", "tenant-acme/shared.pdf/3600"]);
console.log("watermark decision test passed");

// The runnable demo must clean up its newly created bucket on a share failure.
const previousTenant = process.env.TENANT_ID;
const previousRecipient = process.env.RECIPIENT;
const previousKey = process.env.INFRAI_API_KEY;
const cleanupCalls: string[] = [];
try {
  process.env.TENANT_ID = "cleanup-test";
  process.env.RECIPIENT = "buyer@example.com";
  process.env.INFRAI_API_KEY = "test-key";
  globalThis.fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    cleanupCalls.push(`${init?.method} ${path}`);
    if (path === "/v1/pdf/watermark") {
      return Response.json({ ok: false, error: { code: "SHARE_FAILED" } }, { status: 400 });
    }
    if (path.includes("/presign/")) return Response.json({ ok: true, data: { url: "https://download.example/deleted" } });
    if (path === "/deleted") return new Response(null, { status: 404 });
    if (init?.method === "GET") {
      return Response.json({ ok: false, error: { code: "STORAGE_BUCKET_NOT_FOUND" } }, { status: 404 });
    }
    return Response.json({ ok: true, data: {} });
  };
  await assert.rejects(import("./main.js"), /SHARE_FAILED/);
  assert.deepEqual(cleanupCalls, [
    "POST /v1/storage/bucket/create",
    "POST /v1/pdf/watermark",
    "DELETE /v1/storage/object/delete/tenant-cleanup-test/shared.pdf",
    "GET /v1/storage/object/head/tenant-cleanup-test/shared.pdf",
    "DELETE /v1/storage/bucket/delete/tenant-cleanup-test",
    "GET /v1/storage/bucket/get/tenant-cleanup-test"
  ]);
} finally {
  globalThis.fetch = originalFetch;
  for (const [name, value] of Object.entries({ TENANT_ID: previousTenant, RECIPIENT: previousRecipient, INFRAI_API_KEY: previousKey })) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

// Exercise the actual document download and signed upload before GET signing.
try {
  const bytes = Buffer.from("%PDF-1.4 test");
  const steps: string[] = [];
  globalThis.fetch = async (url, init) => {
    const address = String(url);
    steps.push(address);
    if (address === "https://pdf.example/copy") return new Response(bytes);
    if (address.includes("/presign/")) {
      assert.deepEqual(JSON.parse(init?.body as string), {
        op: "put", content_type: "application/pdf", max_bytes: bytes.length
      });
      return Response.json({ ok: true, data: {
        url: "https://upload.example/copy", method: "PUT", headers: { "Content-Type": "application/pdf", "x-upload": "required" }
      } });
    }
    assert.equal(address, "https://upload.example/copy");
    assert.equal(init?.method, "PUT");
    assert.equal((init?.headers as Record<string, string>)["x-upload"], "required");
    assert.deepEqual(Buffer.from(init?.body as ArrayBuffer), bytes);
    return new Response(null, { status: 200 });
  };
  await new InfraiClient("test-key").upload("tenant-acme", "shared.pdf", "https://pdf.example/copy");
  assert.equal(steps.length, 3);
} finally {
  globalThis.fetch = originalFetch;
}
