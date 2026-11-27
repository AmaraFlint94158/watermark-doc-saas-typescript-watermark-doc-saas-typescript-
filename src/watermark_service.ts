import { z } from "zod";
import { InfraiClient } from "./infra_client.js";

export const shareRequest = z.object({
  tenantId: z.string().min(1),
  sourcePdf: z.string().min(1),
  recipient: z.string().email()
});
export type ShareRequest = z.infer<typeof shareRequest>;

export async function onboardTenant(client: InfraiClient, tenantId: string): Promise<{ bucket: string }> {
  const bucket = `tenant-${tenantId}`;
  await client.request("/v1/storage/bucket/create", "POST", { name: bucket });
  return { bucket };
}

export async function prepareExternalShare(client: InfraiClient, input: ShareRequest): Promise<{ tenantId: string; recipient: string; url: string }> {
  const request = shareRequest.parse(input);
  const bucket = `tenant-${request.tenantId}`;
  const copy = await client.watermark(request.sourcePdf, `External copy for ${request.recipient}`);
  await client.upload(bucket, "shared.pdf", copy.url);
  const link = await client.presign(bucket, "shared.pdf", 3600);
  return { tenantId: request.tenantId, recipient: request.recipient, url: link.url };
}
