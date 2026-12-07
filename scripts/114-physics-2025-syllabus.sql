-- Physics SL/HL to the course first examined in 2025.
--
-- A tester (who takes Physics) found topics from the old course. Checked line
-- by line against the 2025 guide's syllabus content:
--
--   Not in the 2025 course, removed (their questions retired, not deleted):
--     Quarks, leptons and the standard model            (SL, HL)
--     Fundamental interactions and exchange particles   (SL, HL)
--     Thin-film interference                            (HL)
--     Polarization and Malus's law                      (HL)
--     Capacitance and capacitors in circuits            (HL)
--     Capacitor charge, discharge and time constants    (HL)
--     Rectification and smoothing                       (HL)
--     Power transmission and energy losses              (HL)
--     Quantum tunnelling and the uncertainty principle  (HL)
--
--   Transformers are not in D.4 Induction: "Alternating current generators
--   and transformers" becomes "Generators and alternating emf", and its
--   transformer questions are retired.
--
--   In the 2025 course and missing, added (questions to follow):
--     Nuclear radius and nuclear density   (E.1, HL)
--     The Bohr model of hydrogen           (E.1, HL)
--     Stellar parallax and stellar radii   (E.5, SL and HL)
--
-- Progress and points already earned in removed subtopics stay on the
-- account; they simply no longer count towards the course.
--
-- Safe to run twice.

BEGIN;

-- 1. Retire the questions of subtopics that are not in the course.
UPDATE questions
   SET verified = false,
       retired_at = COALESCE(retired_at, now()),
       recheck_note = 'Not in the 2025 Physics course (114)'
 WHERE subject IN ('Physics SL', 'Physics HL')
   AND verified
   AND subtopic IN (
     'Quarks, leptons and the standard model',
     'Fundamental interactions and exchange particles',
     'Thin-film interference',
     'Polarization and Malus''s law',
     'Capacitance and capacitors in circuits',
     'Capacitor charge, discharge and time constants',
     'Rectification and smoothing',
     'Power transmission and energy losses',
     'Quantum tunnelling and the uncertainty principle'
   );

DELETE FROM syllabus_content
 WHERE subject IN ('Physics SL', 'Physics HL')
   AND subtopic IN (
     'Quarks, leptons and the standard model',
     'Fundamental interactions and exchange particles',
     'Thin-film interference',
     'Polarization and Malus''s law',
     'Capacitance and capacitors in circuits',
     'Capacitor charge, discharge and time constants',
     'Rectification and smoothing',
     'Power transmission and energy losses',
     'Quantum tunnelling and the uncertainty principle'
   );

-- 2. Generators stay; transformers go.
UPDATE questions
   SET verified = false,
       retired_at = COALESCE(retired_at, now()),
       recheck_note = 'Transformers are not in the 2025 Physics course (114)'
 WHERE subject = 'Physics HL'
   AND subtopic = 'Alternating current generators and transformers'
   AND verified
   AND stem ~* 'transformer';

UPDATE syllabus_content SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';
UPDATE questions SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';
UPDATE progress SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';
UPDATE mastery_credits SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';
UPDATE quiz_attempts SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';
UPDATE lessons SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';
UPDATE flashcards SET subtopic = 'Generators and alternating emf'
 WHERE subject = 'Physics HL' AND subtopic = 'Alternating current generators and transformers';

-- 3. What the 2025 course has and the list did not. Placed after the row
--    they belong beside; positions after it move down to make room.
DO $$
DECLARE
  at_ int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM syllabus_content WHERE subject = 'Physics HL' AND subtopic = 'Nuclear radius and nuclear density') THEN
    SELECT position INTO at_ FROM syllabus_content
     WHERE subject = 'Physics HL' AND subtopic = 'Nuclear structure, isotopes and the unified mass unit';
    UPDATE syllabus_content SET position = position + 2 WHERE subject = 'Physics HL' AND position > at_;
    INSERT INTO syllabus_content (curriculum, subject, topic, unit, code, subtopic, position, hl_only, hl_extension) VALUES
      ('IB', 'Physics HL', 'E. Nuclear and quantum physics', 'Structure of the atom', 'E.1', 'Nuclear radius and nuclear density', at_ + 1, true, false),
      ('IB', 'Physics HL', 'E. Nuclear and quantum physics', 'Structure of the atom', 'E.1', 'The Bohr model of hydrogen', at_ + 2, true, false);
  END IF;

END $$;

INSERT INTO syllabus_content (curriculum, subject, topic, unit, code, subtopic, position, hl_only, hl_extension)
SELECT 'IB', s.subject, 'E. Nuclear and quantum physics', 'Fusion and stars', 'E.5', 'Stellar parallax and stellar radii',
       (SELECT max(position) + 1 FROM syllabus_content WHERE subject = s.subject), false, false
  FROM (VALUES ('Physics SL'), ('Physics HL')) AS s(subject)
 WHERE NOT EXISTS (
   SELECT 1 FROM syllabus_content WHERE subject = s.subject AND subtopic = 'Stellar parallax and stellar radii'
 );

COMMIT;
