import { CATALOG_IMAGE_TARGET_WIDTHS, type ImageFormat, MAX_IMAGE_VARIANTS } from './constants.ts';

export function computeVariantWidths(sourceWidth: number): number[] {
  if (!Number.isFinite(sourceWidth) || sourceWidth < 1) {
    throw new RangeError('sourceWidth must be a positive number');
  }
  const source = Math.round(sourceWidth);
  const belowSource: number[] = CATALOG_IMAGE_TARGET_WIDTHS.filter((width) => width < source);
  const widths: number[] = [...belowSource];
  const largestTarget = CATALOG_IMAGE_TARGET_WIDTHS[CATALOG_IMAGE_TARGET_WIDTHS.length - 1] ?? 1600;
  if (source <= largestTarget || belowSource.length === 0) {
    widths.push(source);
  }
  const uniqueSorted = [...new Set(widths)].sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return [source];
  return uniqueSorted.slice(-MAX_IMAGE_VARIANTS);
}

export function imageExtension(format: ImageFormat): 'webp' | 'jpg' {
  return format === 'webp' ? 'webp' : 'jpg';
}

export function imageVariantKey(baseKey: string, width: number, format: ImageFormat): string {
  return `${baseKey}/${width}.${imageExtension(format)}`;
}

export function productImageBaseKey(productId: string, imageId: string): string {
  return `products/${productId}/${imageId}`;
}

export function contentImageBaseKey(imageId: string): string {
  return `content/${imageId}`;
}

export type DetectedImageType = 'jpeg' | 'png' | 'webp';

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[offset + index] !== signature[index]) return false;
  }
  return true;
}

export function detectImageType(bytes: Uint8Array): DetectedImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'webp';
  }
  return null;
}

export function mimeTypeForImage(type: DetectedImageType): string {
  switch (type) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
  }
}

export function variantHeightForWidth(
  sourceWidth: number,
  sourceHeight: number,
  width: number,
): number {
  if (
    !Number.isSafeInteger(sourceWidth) ||
    sourceWidth < 1 ||
    !Number.isSafeInteger(sourceHeight) ||
    sourceHeight < 1 ||
    !Number.isSafeInteger(width) ||
    width < 1
  ) {
    throw new RangeError('Image dimensions and variant width must be positive integers');
  }
  return Math.max(1, Math.round((sourceHeight / sourceWidth) * width));
}

export interface ImageHeaderInfo {
  format: DetectedImageType;
  width: number;
  height: number;
}

function readUint16BE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readUint16LE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readUint24LE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 3 > bytes.length) return null;
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function readUint32BE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  return (
    ((bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function matchesAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset < 0 || offset + text.length > bytes.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function validDimensions(width: number | null, height: number | null) {
  if (width === null || height === null || width < 1 || height < 1) return null;
  return { width, height };
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset] ?? 0;
    offset += 1;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) return null;
    const segmentLength = readUint16BE(bytes, offset);
    if (segmentLength === null || segmentLength < 2 || offset + segmentLength > bytes.length) {
      return null;
    }
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      if (segmentLength < 8) return null;
      return validDimensions(readUint16BE(bytes, offset + 5), readUint16BE(bytes, offset + 3));
    }
    offset += segmentLength;
  }
  return null;
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 29) return null;
  if (readUint32BE(bytes, 8) !== 13 || !matchesAscii(bytes, 12, 'IHDR')) return null;
  return validDimensions(readUint32BE(bytes, 16), readUint32BE(bytes, 20));
}

function webpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 20) return null;
  const chunkSize = readUint32LE(bytes, 16);
  if (chunkSize === null) return null;
  if (matchesAscii(bytes, 12, 'VP8 ')) {
    if (chunkSize < 10 || bytes.length < 30) return null;
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = readUint16LE(bytes, 26);
    const height = readUint16LE(bytes, 28);
    if (width === null || height === null) return null;
    return validDimensions(width & 0x3fff, height & 0x3fff);
  }
  if (matchesAscii(bytes, 12, 'VP8L')) {
    if (chunkSize < 5 || bytes.length < 25 || bytes[20] !== 0x2f) return null;
    const bits = readUint32LE(bytes, 21);
    if (bits === null) return null;
    return validDimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  if (matchesAscii(bytes, 12, 'VP8X')) {
    if (chunkSize < 10 || bytes.length < 30) return null;
    const width = readUint24LE(bytes, 24);
    const height = readUint24LE(bytes, 27);
    if (width === null || height === null) return null;
    return validDimensions(width + 1, height + 1);
  }
  return null;
}

export function inspectImageHeader(bytes: Uint8Array): ImageHeaderInfo | null {
  const format = detectImageType(bytes);
  if (!format) return null;
  const dimensions =
    format === 'jpeg'
      ? jpegDimensions(bytes)
      : format === 'png'
        ? pngDimensions(bytes)
        : webpDimensions(bytes);
  if (!dimensions) return null;
  return { format, ...dimensions };
}
