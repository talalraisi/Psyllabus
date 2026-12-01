-- Notebooks: a student's own sources (notes, PDFs, photos, links), a chat that
-- answers only from them, and study material made from them (quizzes, cards,
-- lessons, guides, maps), plus notes the student keeps (kind 'note'). Everything is the student's own: every row carries
-- user_id and every table is readable and writable by its owner alone.
--
-- Sources are stored as text: a PDF or photo is read into text once, when it
-- is added, so asking about it later never sends the file again.
--
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS notebooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Untitled notebook' CHECK (char_length(title) BETWEEN 1 AND 120),
  subject text CHECK (subject IS NULL OR char_length(subject) <= 120),
  chat jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Written by Syllabi once sources are in: { summary, questions[], sources[] }.
  overview jsonb,
  emoji text CHECK (emoji IS NULL OR char_length(emoji) <= 16),
  -- A notebook starts as the open workspace and joins the list when saved.
  saved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notebook_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('pdf', 'image', 'text', 'paste', 'link')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  url text CHECK (url IS NULL OR char_length(url) <= 2000),
  content text NOT NULL CHECK (char_length(content) <= 80000),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notebook_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('quiz', 'cards', 'lesson', 'guide', 'map', 'note')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notebooks_user_idx ON notebooks (user_id, saved, updated_at DESC);
CREATE INDEX IF NOT EXISTS notebook_sources_nb_idx ON notebook_sources (notebook_id, created_at);
CREATE INDEX IF NOT EXISTS notebook_items_nb_idx ON notebook_items (notebook_id, created_at DESC);

ALTER TABLE notebooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE notebook_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE notebook_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notebooks_own ON notebooks;
CREATE POLICY notebooks_own ON notebooks FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- A source or item belongs to one of your own notebooks, not just to you.
DROP POLICY IF EXISTS notebook_sources_own ON notebook_sources;
CREATE POLICY notebook_sources_own ON notebook_sources FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM notebooks n WHERE n.id = notebook_id AND n.user_id = auth.uid()));

DROP POLICY IF EXISTS notebook_items_own ON notebook_items;
CREATE POLICY notebook_items_own ON notebook_items FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM notebooks n WHERE n.id = notebook_id AND n.user_id = auth.uid()));

-- At most 40 sources in one notebook, checked where no client can skip it.
CREATE OR REPLACE FUNCTION public.notebook_sources_cap()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (SELECT count(*) FROM notebook_sources WHERE notebook_id = NEW.notebook_id) >= 40 THEN
    RAISE EXCEPTION 'A notebook holds up to 40 sources.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS notebook_sources_cap ON notebook_sources;
CREATE TRIGGER notebook_sources_cap BEFORE INSERT ON notebook_sources
  FOR EACH ROW EXECUTE FUNCTION public.notebook_sources_cap();

-- Allowances. Reading a file into a source, asking, and making something are
-- counted apart. The worst cost is a ceiling the reservation holds to: the
-- routes cap input and output so a request cannot cost more.
--   notebook_read  Haiku, up to ~40 pages in, 16k tokens out
--   notebook_ask   Haiku, up to ~45k tokens of sources in (mostly cached), 2k out
--   notebook_make  Haiku, the same sources in, up to 8k out
--   notebook_overview  Haiku, the same sources in, 1k out: the summary,
--                  title and suggested questions written when sources change
INSERT INTO ai_limits (task, per_day, per_minute, worst_cost_micro) VALUES
  ('notebook_read', 15, 4, 30000),
  ('notebook_ask', 60, 6, 10000),
  ('notebook_make', 20, 3, 12000),
  ('notebook_overview', 30, 4, 8000)
ON CONFLICT (task) DO UPDATE
  SET per_day = EXCLUDED.per_day, per_minute = EXCLUDED.per_minute, worst_cost_micro = EXCLUDED.worst_cost_micro;
