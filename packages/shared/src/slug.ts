import { RESERVED_PRODUCT_SLUGS } from './constants.ts';

const MAX_SLUG_LENGTH = 80;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED = new Set<string>(RESERVED_PRODUCT_SLUGS);

export function slugify(input: string): string {
  const slug = input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
  return slug;
}

export function isValidSlug(value: string): boolean {
  return value.length > 0 && value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value);
}

export function isReservedProductSlug(value: string): boolean {
  return RESERVED.has(value);
}

export function uniqueSlug(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  const cleaned = isValidSlug(base) ? base : slugify(base) || 'pieza';

  if (!taken.has(cleaned) && !RESERVED.has(cleaned)) return cleaned;

  let suffix = 2;
  let candidate = `${cleaned}-${suffix}`;
  while (taken.has(candidate) || RESERVED.has(candidate)) {
    suffix += 1;
    candidate = `${cleaned}-${suffix}`;
  }
  return candidate;
}

export function generateUniqueProductSlug(title: string, existing: Iterable<string>): string {
  return uniqueSlug(slugify(title), existing);
}
