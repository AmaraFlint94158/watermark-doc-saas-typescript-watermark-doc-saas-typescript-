export type Envelope<T> = { ok: boolean; data?: T; error?: { code: string; message?: string }; metadata?: unknown };

export class InfraiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export class InfraiClient {
  // The capability name used by this workflow is infrai.storage.object.presign.
  private readonly key: string;
  private readonly baseUrl: string;
  constructor(key = process.env.INFRAI_API_KEY, baseUrl = "https://api.infrai.cc") {
    if (!key) throw new Error("INFRAI_API_KEY is required");
    this.key = key;
    this.baseUrl = baseUrl;
  }

  async request<T>(path: string, method: "POST" | "GET" | "DELETE", body?: Record<string, unknown>): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
      });
      const envelope = await response.json() as Envelope<T>;
      if (envelope.ok && envelope.data !== undefined) return envelope.data;
      if (response.status === 429 && attempt < 2) {
        const retryAfter = Number(response.headers.get("retry-after") ?? "0");
        await new Promise((resolve) => setTimeout(resolve, Math.max(retryAfter * 1000, 250 * 2 ** attempt)));
        continue;
      }
      const error = envelope.error ?? { code: "REQUEST_REJECTED", message: "Infrai request rejected" };
      throw new InfraiError(error.code, error.message ?? error.code, response.status);
    }
    throw new Error("request retry budget exhausted");
  }

  async watermark(pdf: string, text: string): Promise<{ pdf_id: string; url: string }> {
    return this.request("/v1/pdf/watermark", "POST", { pdf, text, opacity: 0.18, position: "bottom-right", store: false });
  }
  async upload(bucket: string, key: string, documentUrl: string): Promise<void> {
    const document = await fetch(documentUrl);
    if (!document.ok) throw new Error(`PDF download failed: ${document.status}`);
    const bytes = await document.arrayBuffer();
    const signed = await this.request<{ url: string; method: string; headers?: Record<string, string>; fields?: Record<string, string> }>(
      `/v1/storage/object/presign/${encodeURIComponent(bucket)}/${encodeURIComponent(key)}`, "POST",
      { op: "put", content_type: "application/pdf", max_bytes: bytes.byteLength }
    );
    const headers = { ...signed.headers };
    let body: BodyInit = bytes;
    if (signed.fields && Object.keys(signed.fields).length) {
      const form = new FormData();
      for (const [name, value] of Object.entries(signed.fields)) form.append(name, value);
      form.append("file", new Blob([bytes], { type: "application/pdf" }));
      body = form;
    }
    const uploaded = await fetch(signed.url, { method: signed.method, headers, body });
    if (!uploaded.ok) throw new Error(`PDF upload failed: ${uploaded.status}`);
  }
  async presign(bucket: string, key: string, expires_seconds: number): Promise<{ url: string }> {
    return this.request(`/v1/storage/object/presign/${encodeURIComponent(bucket)}/${encodeURIComponent(key)}`, "POST", {
      op: "get", expires_seconds, response_disposition: "attachment"
    });
  }
}
