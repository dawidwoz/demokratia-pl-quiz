-- IF NOT EXISTS (MariaDB only) lets a run interrupted before it was recorded be repeated.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS role ENUM('user', 'admin') NOT NULL DEFAULT 'user';
