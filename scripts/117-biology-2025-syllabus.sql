-- Biology SL/HL, checked line by line against the 2025 guide's
-- understandings (each subtopic's SL understandings, then its "additional
-- higher level" ones; A2.1, A2.3, A3.2, B3.3 and C2.1 have no SL content).
--
-- The HL-only subtopics were right. What was wrong was the other way: AHL
-- understandings sitting in the SL course, and tagged as shared or "HL
-- depth" in the HL course. These are removed from SL (their SL questions
-- retired) and tagged HL only:
--   water and the search for extraterrestrial life; Hershey-Chase and
--   Chargaff; endosymbiosis; chromosome number as a species trait; limits of
--   the species concept; endocytosis and vesicles; adaptations of
--   specialized cells; haemoglobin and the Bohr shift; the heart and cardiac
--   cycle; phloem; enzyme inhibition and end-product inhibition; drugs at
--   synapses; summation; tropisms and auxin; gene knockout and CRISPR; the
--   cell cycle, cyclins and tumours; water potential; pregnancy and the
--   placenta; the kidney; directional, disruptive and stabilizing selection.
-- Tagged "HL depth" but SL in the guide, so untagged: stem cell niches,
-- epinephrine, antibiotics and zoonoses, top-down control, primary and
-- secondary production, recycling of elements, effects of osmosis on
-- cells, plant reproduction, IVF, harvesting sustainability. Polygenic
-- inheritance was HL only and missing from SL; it is SL.
-- Shared subtopics with an AHL part are tagged "HL depth".
--
-- Missing and added (questions to follow): the binomial system, coronary
-- occlusion, stem and root tissues, pigment chromatography, HIV and AIDS,
-- the chi-squared test for association, eutrophication and pollution; at HL,
-- differentiation and multicellularity, keys and eDNA barcodes, pumps and
-- cotransporters, tissue fluid and lymph, single and double circulation,
-- root pressure, Hardy-Weinberg, succession.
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

-- AHL only.
SELECT pg_temp.drop_row('Biology SL', sub, 'HL only in the 2025 Biology course (117)'),
       pg_temp.flags('Biology HL', sub, true, false)
  FROM unnest(ARRAY[
    'The search for extraterrestrial life and water', 'Evidence for the structure of DNA',
    'Origin of eukaryotic cells by endosymbiosis', 'Chromosome number as a shared trait within a species',
    'Difficulties applying the species concept: asexual and ring species',
    'Endocytosis, exocytosis and vesicle transport', 'Adaptations of specialized cells',
    'Haemoglobin, oxygen dissociation and the Bohr shift', 'Structure of the heart and the cardiac cycle',
    'Translocation of sugars in phloem',
    'Competitive and non-competitive inhibition', 'End-product inhibition and control of metabolic pathways',
    'Effects of drugs and toxins on synapses', 'Summation, inhibition and decision-making in the brain',
    'Plant responses: tropisms and auxin',
    'Gene knockout and CRISPR gene editing', 'The cell cycle and interphase',
    'Cyclins, checkpoints and control of the cell cycle', 'Tumours, oncogenes and metastasis',
    'Solute potential and pressure potential', 'Pregnancy, the placenta and birth',
    'The kidney, osmoregulation and urine production', 'ADH, the loop of Henle and water conservation',
    'Stabilizing, directional and disruptive selection']) sub;

-- SL in the guide.
SELECT pg_temp.flags('Biology HL', sub, false, false)
  FROM unnest(ARRAY[
    'Stem cell niches and therapeutic use', 'Epinephrine, the fight-or-flight response and integration',
    'Antibiotics, resistance and zoonotic disease', 'Keystone species and community interactions',
    'Gross and net primary production', 'Recycling of nutrients and the nitrogen cycle',
    'Turgor, plasmolysis and cytolysis', 'Reproduction in flowering plants and pollination',
    'IVF, contraception and reproductive technology', 'Continuous variation and polygenic inheritance',
    'Assessing sustainability of resource harvesting']) sub;
SELECT pg_temp.add_after('Biology SL', 'Pedigree charts and genetic disorders', 'Continuous variation and polygenic inheritance', false);

-- Shared, taken further at HL.
SELECT pg_temp.flags('Biology HL', sub, false, true)
  FROM unnest(ARRAY[
    'Functions of the nucleus, ribosomes and endoplasmic reticulum', 'Golgi apparatus, vesicles and lysosomes',
    'Mitochondria and chloroplasts', 'Anaerobic respiration in humans and yeast',
    'Carbon fixation and the products of photosynthesis', 'Resting potential and action potential',
    'Saltatory conduction and myelination', 'Gametogenesis and fertilization in humans',
    'Adaptation and change in allele frequency', 'Effects on ecosystems, species distribution and phenology']) sub;

-- Missing from both levels.
SELECT pg_temp.add_after(s, a, n, false)
  FROM unnest(ARRAY['Biology SL', 'Biology HL']) s,
       (VALUES ('Variation between and within species', 'The binomial system for naming species'),
               ('Arteries, capillaries and veins', 'Coronary arteries and their occlusion'),
               ('Transpiration and water transport in xylem', 'Tissues in stems and roots of dicotyledons'),
               ('Absorption spectra and action spectra', 'Separating photosynthetic pigments by chromatography'),
               ('Antibody production and the adaptive immune response', 'HIV and AIDS'),
               ('Mutualism, parasitism and symbiosis', 'The chi-squared test for association between species'),
               ('Deforestation, soil erosion and ecosystem collapse', 'Eutrophication, biomagnification and plastic pollution')) v(a, n);

-- Missing AHL.
SELECT pg_temp.add_after('Biology HL', a, n, true)
  FROM (VALUES (1, 'Origin of eukaryotic cells by endosymbiosis', 'Cell differentiation and the evolution of multicellularity'),
               (2, 'Difficulties applying the species concept: asexual and ring species', 'Dichotomous keys and environmental DNA barcodes'),
               (3, 'Active transport and pump proteins', 'Sodium-potassium pumps, cotransporters and gated channels'),
               (4, 'Coronary arteries and their occlusion', 'Tissue fluid, lymph and exchange in capillaries'),
               (5, 'Structure of the heart and the cardiac cycle', 'Single and double circulation'),
               (6, 'Tissues in stems and roots of dicotyledons', 'Root pressure in xylem'),
               (7, 'Stabilizing, directional and disruptive selection', 'The Hardy-Weinberg equation'),
               (8, 'Rewilding and restoration of ecosystems', 'Ecological succession and climax communities')) v(i, a, n)
 ORDER BY i;

COMMIT;
