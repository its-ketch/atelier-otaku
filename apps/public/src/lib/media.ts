import { type ImageFormat, imageVariantKey } from '@atelier/shared';

export interface ImageLike {
  baseKey: string;
  format: ImageFormat;
  variantWidths: number[];
  width: number | null;
  height: number | null;
}

export function getMediaBaseUrl(): string {
  if (process.env.PUBLIC_MEDIA_BASE_URL) {
    return process.env.PUBLIC_MEDIA_BASE_URL.replace(/\/+$/, '');
  }
  return import.meta.env.DEV ? 'http://127.0.0.1:8787/dev/media' : 'https://media.atelierotaku.es';
}

export function imageUrl(image: ImageLike, width?: number): string {
  const widths = [...image.variantWidths].sort((a, b) => a - b);
  const chosen = width && widths.includes(width) ? width : (widths[widths.length - 1] ?? 480);
  return `${getMediaBaseUrl()}/${imageVariantKey(image.baseKey, chosen, image.format)}`;
}

export function imageSrcset(image: ImageLike): string {
  return [...image.variantWidths]
    .sort((a, b) => a - b)
    .map((width) => `${imageUrl(image, width)} ${width}w`)
    .join(', ');
}

export function imageDimensions(image: ImageLike): { width: number; height: number } {
  const widths = [...image.variantWidths].sort((a, b) => a - b);
  const width = image.width ?? widths[widths.length - 1] ?? 480;
  const height = image.height ?? width;
  return { width, height };
}
