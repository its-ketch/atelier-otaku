import sharp from 'sharp';
import {
  computeVariantWidths,
  detectImageType,
  inspectImageHeader,
  MAX_SOURCE_BYTES,
  MAX_SOURCE_DIMENSION,
  MAX_VARIANT_BYTES,
  variantHeightForWidth,
} from '../../packages/shared/src/index.ts';

export class WallapopImageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WallapopImageError';
  }
}

const FORMAT_QUALITIES = {
  webp: [82, 72, 62],
  jpeg: [85, 75, 65],
};

function sharpOptions() {
  return {
    failOn: 'error',
    limitInputPixels: MAX_SOURCE_DIMENSION * MAX_SOURCE_DIMENSION,
  };
}

async function encodeVariant(sourceBytes, sourceWidth, sourceHeight, variantWidth, format) {
  const expectedHeight = variantHeightForWidth(sourceWidth, sourceHeight, variantWidth);
  for (const quality of FORMAT_QUALITIES[format]) {
    let pipeline = sharp(sourceBytes, sharpOptions())
      .rotate()
      .resize(variantWidth, expectedHeight, { fit: 'fill', withoutEnlargement: true });
    if (format === 'jpeg') {
      pipeline = pipeline.flatten({ background: '#ffffff' });
    }
    const bytes =
      format === 'webp'
        ? await pipeline.webp({ quality }).toBuffer()
        : await pipeline.jpeg({ quality }).toBuffer();
    if (bytes.length <= 0 || bytes.length > MAX_VARIANT_BYTES) continue;
    const header = inspectImageHeader(bytes);
    if (
      !header ||
      header.format !== format ||
      header.width !== variantWidth ||
      header.height !== expectedHeight
    ) {
      throw new WallapopImageError('La variante generada no cumple el formato esperado');
    }
    return { width: variantWidth, bytes };
  }
  throw new WallapopImageError(`La imagen es demasiado pesada al prepararla (${variantWidth} px)`);
}

export async function processImageBuffer(buffer, { altText = '' } = {}) {
  if (!(buffer instanceof Uint8Array) || buffer.byteLength === 0) {
    throw new WallapopImageError('La imagen está vacía');
  }
  const sourceBytes = Buffer.from(buffer);
  if (sourceBytes.length > MAX_SOURCE_BYTES) {
    throw new WallapopImageError('La imagen supera los 15 MB permitidos');
  }
  const detected = detectImageType(sourceBytes);
  if (!detected) {
    throw new WallapopImageError(
      'Formato no compatible. Usa JPEG, PNG o WebP (HEIC/HEIF, SVG y otros formatos no se aceptan).',
    );
  }

  let metadata;
  try {
    metadata = await sharp(sourceBytes, sharpOptions()).metadata();
  } catch {
    throw new WallapopImageError('No se pudo leer la imagen; puede estar dañada');
  }
  if (!metadata.width || !metadata.height) {
    throw new WallapopImageError('La imagen no tiene unas dimensiones válidas');
  }
  const orientation = metadata.orientation ?? 1;
  const swapped = orientation >= 5 && orientation <= 8;
  const sourceWidth = swapped ? metadata.height : metadata.width;
  const sourceHeight = swapped ? metadata.width : metadata.height;
  if (sourceWidth > MAX_SOURCE_DIMENSION || sourceHeight > MAX_SOURCE_DIMENSION) {
    throw new WallapopImageError('La imagen es demasiado grande: el máximo es 8000 × 8000 px');
  }

  const variantWidths = computeVariantWidths(sourceWidth);
  let format = 'webp';
  let variants;
  try {
    variants = [];
    for (const width of variantWidths) {
      variants.push(await encodeVariant(sourceBytes, sourceWidth, sourceHeight, width, format));
    }
  } catch (webpError) {
    try {
      format = 'jpeg';
      variants = [];
      for (const width of variantWidths) {
        variants.push(await encodeVariant(sourceBytes, sourceWidth, sourceHeight, width, format));
      }
    } catch {
      throw webpError;
    }
  }

  return {
    altText,
    format,
    variantWidths,
    width: sourceWidth,
    height: sourceHeight,
    variants,
  };
}
