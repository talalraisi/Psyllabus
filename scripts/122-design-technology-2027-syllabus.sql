-- Design Technology SL/HL, checked against the guide for the course first
-- examined in 2027 (the one current Grade 12s sit), whose subtopics are
-- marked "(HL only)" where they are.
--
-- HL only in the guide but in the SL course here, so removed from SL (SL
-- questions retired) and HL only: manufacturing techniques (A4.1: forming,
-- machining and casting, additive manufacturing, finishing), production
-- systems (B4.1: craft to mass production, scale of production, lean),
-- life-cycle analysis (C3.2).
-- Not in the 2027 course, removed (questions retired): classic design,
-- design movements, technology push and market pull, invention and
-- diffusion, intellectual property, bringing a product to market.
-- Added at HL (questions to follow): structural, mechanical and electronic
-- systems (A3.2-A3.4, B3.2-B3.4), beyond usability (C1.3), design for
-- manufacture strategies (C4.1).
--
-- Safe to run twice.

BEGIN;

-- Helpers for this migration only (pg_temp: gone when the connection closes).

-- Retire the verified questions of one subtopic, or only those whose stem
-- matches a pattern. Never deletes a question.
CREATE OR REPLACE FUNCTION pg_temp.retire(subj text, sub text, note text, pattern text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $f$
  UPDATE questions
     SET verified = false,
         retired_at = COALESCE(retired_at, now()),
         recheck_note = note
   WHERE subject = subj AND subtopic = sub AND verified
     AND (pattern IS NULL OR stem ~* pattern);
$f$;

-- Remove a subtopic that is not in the course, retiring its questions first.
CREATE OR REPLACE FUNCTION pg_temp.drop_row(subj text, sub text, note text)
RETURNS void LANGUAGE sql AS $f$
  SELECT pg_temp.retire(subj, sub, note);
  DELETE FROM syllabus_content WHERE subject = subj AND subtopic = sub;
$f$;

-- Rename a subtopic everywhere it is used. A user's progress, or a lesson,
-- that already exists under the new name is kept rather than overwritten.
CREATE OR REPLACE FUNCTION pg_temp.rename(subj text, old_sub text, new_sub text)
RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  IF EXISTS (SELECT 1 FROM syllabus_content WHERE subject = subj AND subtopic = new_sub) THEN
    DELETE FROM syllabus_content WHERE subject = subj AND subtopic = old_sub;
  ELSE
    UPDATE syllabus_content SET subtopic = new_sub WHERE subject = subj AND subtopic = old_sub;
  END IF;
  UPDATE questions       SET subtopic = new_sub WHERE subject = subj AND subtopic = old_sub;
  UPDATE mastery_credits SET subtopic = new_sub WHERE subject = subj AND subtopic = old_sub;
  UPDATE quiz_attempts   SET subtopic = new_sub WHERE subject = subj AND subtopic = old_sub;
  UPDATE flashcards      SET subtopic = new_sub WHERE subject = subj AND subtopic = old_sub;
  UPDATE progress p SET subtopic = new_sub
   WHERE p.subject = subj AND p.subtopic = old_sub
     AND NOT EXISTS (SELECT 1 FROM progress x WHERE x.user_id = p.user_id AND x.subject = subj AND x.subtopic = new_sub);
  UPDATE lessons l SET subtopic = new_sub
   WHERE l.subject = subj AND l.subtopic = old_sub
     AND NOT EXISTS (SELECT 1 FROM lessons x WHERE x.subject = subj AND x.subtopic = new_sub);
END $f$;

-- Set the level flags of a subtopic: hl_only (AHL only) or hl_extension
-- (both levels, taken further at HL). Never both.
CREATE OR REPLACE FUNCTION pg_temp.flags(subj text, sub text, only_hl boolean, ext boolean)
RETURNS void LANGUAGE sql AS $f$
  UPDATE syllabus_content SET hl_only = only_hl, hl_extension = ext
   WHERE subject = subj AND subtopic = sub;
$f$;

-- Add a subtopic straight after another one (its topic, unit and code are
-- taken from that row unless given), moving later positions down by one.
-- Does nothing if the subtopic is already there.
CREATE OR REPLACE FUNCTION pg_temp.add_after(subj text, after_sub text, new_sub text, only_hl boolean,
                                             new_topic text DEFAULT NULL, new_unit text DEFAULT NULL, new_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  a syllabus_content%ROWTYPE;
BEGIN
  IF EXISTS (SELECT 1 FROM syllabus_content WHERE subject = subj AND subtopic = new_sub) THEN
    RETURN;
  END IF;
  SELECT * INTO a FROM syllabus_content WHERE subject = subj AND subtopic = after_sub;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'add_after: % has no subtopic %', subj, after_sub;
  END IF;
  UPDATE syllabus_content SET position = position + 1 WHERE subject = subj AND position > a.position;
  INSERT INTO syllabus_content (curriculum, subject, topic, unit, code, subtopic, position, hl_only, hl_extension)
  VALUES (a.curriculum, subj, COALESCE(new_topic, a.topic), COALESCE(new_unit, a.unit), COALESCE(new_code, a.code),
          new_sub, a.position + 1, only_hl, false);
END $f$;

-- Move the questions of one subtopic whose stem matches a pattern to another
-- subtopic of the same subject.
CREATE OR REPLACE FUNCTION pg_temp.move_questions(subj text, from_sub text, to_sub text, pattern text)
RETURNS void LANGUAGE sql AS $f$
  UPDATE questions q
     SET subtopic = to_sub,
         topic = (SELECT topic FROM syllabus_content WHERE subject = subj AND subtopic = to_sub)
   WHERE q.subject = subj AND q.subtopic = from_sub AND q.stem ~* pattern;
$f$;

SELECT pg_temp.drop_row(s, sub, 'Not in the 2027 Design Technology course (122)')
  FROM unnest(ARRAY['Design Technology SL', 'Design Technology HL']) s,
       unnest(ARRAY['Characteristics of classic design', 'Design movements and their influence', 'Technology push and market pull',
                    'Invention, innovation and diffusion', 'Intellectual property: patents, copyright, trademarks',
                    'Strategies for bringing a product to market']) sub;

SELECT pg_temp.drop_row('Design Technology SL', sub, 'HL only in the 2027 Design Technology course (122)'),
       pg_temp.flags('Design Technology HL', sub, true, false)
  FROM unnest(ARRAY['Life-cycle analysis of a product', 'Forming, shaping and joining', 'Machining, casting and moulding',
                    'Additive manufacturing', 'Finishing processes and surface treatment',
                    'Craft, mechanised, automated and mass production', 'Scale of production and unit cost',
                    'Lean production and quality management']) sub;

SELECT pg_temp.add_after('Design Technology HL', a, n, true)
  FROM (VALUES (1, 'Ceramics, glass and smart materials', 'Structural systems: forces, stress, strain and Young''s modulus'),
               (2, 'Structural systems: forces, stress, strain and Young''s modulus', 'Mechanical systems: levers, linkages, gears and mechanical advantage'),
               (3, 'Mechanical systems: levers, linkages, gears and mechanical advantage', 'Electronic systems: analogue and digital circuits and components'),
               (4, 'Evaluating a product with real users', 'Beyond usability: pleasure and emotional response'),
               (5, 'Automation, robotics and smart manufacturing', 'Design for manufacture: assembly, process and disassembly')) v(i, a, n)
 ORDER BY i;

COMMIT;
