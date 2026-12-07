-- Visual Arts, Dance, Language A and Classical Languages, checked against
-- their guides for what differs between SL and HL.
--
-- Visual Arts (2027 course): SL students do the connections study and HL
-- students the artist project instead. The HL list had the connections
-- study too; those subtopics leave HL and their questions move to
-- "Positioning the project in a wider artistic context".
-- Dance: the dance investigation is for both levels (HL adds an in-depth
-- comparison). Its subtopics were HL only; they are untagged (the in-depth
-- one tagged "HL depth") and added to SL.
-- Language A (both courses, every language): the HL essay is HL only and
-- was missing; added.
-- Classical Languages: the HL composition in Latin or Greek, and reading a
-- second core text, are HL only and were missing; added.
-- New subtopics have no questions yet.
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

-- Visual Arts.
SELECT pg_temp.move_questions('Visual Arts HL', sub, 'Positioning the project in a wider artistic context', '.'),
       pg_temp.drop_row('Visual Arts HL', sub, 'The connections study is SL only in Visual Arts (123)')
  FROM unnest(ARRAY['Investigating links between your work and other artists', 'Analysing contexts and influences',
                    'Presenting findings as a structured study']) sub;

-- Dance.
SELECT pg_temp.flags('Dance HL', sub, false, false)
  FROM unnest(ARRAY['Researching a dance form and its practitioners', 'Relating research to your own practice',
                    'Presenting the investigation']) sub;
SELECT pg_temp.flags('Dance HL', 'Investigating a dance culture in depth', false, true);
SELECT pg_temp.add_after('Dance SL', a, n, false)
  FROM (VALUES (1, 'Comparing dance styles and traditions', 'Investigating a dance culture in depth'),
               (2, 'Investigating a dance culture in depth', 'Researching a dance form and its practitioners'),
               (3, 'Researching a dance form and its practitioners', 'Relating research to your own practice'),
               (4, 'Relating research to your own practice', 'Presenting the investigation')) v(i, a, n)
 ORDER BY i;

-- Language A: the HL essay, as its own topic at the end of each HL course.
INSERT INTO syllabus_content (curriculum, subject, topic, unit, code, subtopic, position, hl_only, hl_extension)
SELECT 'IB', s.subject, 'The HL essay', 'The HL essay', '6.1', v.sub,
       (SELECT max(position) FROM syllabus_content WHERE subject = s.subject) + v.i, true, false
  FROM (SELECT DISTINCT subject FROM syllabus_content
         WHERE curriculum = 'IB' AND subject ~ ' A: (Literature|Language & Literature) HL$') s,
       (VALUES (1, 'Choosing a line of inquiry into one work'),
               (2, 'Writing the HL essay: argument, evidence and analysis')) v(i, sub)
 WHERE NOT EXISTS (SELECT 1 FROM syllabus_content x WHERE x.subject = s.subject AND x.subtopic = v.sub)
 ORDER BY s.subject, v.i;

-- Classical Languages.
SELECT pg_temp.add_after(s, a, n, true)
  FROM unnest(ARRAY['Classical Languages: Latin HL', 'Classical Languages: Classical Greek HL']) s,
       (VALUES (1, 'Comparing passages and arguing an interpretation', 'Reading a second core text in prose or verse'),
               (2, 'Reading a second core text in prose or verse', 'The HL composition: writing original prose in the language')) v(i, a, n)
 ORDER BY s, i;

COMMIT;
