-- Teacher accounts. A teacher uses Psyllabus for their own teaching (the
-- syllabus, worksheets to print, notebooks, Syllabi) and is not linked to any
-- student: nobody's results are shared. Chosen by the person at sign-up, so it
-- is theirs to write, unlike `role`, which only the server sets.
--
-- Safe to run twice.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'student';

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_account_type_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_account_type_check
  CHECK (account_type IN ('student', 'teacher'));
