import type {
  ProductCreateInput,
  ProductImageMeta,
  ProductUpdateInput,
  WallapopPreview,
} from '@atelier/shared';
import type {
  AdminImage,
  AdminProduct,
  Category,
  Commission,
  ContentImage,
  ContentResponse,
  FieldIssue,
  MeResponse,
  OutboxMessage,
  ProductWarning,
  PublishEvent,
  PublishIssue,
  SiteContent,
  SummaryResponse,
} from './types.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

function messageFromPayload(payload: unknown, status: number): string {
  if (
    payload !== null &&
    typeof payload === 'object' &&
    'error' in payload &&
    typeof payload.error === 'string'
  ) {
    return payload.error;
  }
  return `Error ${status}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers,
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(messageFromPayload(payload, response.status), response.status, payload);
  }
  return payload as T;
}

export function fieldIssuesFromError(error: unknown): FieldIssue[] {
  if (!(error instanceof ApiError)) return [];
  const payload = error.payload;
  if (payload === null || typeof payload !== 'object' || !('fieldErrors' in payload)) return [];
  const raw = (payload as { fieldErrors?: unknown }).fieldErrors;
  if (!Array.isArray(raw)) return [];
  const issues: FieldIssue[] = [];
  for (const item of raw) {
    if (
      item !== null &&
      typeof item === 'object' &&
      'path' in item &&
      'message' in item &&
      typeof item.path === 'string' &&
      typeof item.message === 'string'
    ) {
      issues.push({ path: item.path, message: item.message });
    }
  }
  return issues;
}

export interface ProductResponse {
  product: AdminProduct;
  warnings: ProductWarning[];
}

export interface ImageUploadVariant {
  width: number;
  blob: Blob;
}

function uploadImage<TImage>(
  endpoint: string,
  meta: ProductImageMeta,
  variants: readonly ImageUploadVariant[],
  onProgress?: (ratio: number) => void,
): Promise<{ image: TImage }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => {
      let payload: unknown = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload as { image: TImage });
      } else {
        reject(new ApiError(messageFromPayload(payload, xhr.status), xhr.status, payload));
      }
    };
    xhr.onerror = () => reject(new ApiError('No se pudo conectar con el servidor', 0, null));
    xhr.onabort = () => reject(new ApiError('Subida cancelada', 0, null));

    const form = new FormData();
    form.append('meta', JSON.stringify(meta));
    const extension = meta.format === 'webp' ? 'webp' : 'jpg';
    for (const variant of variants) {
      form.append(
        `variant-${variant.width}`,
        variant.blob,
        `variant-${variant.width}.${extension}`,
      );
    }
    xhr.send(form);
  });
}

function uploadProductImage(
  productId: string,
  meta: ProductImageMeta,
  variants: readonly ImageUploadVariant[],
  onProgress?: (ratio: number) => void,
): Promise<{ image: AdminImage }> {
  return uploadImage<AdminImage>(
    `/api/products/${encodeURIComponent(productId)}/images`,
    meta,
    variants,
    onProgress,
  );
}

export function wallapopImageProxyUrl(url: string): string {
  return `/api/wallapop/image?url=${encodeURIComponent(url)}`;
}

export function previewWallapop(url: string): Promise<{ preview: WallapopPreview }> {
  return request<{ preview: WallapopPreview }>('/api/wallapop/preview', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function fetchWallapopImage(url: string): Promise<Blob> {
  const response = await fetch(wallapopImageProxyUrl(url), { credentials: 'same-origin' });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new ApiError(messageFromPayload(payload, response.status), response.status, payload);
  }
  return response.blob();
}

export async function downloadCatalogExport(): Promise<void> {
  const response = await fetch('/api/export', { credentials: 'same-origin' });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new ApiError(messageFromPayload(payload, response.status), response.status, payload);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filenameMatch = /filename="([^"]+)"/.exec(disposition);
  const filename = filenameMatch?.[1] ?? 'atelier-otaku-catalogo.json';
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface PublishResult {
  ok: boolean;
  snapshot: { revision: string; publishedAt: string; snapshotKey: string };
  event: PublishEvent;
}

export const api = {
  me: () => request<MeResponse>('/api/me'),
  summary: () => request<SummaryResponse>('/api/summary'),
  products: () => request<{ products: AdminProduct[] }>('/api/products'),
  product: (id: string) =>
    request<{ product: AdminProduct }>(`/api/products/${encodeURIComponent(id)}`),
  createProduct: (input: ProductCreateInput) =>
    request<{ product: AdminProduct }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateProduct: async (id: string, input: ProductUpdateInput): Promise<ProductResponse> => {
    const response = await request<{ product: AdminProduct; warnings?: ProductWarning[] }>(
      `/api/products/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return { product: response.product, warnings: response.warnings ?? [] };
  },
  deleteProduct: (id: string) =>
    request<{ ok: boolean }>(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  uploadProductImage,
  updateProductImageAlt: (productId: string, imageId: string, altText: string) =>
    request<{ image: AdminImage }>(
      `/api/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ altText }),
      },
    ),
  deleteProductImage: (productId: string, imageId: string) =>
    request<{ ok: boolean; images: AdminImage[] }>(
      `/api/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
      { method: 'DELETE' },
    ),
  reorderProductImages: (productId: string, imageIds: string[]) =>
    request<{ images: AdminImage[] }>(
      `/api/products/${encodeURIComponent(productId)}/images/order`,
      {
        method: 'PUT',
        body: JSON.stringify({ imageIds }),
      },
    ),
  categories: () => request<{ categories: Category[] }>('/api/categories'),
  createCategory: (name: string) =>
    request<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  updateCategory: (id: string, name: string) =>
    request<{ category: Category }>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteCategory: (id: string) =>
    request<{ ok: boolean }>(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  reorderCategories: (categoryIds: string[]) =>
    request<{ categories: Category[] }>('/api/categories/order', {
      method: 'PUT',
      body: JSON.stringify({ categoryIds }),
    }),
  previewWallapop,
  fetchWallapopImage,
  content: () => request<ContentResponse>('/api/content'),
  saveContent: (content: SiteContent) =>
    request<ContentResponse>('/api/content', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),
  uploadContentImage: (
    meta: ProductImageMeta,
    variants: readonly ImageUploadVariant[],
    onProgress?: (ratio: number) => void,
  ) => uploadImage<ContentImage>('/api/content/images', meta, variants, onProgress),
  updateContentImageAlt: (id: string, altText: string) =>
    request<{ image: ContentImage }>(`/api/content/images/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ altText }),
    }),
  deleteContentImage: (id: string) =>
    request<{ ok: boolean }>(`/api/content/images/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  commissions: () => request<{ commissions: Commission[] }>('/api/commissions'),
  commission: (id: string) =>
    request<{ commission: Commission }>(`/api/commissions/${encodeURIComponent(id)}`),
  updateCommission: (id: string, status: Commission['status']) =>
    request<{ commission: Commission }>(`/api/commissions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteCommission: (id: string) =>
    request<{ ok: boolean }>(`/api/commissions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  retryCommissionNotification: (id: string) =>
    request<{ ok: boolean; mode: 'local' | 'email' }>(
      `/api/commissions/${encodeURIComponent(id)}/notify`,
      { method: 'POST' },
    ),
  outbox: () => request<{ messages: OutboxMessage[] }>('/dev/outbox'),
  publish: async (): Promise<PublishResult> => {
    try {
      return await request<PublishResult>('/api/publish', { method: 'POST' });
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        const details = error.payload as { errors?: PublishIssue[] } | null;
        throw new PublishValidationError(details?.errors ?? []);
      }
      throw error;
    }
  },
};

export class PublishValidationError extends Error {
  readonly issues: PublishIssue[];

  constructor(issues: PublishIssue[]) {
    super('Hay errores de validación');
    this.name = 'PublishValidationError';
    this.issues = issues;
  }
}
