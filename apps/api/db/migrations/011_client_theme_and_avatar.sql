-- Migration 011: Client Personal Theme Accent Color Preference
-- Allows clients to optionally customize their in-app accent theme while defaulting to their trainer's studio branding.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS theme_color_hex TEXT;
