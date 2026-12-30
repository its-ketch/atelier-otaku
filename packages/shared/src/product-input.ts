import {
  AVAILABILITIES,
  CATALOG_IMAGE_TARGET_WIDTHS,
  MAX_IMAGE_VARIANTS,
  MAX_PRODUCT_IMAGES,
  MAX_SOURCE_DIMENSION,
  PRODUCT_STATUSES,
} from './constants.ts';
import { computeVariantWidths } from './images.ts';
import { isValidSlug } from './slug.ts';
import { imageFormatSchema, variantWidthsSchema } from './snapshot.ts';
import { instagramUrlSchema, wallapopUrlSchema } from './urls.ts';
import { z } from './zod.ts';

const MAX_PRICE_CENTS = 100_000_000;
const MAX_VARIANT_WIDTH =
  CATALOG_IMAGE_TARGET_WIDTHS[CATALOG_IMAGE_TARGET_WIDTHS.length - 1] ?? 1600;

function emptyStringToNull(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

const optionalText = (max: number) =>
  z.preprocess(emptyStringToNull, z.string().max(max).nullable());

const nullableAllowedUrl = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyStringToNull, schema.nullable());

const slugSchema = z.preprocess(
  emptyStringToNull,
  z
    .string()
    .max(80)
    .refine(isValidSlug, 'El slug solo puede usar minúsculas, números y guiones')
    .nullable(),
);

const productFieldsShape = {
  title: z.string().trim().min(1, 'El título es obligatorio').max(140),
  slug: slugSchema.optional(),
  description: z.string().trim().max(5000),
  priceCents: z
    .number()
    .int('El precio debe expresarse en céntimos enteros')
    .min(0, 'El precio no puede ser negativo')
    .max(MAX_PRICE_CENTS, 'El precio es demasiado alto'),
  categoryId: z.uuid('Selecciona una categoría válida'),
  availability: z.enum(AVAILABILITIES),
  isFeatured: z.boolean(),
  wallapopUrl: nullableAllowedUrl(wallapopUrlSchema),
  instagramUrl: nullableAllowedUrl(instagramUrlSchema),
  materials: optionalText(2000),
  dimensions: optionalText(1000),
  care: optionalText(2000),
};

export const productCreateInputSchema = z.object(productFieldsShape).strict();

export const productUpdateInputSchema = z
  .object({
    ...productFieldsShape,
    status: z.enum(PRODUCT_STATUSES),
  })
  .partial()
  .strict();

export type ProductCreateInput = z.infer<typeof productCreateInputSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateInputSchema>;

export const productImageMetaSchema = z
  .object({
    altText: z.string().trim().max(300).default(''),
    format: imageFormatSchema,
    variantWidths: variantWidthsSchema.refine(
      (widths) => widths.every((width) => width <= MAX_VARIANT_WIDTH),
      'Los anchos de variante superan el máximo permitido',
    ),
    width: z.number().int().positive().max(MAX_SOURCE_DIMENSION),
    height: z.number().int().positive().max(MAX_SOURCE_DIMENSION),
  })
  .strict()
  .superRefine((meta, ctx) => {
    if (!Number.isInteger(meta.width) || meta.width < 1) return;
    const expected = computeVariantWidths(meta.width);
    if (
      expected.length !== meta.variantWidths.length ||
      expected.some((width, index) => width !== meta.variantWidths[index])
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['variantWidths'],
        message: 'Los anchos de variante no corresponden al tamaño original',
      });
    }
  });

export const productImageAltSchema = z
  .object({
    altText: z.string().trim().max(300),
  })
  .strict();

export const productImageOrderSchema = z
  .object({
    imageIds: z
      .array(z.uuid())
      .max(MAX_PRODUCT_IMAGES)
      .refine((ids) => new Set(ids).size === ids.length, 'No se pueden repetir imágenes'),
  })
  .strict();

export type ProductImageMeta = z.infer<typeof productImageMetaSchema>;
export type ProductImageAltInput = z.infer<typeof productImageAltSchema>;
export type ProductImageOrderInput = z.infer<typeof productImageOrderSchema>;

export interface ProductPublishIssue {
  path: string;
  message: string;
}

export interface ProductPublishCandidate {
  title: string;
  priceCents: number;
  categoryId: string;
  wallapopUrl: string | null;
  instagramUrl: string | null;
}

export function productPublishIssues(
  product: ProductPublishCandidate,
  options: { categoryExists: boolean; imageCount: number },
): ProductPublishIssue[] {
  const issues: ProductPublishIssue[] = [];
  const title = product.title.trim();
  if (title.length === 0 || title.length > 140) {
    issues.push({ path: 'title', message: 'El título es obligatorio (máximo 140 caracteres)' });
  }
  if (!Number.isInteger(product.priceCents) || product.priceCents <= 0) {
    issues.push({ path: 'priceCents', message: 'El precio debe ser mayor que 0 para publicar' });
  }
  if (!options.categoryExists) {
    issues.push({ path: 'categoryId', message: 'La categoría no existe' });
  }
  if (options.imageCount < 1) {
    issues.push({ path: 'images', message: 'Añade al menos una imagen para publicar' });
  }
  if (options.imageCount > MAX_PRODUCT_IMAGES) {
    issues.push({
      path: 'images',
      message: `Una pieza no puede tener más de ${MAX_PRODUCT_IMAGES} imágenes`,
    });
  }
  if (product.wallapopUrl !== null && !wallapopUrlSchema.safeParse(product.wallapopUrl).success) {
    issues.push({ path: 'wallapopUrl', message: 'La URL de Wallapop no es válida' });
  }
  if (
    product.instagramUrl !== null &&
    !instagramUrlSchema.safeParse(product.instagramUrl).success
  ) {
    issues.push({ path: 'instagramUrl', message: 'La URL de Instagram no es válida' });
  }
  return issues;
}

export const PRODUCT_IMAGE_LIMITS = {
  maxImages: MAX_PRODUCT_IMAGES,
  maxVariants: MAX_IMAGE_VARIANTS,
  maxVariantWidth: MAX_VARIANT_WIDTH,
  maxSourceDimension: MAX_SOURCE_DIMENSION,
} as const;
