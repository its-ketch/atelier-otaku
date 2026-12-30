import { slugify, uniqueSlug } from './slug.ts';
import { z } from './zod.ts';

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio')
  .max(60, 'El nombre no puede superar los 60 caracteres');

export const categoryCreateInputSchema = z.object({ name: categoryNameSchema }).strict();

export const categoryUpdateInputSchema = z.object({ name: categoryNameSchema }).strict();

export const categoryOrderInputSchema = z
  .object({
    categoryIds: z
      .array(z.uuid())
      .max(200)
      .refine((ids) => new Set(ids).size === ids.length, 'No se pueden repetir categorías'),
  })
  .strict();

export const contentImageAltSchema = z
  .object({
    altText: z
      .string()
      .trim()
      .min(1, 'El texto alternativo es obligatorio para las imágenes de contenido')
      .max(300),
  })
  .strict();

export type CategoryCreateInput = z.infer<typeof categoryCreateInputSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateInputSchema>;
export type CategoryOrderInput = z.infer<typeof categoryOrderInputSchema>;
export type ContentImageAltInput = z.infer<typeof contentImageAltSchema>;

export function generateUniqueCategorySlug(name: string, existing: Iterable<string>): string {
  return uniqueSlug(slugify(name) || 'categoria', existing);
}
