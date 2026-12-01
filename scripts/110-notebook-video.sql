-- YouTube videos as notebook sources (lib/youtube.js): a new kind of source,
-- and its own allowance. Gemini watches the video, a frame every five
-- seconds, at most the first 40 minutes: about 92,000 tokens at the most,
-- which the worst cost below covers. Five a day per student.
--
-- Safe to run twice.

ALTER TABLE notebook_sources DROP CONSTRAINT IF EXISTS notebook_sources_kind_check;
ALTER TABLE notebook_sources ADD CONSTRAINT notebook_sources_kind_check
  CHECK (kind IN ('pdf', 'image', 'text', 'paste', 'link', 'video'));

INSERT INTO ai_limits (task, per_day, per_minute, worst_cost_micro) VALUES
  ('notebook_video', 5, 2, 90000)
ON CONFLICT (task) DO UPDATE
  SET per_day = EXCLUDED.per_day, per_minute = EXCLUDED.per_minute, worst_cost_micro = EXCLUDED.worst_cost_micro;
