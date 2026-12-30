export const PRODUCT_STATUSES = ['draft', 'published', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const AVAILABILITIES = ['available', 'reserved', 'sold'] as const;
export type Availability = (typeof AVAILABILITIES)[number];

export const IMAGE_FORMATS = ['webp', 'jpeg'] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export const SNAPSHOT_SCHEMA_VERSION = 1;

export const CATALOG_IMAGE_TARGET_WIDTHS = [480, 960, 1600] as const;

export const MAX_PRODUCT_IMAGES = 8;
export const MAX_IMAGE_VARIANTS = 3;
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
export const MAX_VARIANT_BYTES = 5 * 1024 * 1024;
export const MAX_SOURCE_DIMENSION = 8000;
export const MAX_COMMISSION_IMAGE_BYTES = 5 * 1024 * 1024;

export const RESERVED_PRODUCT_SLUGS = ['categoria', 'estado'] as const;

export const SITE_CONTENT_KEYS = [
  'hero',
  'about',
  'commission',
  'social_links',
  'announcement',
] as const;
export type SiteContentKey = (typeof SITE_CONTENT_KEYS)[number];
