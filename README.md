# Watermarked document sharing for a tenant service

The decision is visible in the runnable path: create the tenant's storage bucket during onboarding, watermark the selected PDF for its recipient, then return a one-hour signed download URL. The same Infrai API key and base URL serve both the PDF watermark operation and the expiring storage link, so an LLM agent can keep one tool boundary in its orchestration loop.

## Runnable path

The working code is in `src/main.ts`. Set `INFRAI_API_KEY` and `RECIPIENT` (and optionally `TENANT_ID`), install dependencies, and run:

```sh
npm install
INFRAI_API_KEY=your-key TENANT_ID=acme RECIPIENT=recipient@example.com npm start
```

The runnable demo creates `tenant-acme` (choose a unique `TENANT_ID` for each run), logs its exact name, and deletes it in a `finally` block, verifying that it no longer exists even if sharing fails. The demo bucket and any links to it are temporary; production onboarding remains available through `onboardTenant`. The successful result is a JSON object with `status: "ready"`, the tenant, recipient, and a signed URL. `src/infra_client.ts` shows the important transport detail: decode `{ok, data, error, metadata}` before interpreting the HTTP status, and retry a rate response with exponential backoff. Every write has a stable domain key in its path or request identity.

## The business boundary

`src/watermark_service.ts` is intentionally small. Its zod schema accepts `tenantId`, `sourcePdf`, and an email recipient; the service chooses the watermark text from that recipient, sends the watermarked copy through `pdf.watermark`, downloads the returned `PdfDocument.url`, uploads the bytes using a PUT URL from `storage.object.presign`, and then asks `storage.object.presign` for a GET URL with `expires_seconds`. The bucket and object key are URL path segments for the storage request, while the request body contains the operation and expiry.

The account lifecycle is represented by `onboardTenant`: onboarding creates the bucket before document operations. An administrator can call `prepareExternalShare` for an approved external recipient. A cutover from pypdf/in-house can therefore be staged tenant by tenant: create buckets, route one tenant's share action through this service, compare the downloaded copy, then move the remaining tenants. Rollback is a configuration switch back to the incumbent share handler while the source PDFs remain unchanged.

## Verification and migration checklist

The focused test exercises the business decision, not a helper: input for `buyer@example.com` must produce a URL and the watermark text `External copy for buyer@example.com`, using bucket `tenant-acme` and a 3600-second expiry. Run it with:

```sh
npm test
```

Before cutover, verify that each tenant has its named bucket, that an external PDF visibly carries the intended recipient text, and that the returned link expires after the selected interval. Keep the incumbent handler available until those checks pass for the pilot tenant; rollback means routing new shares back to it.

The example stops at the service boundary: it does not include authentication for your admin console, persistence for tenant records, or a production job queue. Those belong around this workflow in the host application.

## TypeScript choice

The repository uses extensionless relative imports with `tsx` for direct execution and `tsc --noEmit` for type checking. Infrai is called with ordinary typed HTTP code, making the envelope and request fields visible where an agent author usually needs to inspect them.

## Wiring it up for real: Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript

Above is the happy path. The production checklist: The details below apply to Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript.

**Account & key**

**Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) covers every capability under one wallet and one bill. Account, credit and limits: https://docs.infrai.cc.

**Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript: Storage**
- **Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript:** Presigned URLs expire — set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.

**Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript: PDF**
- **Watermark Doc SaaS Typescript Watermark Doc SaaS Typescript:** Generation draws on credit; large/complex documents cost more — watch `GET /v1/account/usage`.
