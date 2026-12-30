import {
  detectImageType,
  isAllowedWallapopImageUrl,
  isAllowedWallapopItemUrl,
  MAX_SOURCE_BYTES,
  mimeTypeForImage,
  parseWallapopItemPreview,
  type WallapopPreview,
} from '@atelier/shared';

export const WALLAPOP_FETCH_TIMEOUT_MS = 8000;
export const WALLAPOP_HTML_MAX_BYTES = 3 * 1024 * 1024;
export const WALLAPOP_IMAGE_MAX_BYTES = MAX_SOURCE_BYTES;
const WALLAPOP_USER_AGENT = 'AtelierOtakuAdminLinkAssist/1.0';

export class WallapopAssistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WallapopAssistError';
  }
}

export interface WallapopFetchOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

async function runBounded<T>(
  options: WallapopFetchOptions,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? WALLAPOP_FETCH_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new WallapopAssistError('Tiempo de espera agotado'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([operation(controller.signal), timeout]);
  } catch (error) {
    if (error instanceof WallapopAssistError) throw error;
    throw new WallapopAssistError('No se pudo conectar con Wallapop');
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) throw new WallapopAssistError('Respuesta demasiado grande');
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new WallapopAssistError('Respuesta demasiado grande');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function previewWallapopListing(
  url: string,
  options: WallapopFetchOptions = {},
): Promise<WallapopPreview> {
  if (!isAllowedWallapopItemUrl(url)) {
    throw new WallapopAssistError('URL de anuncio de Wallapop no permitida');
  }
  const fetchFn = options.fetchFn ?? fetch;
  const html = await runBounded(options, async (signal) => {
    const response = await fetchFn(url, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'es-ES,es;q=0.9',
        'User-Agent': WALLAPOP_USER_AGENT,
      },
    });
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => undefined);
      throw new WallapopAssistError('Wallapop respondió con un estado no válido');
    }
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      void response.body?.cancel().catch(() => undefined);
      throw new WallapopAssistError('Wallapop no devolvió HTML');
    }
    const bytes = await readBoundedBytes(response, options.maxBytes ?? WALLAPOP_HTML_MAX_BYTES);
    return new TextDecoder('utf-8').decode(bytes);
  });
  try {
    return parseWallapopItemPreview(html, url);
  } catch {
    throw new WallapopAssistError('No se pudo leer el anuncio de Wallapop');
  }
}

export interface WallapopImageResult {
  bytes: Uint8Array;
  contentType: string;
  format: 'jpeg' | 'png' | 'webp';
}

export async function fetchWallapopImage(
  url: string,
  options: WallapopFetchOptions = {},
): Promise<WallapopImageResult> {
  if (!isAllowedWallapopImageUrl(url)) {
    throw new WallapopAssistError('Imagen de Wallapop no permitida');
  }
  const fetchFn = options.fetchFn ?? fetch;
  const bytes = await runBounded(options, async (signal) => {
    const response = await fetchFn(url, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      signal,
      headers: { Accept: 'image/webp,image/jpeg,image/png,*/*;q=0.1' },
    });
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => undefined);
      throw new WallapopAssistError('Wallapop respondió con un estado no válido');
    }
    return readBoundedBytes(response, options.maxBytes ?? WALLAPOP_IMAGE_MAX_BYTES);
  });
  const format = detectImageType(bytes);
  if (!format) throw new WallapopAssistError('La imagen de Wallapop no es válida');
  return { bytes, format, contentType: mimeTypeForImage(format) };
}
