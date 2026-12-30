import type { WallapopPreview } from '@atelier/shared';

export interface WallapopFillableFields {
  title: string;
  description: string;
  price: string;
  categoryId: string;
  wallapopUrl: string;
}

export type WallapopFillKey = keyof WallapopFillableFields;

export const WALLAPOP_FILL_LABELS: Record<WallapopFillKey, string> = {
  title: 'Título',
  description: 'Descripción',
  price: 'Precio',
  categoryId: 'Categoría',
  wallapopUrl: 'URL de Wallapop',
};

const FILL_KEYS: readonly WallapopFillKey[] = [
  'title',
  'description',
  'price',
  'categoryId',
  'wallapopUrl',
];

export interface WallapopFillPlan {
  values: Partial<Record<WallapopFillKey, string>>;
  emptyKeys: WallapopFillKey[];
  conflictKeys: WallapopFillKey[];
}

export function formatPriceCentsInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function planWallapopFill(
  current: WallapopFillableFields,
  preview: WallapopPreview,
  categories: readonly { id: string; slug: string }[],
  options: { treatCategoryAsEmpty?: boolean } = {},
): WallapopFillPlan {
  const values: Partial<Record<WallapopFillKey, string>> = {};
  const title = preview.title.trim();
  if (title) values.title = title;
  const description = preview.description.trim();
  if (description) values.description = description;
  if (Number.isInteger(preview.priceCents) && preview.priceCents > 0) {
    values.price = formatPriceCentsInput(preview.priceCents);
  }
  const category = categories.find((item) => item.slug === preview.categoryHintSlug);
  if (category) values.categoryId = category.id;
  if (preview.wallapopUrl) values.wallapopUrl = preview.wallapopUrl;

  const emptyKeys: WallapopFillKey[] = [];
  const conflictKeys: WallapopFillKey[] = [];
  for (const key of FILL_KEYS) {
    const next = values[key];
    if (!next) continue;
    const previous = current[key].trim();
    if (previous === next) continue;
    if (previous === '' || (key === 'categoryId' && options.treatCategoryAsEmpty === true)) {
      emptyKeys.push(key);
    } else {
      conflictKeys.push(key);
    }
  }
  return { values, emptyKeys, conflictKeys };
}

export function applyWallapopFill<T extends WallapopFillableFields>(
  fields: T,
  plan: WallapopFillPlan,
  mode: 'empty' | 'all',
): T {
  const keys = mode === 'all' ? [...plan.emptyKeys, ...plan.conflictKeys] : plan.emptyKeys;
  const changes: Partial<Record<WallapopFillKey, string>> = {};
  for (const key of keys) {
    const value = plan.values[key];
    if (value !== undefined) changes[key] = value;
  }
  return { ...fields, ...changes };
}
