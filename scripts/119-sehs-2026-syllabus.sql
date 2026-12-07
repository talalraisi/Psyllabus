-- Sports, Exercise and Health Science SL/HL, checked against the guide for
-- the course first examined in 2026 (its understandings, SL then
-- "additional higher level").
--
-- The list followed the older course. Not in the 2026 course, removed
-- (questions retired): supplements and doping, group dynamics, leadership,
-- ethics and inclusion, the oxygen dissociation curve, classifying skills,
-- aggression (attribution stays, as its own HL subtopic).
-- AHL in the guide but shared here, so removed from SL and HL only:
-- sliding filament theory, EPOC, micronutrients, momentum and collisions,
-- friction and drag, work and power, programme design (prescribing
-- exercise), attribution.
-- Tagged "HL depth" but SL: transfer of learning, long-term cardiovascular
-- adaptations, angular momentum.
--
-- Missing and added (questions to follow): nervous and endocrine systems,
-- homeostasis, VO2 max, benefits of being active, injury treatment and
-- concussion, motor learning models, personality and mental toughness,
-- achievement motivation, self-determination and motivational climate,
-- coping; at HL, environmental acclimatization, the gut microbiome, the
-- lactate inflection point, fatigue, anthropometry, overuse injuries, the
-- self-fulfilling prophecy, imagery.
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

SELECT pg_temp.drop_row(s, sub, 'Not in the 2026 SEHS course (119)')
  FROM unnest(ARRAY['Sports, Exercise, and Health Science SL', 'Sports, Exercise, and Health Science HL']) s,
       unnest(ARRAY['Supplements, ergogenic aids and doping', 'Group dynamics and team cohesion',
                    'Leadership and communication in teams', 'Ethics, equity and inclusion in sport',
                    'Oxygen transport and the dissociation curve', 'Classification of skills']) sub;

SELECT pg_temp.retire(s, 'Aggression and attribution in sport', 'Aggression is not in the 2026 SEHS course (119)', 'aggress')
  FROM unnest(ARRAY['Sports, Exercise, and Health Science SL', 'Sports, Exercise, and Health Science HL']) s;
SELECT pg_temp.rename(s, 'Aggression and attribution in sport', 'Attribution theory')
  FROM unnest(ARRAY['Sports, Exercise, and Health Science SL', 'Sports, Exercise, and Health Science HL']) s;

-- HL only.
SELECT pg_temp.drop_row('Sports, Exercise, and Health Science SL', sub, 'HL only in the 2026 SEHS course (119)'),
       pg_temp.flags('Sports, Exercise, and Health Science HL', sub, true, false)
  FROM unnest(ARRAY['Sliding filament theory of contraction', 'Excess post-exercise oxygen consumption',
                    'Micronutrients, vitamins and minerals', 'Momentum, impulse and collisions',
                    'Friction, drag and fluid resistance', 'Work done and energy transfer in movement',
                    'Power output and efficiency', 'Measuring mechanical work in the laboratory',
                    'Designing a training programme for a client', 'Attribution theory']) sub;

-- SL.
SELECT pg_temp.flags('Sports, Exercise, and Health Science HL', sub, false, false)
  FROM unnest(ARRAY['Transfer of learning', 'Long-term cardiovascular adaptations', 'Angular momentum and moment of inertia']) sub;

-- Missing from both levels.
SELECT pg_temp.add_after(s, a, n, false)
  FROM unnest(ARRAY['Sports, Exercise, and Health Science SL', 'Sports, Exercise, and Health Science HL']) s,
       (VALUES (1, 'Respiratory responses and adaptations to exercise', 'The nervous and endocrine systems'),
               (2, 'The nervous and endocrine systems', 'Homeostasis: temperature, blood pH and blood glucose'),
               (3, 'Interaction of energy systems during activity', 'VO2 max and the factors that affect it'),
               (4, 'Fitness testing, validity and reliability', 'Health benefits of an active lifestyle'),
               (5, 'Injury, stability and prevention', 'Treating injuries: inflammation and concussion'),
               (6, 'Information processing and decision-making', 'Models of motor learning and the psychological refractory period'),
               (7, 'Intrinsic and extrinsic motivation', 'Personality and mental toughness'),
               (8, 'Personality and mental toughness', 'Achievement motivation and goal orientation'),
               (9, 'Achievement motivation and goal orientation', 'Self-determination theory and motivational climate'),
               (10, 'Arousal, anxiety and performance theories', 'Stress and coping')) v(i, a, n)
 ORDER BY s, i;

-- Missing AHL.
SELECT pg_temp.add_after('Sports, Exercise, and Health Science HL', a, n, true)
  FROM (VALUES (1, 'Homeostasis: temperature, blood pH and blood glucose', 'Responses and acclimatization to heat, humidity and altitude'),
               (2, 'Micronutrients, vitamins and minerals', 'The gut microbiome'),
               (3, 'Anaerobic glycolysis and lactate', 'The lactate inflection point'),
               (4, 'Periodisation, recovery and overtraining', 'Fatigue and its causes'),
               (5, 'Planes and axes of movement', 'Anthropometry'),
               (6, 'Treating injuries: inflammation and concussion', 'Chronic and overuse injuries'),
               (7, 'Personality and mental toughness', 'Social learning and the self-fulfilling prophecy'),
               (8, 'Psychological skills training', 'Imagery')) v(i, a, n)
 ORDER BY i;

COMMIT;
