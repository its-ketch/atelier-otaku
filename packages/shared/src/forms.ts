export type MultipartFormFailureCode = 'unsupported_content_type' | 'too_large' | 'invalid_body';

export type MultipartFormParseResult =
  | { ok: true; form: FormData }
  | { ok: false; status: 400 | 413 | 415; code: MultipartFormFailureCode };

export async function parseBoundedMultipartFormData(
  request: Request,
  maxBytes: number,
): Promise<MultipartFormParseResult> {
  const contentType = request.headers.get('content-type') ?? '';
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'multipart/form-data') {
    return { ok: false, status: 415, code: 'unsupported_content_type' };
  }
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { ok: false, status: 413, code: 'too_large' };
    }
  }
  if (!request.body) {
    return { ok: false, status: 400, code: 'invalid_body' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let exceeded = false;
  let readFailed = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        exceeded = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
    }
  } catch {
    readFailed = true;
  } finally {
    reader.releaseLock();
  }
  if (exceeded) return { ok: false, status: 413, code: 'too_large' };
  if (readFailed) return { ok: false, status: 400, code: 'invalid_body' };

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const formRequest = new Request('https://upload.invalid/', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: bytes,
    });
    return { ok: true, form: await formRequest.formData() };
  } catch {
    return { ok: false, status: 400, code: 'invalid_body' };
  }
}
