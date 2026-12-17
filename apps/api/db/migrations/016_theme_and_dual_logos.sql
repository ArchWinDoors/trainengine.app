-- 016_theme_and_dual_logos.sql
-- Adds Light/Dark theme configuration for trainer public websites plus separate
-- light-background logo/icon artwork slots so SVG logos look crisp on both themes.

ALTER TABLE trainer_branding
  ADD COLUMN IF NOT EXISTS logo_light_url     TEXT,
  ADD COLUMN IF NOT EXISTS icon_light_url     TEXT,
  ADD COLUMN IF NOT EXISTS website_theme      TEXT NOT NULL DEFAULT 'dark'
    CHECK (website_theme IN ('dark', 'light', 'system')),
  ADD COLUMN IF NOT EXISTS allow_theme_toggle BOOLEAN NOT NULL DEFAULT TRUE;
