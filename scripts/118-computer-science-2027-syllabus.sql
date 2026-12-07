-- Computer Science SL/HL, checked against the guide for the course first
-- examined in 2027 (the one current Grade 12s sit), statement by statement
-- including its "(HL only)" marks.
--
-- Not in the course, removed (questions retired): graphs and graph
-- traversal, utility software, insertion sort (the course has bubble and
-- selection sort; those questions are retired and the subtopic renamed).
-- HL only in the guide but shared here: translators (A1.4), the TCP/IP
-- model, inheritance and polymorphism. Removed from SL, HL only at HL.
-- SL in the guide but tagged HL or "HL depth": stacks and queues (also
-- missing from SL), Big O, normalization, 2D arrays, exception handling.
-- Shared with an HL part, tagged "HL depth": GPUs, network security, data
-- sets and features, training and evaluating models.
--
-- Missing and added (questions to follow): compression, cloud services,
-- polling and interrupts, network segmentation, schemas and ERDs, hardware
-- for machine learning, static and dynamic structures, static members; at
-- HL, control systems, types of server, alternative databases and data
-- warehouses, data preprocessing, machine learning approaches, sets.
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

SELECT pg_temp.drop_row(s, sub, 'Not in the 2027 Computer Science course (118)')
  FROM unnest(ARRAY['Computer Science SL', 'Computer Science HL']) s,
       unnest(ARRAY['Graphs and graph traversal', 'Utility software and system maintenance']) sub;

SELECT pg_temp.retire(s, 'Bubble, selection and insertion sort', 'Insertion sort is not in the 2027 Computer Science course (118)', 'insertion')
  FROM unnest(ARRAY['Computer Science SL', 'Computer Science HL']) s;
SELECT pg_temp.rename(s, 'Bubble, selection and insertion sort', 'Bubble sort and selection sort')
  FROM unnest(ARRAY['Computer Science SL', 'Computer Science HL']) s;

-- HL only.
SELECT pg_temp.drop_row('Computer Science SL', sub, 'HL only in the 2027 Computer Science course (118)'),
       pg_temp.flags('Computer Science HL', sub, true, false)
  FROM unnest(ARRAY['Translators: compilers and interpreters', 'The TCP/IP stack and internet protocols',
                    'Inheritance and polymorphism']) sub;

-- SL.
SELECT pg_temp.flags('Computer Science HL', sub, false, false)
  FROM unnest(ARRAY['Stacks and their applications', 'Queues and circular queues', 'Algorithm efficiency and Big-O complexity',
                    'Normalisation and redundancy', 'Two-dimensional arrays', 'Exception handling']) sub;
SELECT pg_temp.add_after('Computer Science SL', 'Arrays and lists', 'Stacks and their applications', false);
SELECT pg_temp.add_after('Computer Science SL', 'Stacks and their applications', 'Queues and circular queues', false);

-- Shared, taken further at HL.
SELECT pg_temp.flags('Computer Science HL', sub, false, true)
  FROM unnest(ARRAY['Network security: encryption, authentication and firewalls', 'Data sets, features and labels',
                    'Training, testing and evaluating a model']) sub;

-- Missing from both levels.
SELECT pg_temp.add_after(s, a, n, false)
  FROM unnest(ARRAY['Computer Science SL', 'Computer Science HL']) s,
       (VALUES (1, 'The CPU, registers and the fetch-execute cycle', 'The GPU and how it differs from the CPU'),
               (2, 'Primary and secondary memory', 'Compression: lossy and lossless'),
               (3, 'Compression: lossy and lossless', 'Cloud computing services'),
               (4, 'Operating systems and their functions', 'Scheduling, polling and interrupts'),
               (5, 'Network topologies', 'Network segmentation'),
               (6, 'Database concepts and database management systems', 'Schemas and entity-relationship diagrams'),
               (7, 'Supervised, unsupervised and reinforcement learning', 'Hardware for machine learning'),
               (8, 'Arrays and lists', 'Static and dynamic data structures'),
               (9, 'Encapsulation and information hiding', 'Static and non-static variables and methods')) v(i, a, n)
 ORDER BY s, i;
SELECT pg_temp.flags('Computer Science HL', 'The GPU and how it differs from the CPU', false, true);

-- Missing HL.
SELECT pg_temp.add_after('Computer Science HL', a, n, true)
  FROM (VALUES (1, 'Scheduling, polling and interrupts', 'Control systems and their uses'),
               (2, 'Client-server and peer-to-peer models', 'Types of server'),
               (3, 'Transactions, concurrency and integrity', 'Alternative databases, data warehouses and data mining'),
               (4, 'Training, testing and evaluating a model', 'Data cleaning, feature selection and dimensionality reduction'),
               (5, 'Data cleaning, feature selection and dimensionality reduction', 'Regression, classification and clustering'),
               (6, 'Regression, classification and clustering', 'Association rules, reinforcement learning and genetic algorithms'),
               (7, 'Singly and doubly linked lists', 'Sets as an abstract data type')) v(i, a, n)
 ORDER BY i;

COMMIT;
