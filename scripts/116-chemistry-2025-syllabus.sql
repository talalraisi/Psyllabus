-- Chemistry SL/HL, checked line by line against the 2025 guide's
-- understandings (each subtopic's SL understandings, then its "additional
-- higher level" ones).
--
-- In the SL course but AHL in the guide, so removed from SL and tagged HL
-- only at HL: mass spectra of elements (S1.2), successive ionization energy
-- evidence (S1.3), metallic bonding in transition elements (S2.3), mass
-- spectrometry of organic compounds and infrared spectroscopy (S3.2),
-- enthalpies of formation and combustion (R1.2). Alloy questions move to
-- "Alloys and their properties".
-- Shared subtopics with an AHL part are narrowed at SL (their AHL questions
-- retired) and tagged "HL depth" at HL: the convergence limit of the
-- hydrogen spectrum, condensation polymers, electrolysis of aqueous
-- solutions, pH curves with weak acids and bases.
--
-- Not in the 2025 course (old-course topics), removed from both levels:
--   Esterification and condensation reactions      (questions retired)
--   Enthalpy of solution, hydration and dissolving (HL, questions retired)
--   Parts per million: the course uses g dm-3 and mol dm-3; ppm questions
--   are retired, the rest move to concentration.
--   Haber and Contact processes, ozone depletion: only in linking questions.
--   Their questions move to Le Chatelier's principle and to radicals.
--
-- Missing and added (questions to follow): chromatography and Rf values,
-- secondary cells, pH curves of strong acid and strong base (SL); at HL,
-- benzene and delocalization, expanded octets, pOH and salt solutions, Lewis
-- acids and ligands, carbocation stability.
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

-- AHL only: off the SL list, HL only in the HL list.
SELECT pg_temp.move_questions(s, 'Transition elements, alloys and their uses', 'Alloys and their properties', 'alloy|steel|brass|bronze')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.rename('Chemistry HL', 'Transition elements, alloys and their uses', 'Metallic bonding in transition elements');
SELECT pg_temp.drop_row('Chemistry SL', sub, 'HL only in the 2025 Chemistry course (116)')
  FROM unnest(ARRAY['Mass spectra and their interpretation', 'Ionization energy evidence for sublevels',
                    'Transition elements, alloys and their uses', 'Infrared spectroscopy and functional group identification',
                    'Mass spectrometry and fragmentation patterns', 'Enthalpy of formation and combustion calculations']) sub;
SELECT pg_temp.flags('Chemistry HL', sub, true, false)
  FROM unnest(ARRAY['Mass spectra and their interpretation', 'Ionization energy evidence for sublevels',
                    'Metallic bonding in transition elements', 'Infrared spectroscopy and functional group identification',
                    'Mass spectrometry and fragmentation patterns', 'Enthalpy of formation and combustion calculations']) sub;

-- Shared, with an AHL part: narrowed at SL, "HL depth" at HL.
SELECT pg_temp.retire('Chemistry SL', 'The hydrogen emission spectrum and convergence',
       'The convergence limit is HL only in the 2025 Chemistry course (116)', 'converge|limit');
SELECT pg_temp.rename('Chemistry SL', 'The hydrogen emission spectrum and convergence', 'The hydrogen emission spectrum');
SELECT pg_temp.retire('Chemistry SL', 'Addition and condensation polymers',
       'Condensation polymers are HL only in the 2025 Chemistry course (116)', 'condensation|polyester|polyamide|nylon|amide|ester|kevlar');
SELECT pg_temp.rename('Chemistry SL', 'Addition and condensation polymers', 'Addition polymers');
SELECT pg_temp.retire('Chemistry SL', 'Electrolysis of molten salts and aqueous solutions',
       'Electrolysis of aqueous solutions is HL only in the 2025 Chemistry course (116)', 'aqueous|brine|\(aq\)');
SELECT pg_temp.rename('Chemistry SL', 'Electrolysis of molten salts and aqueous solutions', 'Electrolysis of molten salts');
SELECT pg_temp.flags('Chemistry HL', sub, false, true)
  FROM unnest(ARRAY['The hydrogen emission spectrum and convergence', 'Addition and condensation polymers',
                    'Electrolysis of molten salts and aqueous solutions', 'pH curves for titrations and choice of indicator',
                    'Reaction pathways and multi-step synthesis']) sub;

-- Not in the 2025 course.
SELECT pg_temp.drop_row(s, 'Esterification and condensation reactions', 'Not in the 2025 Chemistry course (116)')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.drop_row('Chemistry HL', 'Enthalpy of solution, hydration and dissolving', 'Not in the 2025 Chemistry course (116)');
SELECT pg_temp.retire(s, 'Parts per million and other concentration units',
       'Parts per million is not in the 2025 Chemistry course (116)', 'ppm|parts per (million|billion)')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.move_questions(s, 'Parts per million and other concentration units', 'Concentration, dilution and standard solutions', '.')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.drop_row(s, 'Parts per million and other concentration units', 'Not in the 2025 Chemistry course (116)')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.move_questions(s, 'Industrial applications: the Haber and Contact processes', 'Le Chatelier''s principle and changing conditions', '.')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.drop_row(s, 'Industrial applications: the Haber and Contact processes', 'Not in the 2025 Chemistry course (116)')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.move_questions(s, 'Ozone depletion and radical chemistry', 'Homolytic fission and free radicals', '.')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.drop_row(s, 'Ozone depletion and radical chemistry', 'Not in the 2025 Chemistry course (116)')
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;

-- Missing from both levels.
SELECT pg_temp.add_after(s, 'Physical properties explained by intermolecular forces', 'Chromatography and retardation factors', false)
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.add_after(s, 'Voltaic cells and cell diagrams', 'Secondary (rechargeable) cells', false)
  FROM unnest(ARRAY['Chemistry SL', 'Chemistry HL']) s;
SELECT pg_temp.add_after('Chemistry SL', 'Neutralisation reactions and salts', 'pH curves for strong acid and strong base titrations', false);

-- Missing AHL.
SELECT pg_temp.add_after('Chemistry HL', 'Formal charge and resonance structures', 'Benzene and delocalization', true);
SELECT pg_temp.add_after('Chemistry HL', 'Benzene and delocalization', 'Expanded octets: five and six electron domains', true);
SELECT pg_temp.add_after('Chemistry HL', 'Ka, Kb, pKa and pKb calculations', 'pOH and the pH of salt solutions', true);
SELECT pg_temp.add_after('Chemistry HL', 'Oxidation of alcohols and reduction reactions', 'Lewis acids and bases, and ligands in complex ions', true);
SELECT pg_temp.add_after('Chemistry HL', 'SN1 and SN2 mechanisms and their conditions', 'Carbocation stability in electrophilic addition', true);

COMMIT;
