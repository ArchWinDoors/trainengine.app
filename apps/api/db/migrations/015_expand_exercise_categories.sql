-- 015_expand_exercise_categories.sql
-- Expand exercise categories to support body-part & free-weight groupings
-- (Weights, Chest, Back, Shoulders, Arms, Legs, Glutes) alongside Strength, Core, Cardio, Mobility, Rehab.

ALTER TABLE exercises DROP CONSTRAINT IF EXISTS exercises_category_check;

ALTER TABLE exercises
  ADD CONSTRAINT exercises_category_check
  CHECK (
    category IN (
      'strength',
      'weights',
      'chest',
      'back',
      'shoulders',
      'arms',
      'legs',
      'glutes',
      'core',
      'cardio',
      'mobility',
      'rehab'
    )
  );
