CREATE TABLE IF NOT EXISTS saved_results (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  quiz_id INT UNSIGNED NOT NULL,
  quiz_title VARCHAR(200) NOT NULL,
  answered SMALLINT UNSIGNED NOT NULL,
  total SMALLINT UNSIGNED NOT NULL,
  parties_json TEXT NOT NULL,
  consent_version VARCHAR(20) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_saved_results_user_quiz (user_id, quiz_id, id),
  KEY idx_saved_results_created (created_at),
  CONSTRAINT fk_saved_results_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
