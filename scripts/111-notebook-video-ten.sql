-- Ten YouTube videos a day per student in notebooks (was five).
-- At most about 9 cents each (40 minutes), so at most 90 cents a student a day.
--
-- Safe to run twice.

UPDATE ai_limits SET per_day = 10 WHERE task = 'notebook_video';
