-- Subjects whose level the student does not know yet ("Not sure" when
-- choosing subjects). They are filed under the HL course, which holds all of
-- SL plus the HL-only parts (marked), and shown without SL or HL: the whole
-- subject. A list of the subject names, e.g. ["Biology HL"].
--
-- Safe to run twice.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS undecided_levels jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_undecided_levels_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_undecided_levels_check
  CHECK (jsonb_typeof(undecided_levels) = 'array' AND jsonb_array_length(undecided_levels) <= 12);
