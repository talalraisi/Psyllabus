-- Maths AA and AI SL/HL, checked line by line against the two 2021 guides
-- (SL x.y and AHL x.y sections).
--
-- A tester found SL topics tagged HL and AA topics in AI. What was wrong:
--
-- Analysis & Approaches
--   Tagged HL, but SL in the guide: the regression line of x on y, areas
--   between two curves, the effect of linear changes on data. All three
--   were missing from AA SL and are added there.
--   Annuities and loan repayments are AI content: the subtopic becomes
--   "Compound interest and depreciation" and the loan question is retired.
--   Variance of a discrete random variable is AHL: the SL subtopic becomes
--   "Expected value of a discrete random variable" (variance questions
--   retired at SL); at HL those questions move to a new HL subtopic.
--   HL finds areas against the y-axis as well: added to the volumes subtopic.
--
-- Applications & Interpretation
--   In AI SL but AHL in the guide, so removed from SL and tagged HL only in
--   AI HL: piecewise models, transformations of graphs, the unit circle,
--   the second derivative, kinematics. Composite functions and radians are
--   AHL: those SL subtopics are narrowed and their AHL questions retired.
--   Annuities and amortization are SL: untagged at HL, added to SL.
--   Solving systems and polynomials with technology is SL and was missing.
--   In AI HL but AA content: probability density functions and Bayes'
--   theorem (removed), implicit differentiation and integration by parts
--   (those questions retired, the subtopics renamed), planes (renamed).
--   Added at AI HL: matrix transformations, unbiased estimates and the
--   central limit theorem, hypothesis tests for a mean, proportion or
--   Poisson mean.
--   SL subtopics with an AHL part are tagged "HL depth" in the HL course.
--
-- New subtopics have no questions yet. Progress already earned in removed
-- subtopics stays on the account.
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

-- ===================== Analysis & Approaches =====================

-- Annuities and loan repayments are AI content; AA has compound interest
-- and depreciation only.
SELECT pg_temp.retire(s, 'Compound interest, depreciation and annuities',
       'Annuities and loan repayments are not in Maths AA (115)', 'repay|annuit|amorti')
  FROM unnest(ARRAY['Math Analysis & Approaches SL', 'Math Analysis & Approaches HL']) s;
SELECT pg_temp.rename(s, 'Compound interest, depreciation and annuities', 'Compound interest and depreciation')
  FROM unnest(ARRAY['Math Analysis & Approaches SL', 'Math Analysis & Approaches HL']) s;

-- The variance of a discrete random variable is AHL; SL has its expected value.
SELECT pg_temp.retire('Math Analysis & Approaches SL', 'Expected value, variance and standard deviation',
       'Variance of a discrete random variable is HL only in Maths AA (115)', 'variance|standard deviation|var ?\(');
SELECT pg_temp.rename(s, 'Expected value, variance and standard deviation', 'Expected value of a discrete random variable')
  FROM unnest(ARRAY['Math Analysis & Approaches SL', 'Math Analysis & Approaches HL']) s;
SELECT pg_temp.add_after('Math Analysis & Approaches HL', 'Expected value of a discrete random variable',
       'Variance of a discrete random variable', true);
SELECT pg_temp.move_questions('Math Analysis & Approaches HL', 'Expected value of a discrete random variable',
       'Variance of a discrete random variable', 'variance|standard deviation|var ?\(');

-- SL in the guide, tagged HL here.
SELECT pg_temp.flags('Math Analysis & Approaches HL', 'The regression line of x on y', false, false);
SELECT pg_temp.flags('Math Analysis & Approaches HL', 'Areas between two curves', false, false);
SELECT pg_temp.flags('Math Analysis & Approaches HL', 'Effect of linear transformations on data', false, false);

-- Studied at SL, taken further at HL.
SELECT pg_temp.flags('Math Analysis & Approaches HL', sub, false, true)
  FROM unnest(ARRAY['Inverse functions', 'Double-angle identities', 'Reverse chain rule and substitution',
                    'Derivatives of exponential, logarithmic and trigonometric functions']) sub;

-- HL also finds areas against the y-axis.
SELECT pg_temp.rename('Math Analysis & Approaches HL', 'Volumes of revolution',
       'Areas against the y-axis and volumes of revolution');

-- SL content the SL list was missing (questions to follow).
SELECT pg_temp.add_after('Math Analysis & Approaches SL', 'Quartiles, box plots and outliers',
       'Effect of linear transformations on data', false);
SELECT pg_temp.add_after('Math Analysis & Approaches SL', 'The regression line of y on x and prediction',
       'The regression line of x on y', false);
SELECT pg_temp.add_after('Math Analysis & Approaches SL', 'Reverse chain rule and substitution',
       'Areas between two curves', false);

-- ===================== Applications & Interpretation =====================

-- AHL in the guide, so not in AI SL: removed from SL, HL only in AI HL.
SELECT pg_temp.drop_row('Math Applications & Interpretation SL', sub, 'HL only in Maths AI (115)')
  FROM unnest(ARRAY['Piecewise models', 'Transformations of graphs in modelling', 'The unit circle and trigonometric ratios',
                    'Second derivative, concavity and points of inflection',
                    'Kinematics: displacement, velocity and acceleration']) sub;
SELECT pg_temp.flags('Math Applications & Interpretation HL', sub, true, false)
  FROM unnest(ARRAY['Piecewise models', 'Transformations of graphs in modelling', 'The unit circle and trigonometric ratios',
                    'Second derivative, concavity and points of inflection',
                    'Kinematics: displacement, velocity and acceleration']) sub;

-- Composite functions are AHL; AI SL has inverse functions only.
SELECT pg_temp.retire('Math Applications & Interpretation SL', 'Composite and inverse functions',
       'Composite functions are HL only in Maths AI (115)', 'composite|f\(g\(|g\(f\(|∘');
SELECT pg_temp.rename('Math Applications & Interpretation SL', 'Composite and inverse functions', 'Inverse functions');

-- Radians are AHL; AI SL measures arcs and sectors in degrees.
SELECT pg_temp.retire('Math Applications & Interpretation SL', 'Radian measure, arc length and sector area',
       'Radians are HL only in Maths AI (115)', 'radian');
SELECT pg_temp.rename('Math Applications & Interpretation SL', 'Radian measure, arc length and sector area',
       'Arc length and sector area');

-- Annuities and amortization are SL in AI, tagged HL here and missing from SL.
SELECT pg_temp.flags('Math Applications & Interpretation HL', 'Annuities and amortisation', false, false);
SELECT pg_temp.add_after('Math Applications & Interpretation SL', 'Depreciation and real value',
       'Annuities and amortisation', false);

-- Solving systems and polynomial equations with technology is SL, and was missing.
SELECT pg_temp.add_after(s, 'Solving exponential equations using logarithms',
       'Systems of linear equations and polynomial equations with technology', false)
  FROM unnest(ARRAY['Math Applications & Interpretation SL', 'Math Applications & Interpretation HL']) s;

-- Probability density functions and Bayes' theorem are AA, not AI.
SELECT pg_temp.drop_row('Math Applications & Interpretation HL', sub, 'Not in Maths AI, which has no ' || why || ' (115)')
  FROM (VALUES ('Continuous random variables and density functions', 'probability density functions'),
               ('Bayes'' theorem', 'Bayes'' theorem')) v(sub, why);

-- Implicit differentiation and integration by parts are AA, not AI.
SELECT pg_temp.retire('Math Applications & Interpretation HL', 'Implicit differentiation and related rates',
       'Implicit differentiation is not in Maths AI (115)', 'implicit');
SELECT pg_temp.rename('Math Applications & Interpretation HL', 'Implicit differentiation and related rates', 'Related rates of change');
SELECT pg_temp.retire('Math Applications & Interpretation HL', 'Integration by substitution and by parts',
       'Integration by parts is not in Maths AI (115)', 'by parts');
SELECT pg_temp.rename('Math Applications & Interpretation HL', 'Integration by substitution and by parts',
       'Integration by inspection and substitution');

-- AI has vector equations of lines, not of planes.
SELECT pg_temp.rename('Math Applications & Interpretation HL', 'Vector equations of lines and planes', 'Vector equations of lines');

-- AHL content that was missing (questions to follow).
SELECT pg_temp.add_after('Math Applications & Interpretation HL', 'Eigenvalues, eigenvectors and matrix powers',
       'Geometric transformations with matrices', true);
SELECT pg_temp.add_after('Math Applications & Interpretation HL', 'Linear combinations and transformations of variables',
       'Unbiased estimates and the central limit theorem', true);
SELECT pg_temp.add_after('Math Applications & Interpretation HL', 'Type I and Type II errors',
       'Hypothesis tests for a mean, a proportion and a Poisson mean', true);

-- SL topics with an AHL part: shared, taken further at HL.
SELECT pg_temp.flags('Math Applications & Interpretation HL', sub, false, true)
  FROM unnest(ARRAY['Geometric sequences and series', 'Laws of exponents with integer and rational exponents',
                    'Introduction to logarithms and their laws', 'Solving exponential equations using logarithms',
                    'Composite and inverse functions', 'Exponential growth and decay models', 'Sinusoidal models',
                    'Radian measure, arc length and sector area', 'Graphs of sine and cosine and their transformations',
                    'Anti-differentiation and indefinite integrals', 'Definite integrals and area under a curve']) sub;
-- Plain SL in the guide.
SELECT pg_temp.flags('Math Applications & Interpretation HL', sub, false, false)
  FROM unnest(ARRAY['Upper and lower bounds of a rounded value', 'Marginal cost, revenue and profit']) sub;

COMMIT;
