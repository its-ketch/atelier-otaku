import {
  inspectImageHeader,
  MAX_IMAGE_VARIANTS,
  MAX_SOURCE_DIMENSION,
  MAX_VARIANT_BYTES,
  type ProductImageMeta,
  parseBoundedMultipartFormData,
  productImageMetaSchema,
  variantHeightForWidth,
} from '@atelier/shared';

export const MAX_IMAGE_UPLOAD_BYTES = MAX_VARIANT_BYTES * MAX_IMAGE_VARIANTS + 512 * 1024;

export interface UploadFieldIssue {
  path: string;
  message: string;
}

export interface UploadFailure {
  ok: false;
  status: 400 | 413 | 415 | 422;
  error: string;
  fieldErrors?: UploadFieldIssue[];
}

export interface ParsedUploadForm {
  ok: true;
  form: FormData;
}

export interface ValidatedUploadVariant {
  width: number;
  bytes: Uint8Array;
}

export interface ValidatedProductImageUpload {
  ok: true;
  meta: ProductImageMeta;
  uploads: ValidatedUploadVariant[];
}

function zodFieldIssues(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): UploadFieldIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || 'form',
    message: issue.message,
  }));
}

export async function parseImageUploadForm(
  request: Request,
  limit = MAX_IMAGE_UPLOAD_BYTES,
): Promise<ParsedUploadForm | UploadFailure> {
  const parsed = await parseBoundedMultipartFormData(request, limit);
  if (parsed.ok) return parsed;
  if (parsed.code === 'unsupported_content_type') {
    return {
      ok: false,
      status: 415,
      error: 'El contenido de la subida debe ser multipart/form-data',
    };
  }
  if (parsed.code === 'too_large') {
    return { ok: false, status: 413, error: 'La subida supera el tamaño máximo permitido' };
  }
  return { ok: false, status: 400, error: 'Formato de subida inválido' };
}

export async function validateImageUpload(
  form: FormData,
  options: { requireAltText?: boolean } = {},
): Promise<ValidatedProductImageUpload | UploadFailure> {
  const entries = [...form.entries()];
  const metaEntries = entries.filter(([key]) => key === 'meta');
  if (metaEntries.length !== 1) {
    return { ok: false, status: 400, error: 'Faltan los metadatos de la imagen' };
  }
  const metaRaw = metaEntries[0]?.[1];
  if (typeof metaRaw !== 'string') {
    return { ok: false, status: 400, error: 'Faltan los metadatos de la imagen' };
  }

  let metaJson: unknown;
  try {
    metaJson = JSON.parse(metaRaw);
  } catch {
    return { ok: false, status: 400, error: 'Los metadatos de la imagen no son JSON válido' };
  }
  const metaResult = productImageMetaSchema.safeParse(metaJson);
  if (!metaResult.success) {
    return {
      ok: false,
      status: 422,
      error: 'Metadatos de imagen inválidos',
      fieldErrors: zodFieldIssues(metaResult.error),
    };
  }
  const meta = metaResult.data;
  if (options.requireAltText && meta.altText.length === 0) {
    return {
      ok: false,
      status: 422,
      error: 'El texto alternativo es obligatorio para las imágenes de contenido',
      fieldErrors: [
        { path: 'altText', message: 'Describe qué muestra la imagen (texto alternativo)' },
      ],
    };
  }
  const widths = meta.variantWidths;
  const files = new Map<number, File>();
  for (const [key, value] of entries) {
    if (key === 'meta') continue;
    const match = /^variant-(\d+)$/.exec(key);
    if (!match) return { ok: false, status: 400, error: 'Campo de archivo no permitido' };
    if (typeof value === 'string') {
      return { ok: false, status: 400, error: 'Archivo de imagen inválido' };
    }
    const width = Number(match[1]);
    if (!widths.includes(width)) {
      return { ok: false, status: 422, error: 'Variante no declarada en los metadatos' };
    }
    if (files.has(width)) return { ok: false, status: 400, error: 'Variante duplicada' };
    files.set(width, value);
  }
  if (files.size !== widths.length) {
    return { ok: false, status: 422, error: 'Faltan variantes de imagen' };
  }

  const expectedFormat = meta.format === 'webp' ? 'webp' : 'jpeg';
  const uploads: ValidatedUploadVariant[] = [];
  for (const width of widths) {
    const file = files.get(width);
    if (!file) return { ok: false, status: 422, error: 'Falta una variante de imagen' };
    if (file.size <= 0 || file.size > MAX_VARIANT_BYTES) {
      return { ok: false, status: 413, error: 'Cada variante debe pesar como máximo 5 MB' };
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return { ok: false, status: 400, error: 'Archivo de imagen inválido' };
    }
    if (bytes.byteLength <= 0 || bytes.byteLength > MAX_VARIANT_BYTES) {
      return { ok: false, status: 413, error: 'Cada variante debe pesar como máximo 5 MB' };
    }
    const header = inspectImageHeader(bytes);
    if (!header) {
      return { ok: false, status: 422, error: 'El contenido de la imagen no es válido' };
    }
    if (header.format !== expectedFormat) {
      return {
        ok: false,
        status: 422,
        error: 'El contenido de la imagen no coincide con el formato declarado',
      };
    }
    const expectedHeight = variantHeightForWidth(meta.width, meta.height, width);
    if (
      header.width !== width ||
      header.height !== expectedHeight ||
      header.height > MAX_SOURCE_DIMENSION
    ) {
      return {
        ok: false,
        status: 422,
        error: 'Las dimensiones de la imagen no coinciden con los metadatos declarados',
      };
    }
    uploads.push({ width, bytes });
  }
  return { ok: true, meta, uploads };
}

export function validateProductImageUpload(
  form: FormData,
): Promise<ValidatedProductImageUpload | UploadFailure> {
  return validateImageUpload(form);
}

export function validateContentImageUpload(
  form: FormData,
): Promise<ValidatedProductImageUpload | UploadFailure> {
  return validateImageUpload(form, { requireAltText: true });
}
