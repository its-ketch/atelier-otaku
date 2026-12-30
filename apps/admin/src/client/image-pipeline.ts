import {
  computeVariantWidths,
  detectImageType,
  type ImageFormat,
  MAX_SOURCE_BYTES,
  MAX_SOURCE_DIMENSION,
  MAX_VARIANT_BYTES,
  variantHeightForWidth,
} from '@atelier/shared';

export class ImageProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageProcessingError';
  }
}

export interface ProcessedVariant {
  width: number;
  blob: Blob;
}

export interface ProcessedImage {
  fileName: string;
  previewUrl: string;
  format: ImageFormat;
  variantWidths: number[];
  width: number;
  height: number;
  variants: ProcessedVariant[];
}

type DrawableCanvas = OffscreenCanvas | HTMLCanvasElement;
type Canvas2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type DecodedImage = ImageBitmap | HTMLImageElement;

interface DrawCanvas {
  canvas: DrawableCanvas;
  context: Canvas2DContext;
}

function createDrawCanvas(width: number, height: number): DrawCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (context && typeof canvas.convertToBlob === 'function') {
        return { canvas, context };
      }
    } catch {
      // Fall through to a regular canvas.
    }
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context) return { canvas, context };
  }
  throw new ImageProcessingError('No se pudo preparar la imagen en este navegador.');
}

async function encodeCanvas(
  canvas: DrawableCanvas,
  type: string,
  quality: number,
): Promise<Blob | null> {
  try {
    if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
      const blob = await canvas.convertToBlob({ type, quality });
      return blob.type === type ? blob : null;
    }
    const htmlCanvas = canvas as HTMLCanvasElement;
    return await new Promise<Blob | null>((resolve) => {
      htmlCanvas.toBlob(
        (blob: Blob | null) => resolve(blob && blob.type === type ? blob : null),
        type,
        quality,
      );
    });
  } catch {
    return null;
  }
}

let selectedFormat: Promise<ImageFormat> | null = null;

async function detectOutputFormat(): Promise<ImageFormat> {
  const { canvas, context } = createDrawCanvas(2, 2);
  context.fillStyle = '#000000';
  context.fillRect(0, 0, 2, 2);
  const webp = await encodeCanvas(canvas, 'image/webp', 0.8);
  if (webp) return 'webp';
  const jpeg = await encodeCanvas(canvas, 'image/jpeg', 0.8);
  if (jpeg) return 'jpeg';
  throw new ImageProcessingError(
    'Este navegador no puede preparar imágenes para subir. Prueba a actualizarlo o a usar otro navegador.',
  );
}

function selectOutputFormat(): Promise<ImageFormat> {
  if (!selectedFormat) {
    selectedFormat = detectOutputFormat().catch((error: unknown) => {
      selectedFormat = null;
      throw error;
    });
  }
  return selectedFormat;
}

async function decodeWithImageElement(file: File): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('image decode failed'));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      try {
        return await createImageBitmap(file);
      } catch {
        // Fall back to an image element below.
      }
    }
  }
  try {
    return await decodeWithImageElement(file);
  } catch {
    throw new ImageProcessingError(
      'No se pudo leer la imagen. Comprueba que no esté dañada o vuelve a seleccionarla.',
    );
  }
}

function decodedDimensions(image: DecodedImage): { width: number; height: number } {
  if ('naturalWidth' in image) {
    return {
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
    };
  }
  return { width: image.width, height: image.height };
}

function closeDecodedImage(image: DecodedImage | null): void {
  if (image && 'close' in image && typeof image.close === 'function') image.close();
}

async function encodeVariant(
  decoded: DecodedImage,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  format: ImageFormat,
): Promise<Blob> {
  const height = variantHeightForWidth(sourceWidth, sourceHeight, width);
  const { canvas, context } = createDrawCanvas(width, height);
  if (format === 'jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(decoded, 0, 0, width, height);

  const mime = format === 'webp' ? 'image/webp' : 'image/jpeg';
  const qualities = format === 'webp' ? [0.82, 0.72, 0.62] : [0.85, 0.75, 0.65];
  for (const quality of qualities) {
    const blob = await encodeCanvas(canvas, mime, quality);
    if (!blob) continue;
    if (blob.size <= MAX_VARIANT_BYTES) return blob;
  }
  throw new ImageProcessingError(
    `La imagen es demasiado pesada al prepararla (${Math.round(width)} px). Prueba con otra foto.`,
  );
}

export async function processImageFile(file: File): Promise<ProcessedImage> {
  if (file.size <= 0) {
    throw new ImageProcessingError('El archivo está vacío.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImageProcessingError('La imagen supera los 15 MB permitidos.');
  }
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detected = detectImageType(header);
  if (!detected) {
    throw new ImageProcessingError(
      'Formato no compatible. Usa JPEG, PNG o WebP (HEIC/HEIF, SVG y otros formatos no se aceptan).',
    );
  }

  let decoded: DecodedImage | null = null;
  try {
    decoded = await decodeImage(file);
    const { width: sourceWidth, height: sourceHeight } = decodedDimensions(decoded);
    if (sourceWidth <= 0 || sourceHeight <= 0) {
      throw new ImageProcessingError('La imagen no tiene unas dimensiones válidas.');
    }
    if (sourceWidth > MAX_SOURCE_DIMENSION || sourceHeight > MAX_SOURCE_DIMENSION) {
      throw new ImageProcessingError('La imagen es demasiado grande: el máximo es 8000 × 8000 px.');
    }
    const variantWidths = computeVariantWidths(sourceWidth);
    const format = await selectOutputFormat();
    const variants: ProcessedVariant[] = [];
    for (const width of variantWidths) {
      variants.push({
        width,
        blob: await encodeVariant(decoded, sourceWidth, sourceHeight, width, format),
      });
    }
    const largest = variants[variants.length - 1];
    if (!largest) throw new ImageProcessingError('No se pudo preparar la imagen.');
    return {
      fileName: file.name,
      previewUrl: URL.createObjectURL(largest.blob),
      format,
      variantWidths,
      width: sourceWidth,
      height: sourceHeight,
      variants,
    };
  } finally {
    closeDecodedImage(decoded);
  }
}
