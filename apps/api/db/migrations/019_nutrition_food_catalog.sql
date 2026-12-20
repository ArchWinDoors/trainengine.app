-- Enrich foods and nutrition_logs for curated food catalog, Open Food Facts caching,
-- barcode lookup, gram/serving scaling, and fiber tracking.

ALTER TABLE foods
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS barcode TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS serving_grams NUMERIC(7,1) NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS fiber_g NUMERIC(6,1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'curated';

CREATE UNIQUE INDEX IF NOT EXISTS idx_foods_global_barcode
  ON foods (barcode)
  WHERE barcode IS NOT NULL AND trainer_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_foods_search_text
  ON foods (LOWER(name), LOWER(COALESCE(brand, '')));

CREATE INDEX IF NOT EXISTS idx_foods_category
  ON foods (category);

ALTER TABLE nutrition_logs
  ADD COLUMN IF NOT EXISTS servings NUMERIC(6,2) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS serving_desc TEXT,
  ADD COLUMN IF NOT EXISTS fiber_g NUMERIC(6,1) NOT NULL DEFAULT 0;
