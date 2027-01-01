-- Default 1 publishes every quiz that already exists; 0015 then makes later quizzes drafts.
ALTER TABLE quizzes
  ADD COLUMN published TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
