import { InfraiClient, InfraiError } from "./infra_client.js";
import { onboardTenant, prepareExternalShare } from "./watermark_service.js";

const client = new InfraiClient();
const tenantId = process.env.TENANT_ID ?? "acme";
const recipient = process.env.RECIPIENT;
if (!recipient) throw new Error("RECIPIENT is required");
const { bucket } = await onboardTenant(client, tenantId);
console.error(JSON.stringify({ createdBucket: bucket }));
try {
  const result = await prepareExternalShare(client, {
      tenantId,
      sourcePdf: "JVBERi0xLjQKMSAwIG9iago8PAovVHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFIKPj4KZW5kb2JqCjIgMCBvYmoKPDwKL1R5cGUgL1BhZ2VzCi9LaWRzIFszIDAgUl0KL0NvdW50IDEKPD4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL1BhZ2UKL1BhcmVudCAyIDAgUgovTWVkaWFCb3ggWzAgMCAzMDAgMTQ0XQo+PgplbmRvYmoKeHJlZgowIDQKdHJhaWxlcgo8PAovUm9vdCAxIDAgUgo+PgpzdGFydHhyZWYKMAolJUVPRgo=",
      recipient
    });
  console.log(JSON.stringify({ status: "ready", ...result }));
} finally {
  try {
  const objectPath = `${encodeURIComponent(bucket)}/shared.pdf`;
  try {
    await client.request(`/v1/storage/object/delete/${objectPath}`, "DELETE");
  } catch (error) {
    if (!(error instanceof InfraiError) || error.status !== 404) throw error;
  }
  let objectDeleted = false;
  try {
    await client.request(`/v1/storage/object/head/${objectPath}`, "GET");
  } catch (error) {
    if (!(error instanceof InfraiError) || error.status !== 404) throw error;
    objectDeleted = true;
  }
  if (!objectDeleted) throw new Error(`Object still exists: ${objectPath}`);
  console.error(JSON.stringify({ deletedObject: `${bucket}/shared.pdf`, verified: true }));
  } finally {
  await client.request(`/v1/storage/bucket/delete/${encodeURIComponent(bucket)}`, "DELETE");
  let deleted = false;
  try {
    await client.request(`/v1/storage/bucket/get/${encodeURIComponent(bucket)}`, "GET");
  } catch (error) {
    if (!(error instanceof InfraiError) || error.status !== 404) throw error;
    deleted = true;
  }
  if (!deleted) throw new Error(`Bucket still exists after deletion: ${bucket}`);
  console.error(JSON.stringify({ deletedBucket: bucket, verified: true }));
}
}
