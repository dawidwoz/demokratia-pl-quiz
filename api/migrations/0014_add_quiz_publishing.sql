-- IF NOT EXISTS (MariaDB only) lets a run interrupted before it was recorded be repeated.
-- Default 1 publishes every quiz that already exists; 0015 then makes later quizzes drafts.
ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS published TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS version INT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
