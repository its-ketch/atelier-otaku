import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WallapopPreview } from '@atelier/shared';
import {
  applyWallapopFill,
  formatPriceCentsInput,
  planWallapopFill,
  type WallapopFillableFields,
} from '../src/client/wallapop-fill.ts';

const CATEGORIES = [
  { id: 'cat-pendientes', slug: 'pendientes' },
  { id: 'cat-llaveros', slug: 'llaveros' },
  { id: 'cat-otros', slug: 'otros' },
];

const PREVIEW: WallapopPreview = {
  wallapopUrl: 'https://es.wallapop.com/item/pendientes-luna-123456',
  title: 'Pendientes Luna',
  description: 'Hechos a mano',
  priceCents: 1250,
  categoryHintSlug: 'llaveros',
  images: [],
};

function fields(overrides: Partial<WallapopFillableFields> = {}): WallapopFillableFields {
  return {
    title: '',
    description: '',
    price: '',
    categoryId: '',
    wallapopUrl: '',
    ...overrides,
  };
}

test('Wallapop fill plan fills only empty fields and maps the category hint', () => {
  const current = fields({ wallapopUrl: PREVIEW.wallapopUrl });
  const plan = planWallapopFill(current, PREVIEW, CATEGORIES);
  assert.deepEqual(plan.emptyKeys, ['title', 'description', 'price', 'categoryId']);
  assert.deepEqual(plan.conflictKeys, []);
  assert.equal(plan.values.categoryId, 'cat-llaveros');
  assert.equal(plan.values.price, '12,50');

  const filled = applyWallapopFill(current, plan, 'empty');
  assert.deepEqual(filled, {
    title: 'Pendientes Luna',
    description: 'Hechos a mano',
    price: '12,50',
    categoryId: 'cat-llaveros',
    wallapopUrl: PREVIEW.wallapopUrl,
  });
});

test('Wallapop fill plan keeps populated fields as conflicts unless overwrite is chosen', () => {
  const current = fields({
    title: 'Mi título',
    description: 'Hechos a mano',
    price: '20,00',
    categoryId: 'cat-pendientes',
    wallapopUrl: PREVIEW.wallapopUrl,
  });
  const plan = planWallapopFill(current, PREVIEW, CATEGORIES);
  assert.deepEqual(plan.emptyKeys, []);
  assert.deepEqual(plan.conflictKeys, ['title', 'price', 'categoryId']);

  const emptyOnly = applyWallapopFill(current, plan, 'empty');
  assert.deepEqual(emptyOnly, current);
  const overwritten = applyWallapopFill(current, plan, 'all');
  assert.deepEqual(overwritten, {
    title: 'Pendientes Luna',
    description: 'Hechos a mano',
    price: '12,50',
    categoryId: 'cat-llaveros',
    wallapopUrl: PREVIEW.wallapopUrl,
  });
});

test('Wallapop fill treats an untouched default category as fillable and skips unmatched hints', () => {
  const current = fields({ categoryId: 'cat-pendientes', wallapopUrl: PREVIEW.wallapopUrl });
  const plan = planWallapopFill(current, PREVIEW, CATEGORIES, { treatCategoryAsEmpty: true });
  assert.equal(plan.emptyKeys.includes('categoryId'), true);
  assert.equal(plan.conflictKeys.includes('categoryId'), false);

  const unknownCategory = planWallapopFill(
    fields(),
    { ...PREVIEW, categoryHintSlug: 'desconocida' },
    CATEGORIES,
  );
  assert.equal(unknownCategory.values.categoryId, undefined);
  assert.equal(formatPriceCentsInput(999), '9,99');
});
