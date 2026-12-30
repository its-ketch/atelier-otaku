PRAGMA foreign_keys = ON;

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  availability TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'reserved', 'sold')),
  is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  wallapop_url TEXT,
  instagram_url TEXT,
  materials TEXT,
  dimensions TEXT,
  care TEXT,
  published_at TEXT,
  sold_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX products_status_availability_idx ON products(status, availability);
CREATE INDEX products_category_id_idx ON products(category_id);
CREATE INDEX products_is_featured_idx ON products(is_featured);
CREATE INDEX products_updated_at_idx ON products(updated_at);

CREATE TABLE product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  base_key TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL CHECK (format IN ('webp', 'jpeg')),
  variant_widths_json TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX product_images_product_position_idx ON product_images(product_id, position);

CREATE TABLE content_images (
  id TEXT PRIMARY KEY,
  base_key TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL CHECK (format IN ('webp', 'jpeg')),
  variant_widths_json TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE site_content (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE commission_requests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  contact_type TEXT NOT NULL CHECK (contact_type IN ('email', 'instagram')),
  message TEXT NOT NULL,
  budget TEXT,
  reference_image_key TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'replied', 'archived')),
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX commission_requests_status_created_idx ON commission_requests(status, created_at);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX audit_log_created_at_idx ON audit_log(created_at);

CREATE TABLE publish_events (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  snapshot_key TEXT NOT NULL,
  snapshot_revision TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested', 'hook_failed', 'confirmed')),
  confirmed_at TEXT,
  note TEXT
);

CREATE INDEX publish_events_requested_at_idx ON publish_events(requested_at);
